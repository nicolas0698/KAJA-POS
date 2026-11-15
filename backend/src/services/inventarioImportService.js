/* SERVICIO DE IMPORTACION DE INVENTARIO DESDE EXCEL (.xlsx).
 *
 * Columnas aceptadas en la fila de encabezado (se aceptan alias):
 *   codigo | cod | sku
 *   nombre | producto | articulo
 *   categoria | categoria_id | grupo
 *   precio_compra | costo
 *   precio | precio_venta | pvp
 *   stock | existencias | cantidad
 *   descripcion
 *   activo | estado
 *
 * Comportamiento:
 * - Si el CODIGO ya existe en la empresa, se ACTUALIZA (no se duplica).
 * - Si no trae codigo, se genera uno automatico (PRD-00001...).
 * - La categoria se resuelve por nombre y se crea si no existe.
 */

const ExcelJS = require('exceljs');
const conexion = require('../config/conexion');

/* Tope de filas por importacion: evita que un XLSX gigante (posible
   zip-bomb de 10 MB) sature memoria y deje la importacion a medias. */
const MAX_FILAS_IMPORT = 10_000;

/* Normaliza texto para comparar sin tildes, mayusculas ni espacios extra */
const norm = (texto) => String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/* 5.3: caché de categorías por empresa (cargado una sola vez por proceso). */
let categoriasCache = null; /* Map<number, {id: number, nombre: string}> */

/* Obtiene (o carga) el mapa de categorías para una empresa.
   Devuelve un Map nombreNormalizado -> { id, nombre } */
const obtenerCategoriasEmpresa = async (empresaId) => {
    if (categoriasCache && categoriasCache.empresaId === empresaId) return categoriasCache.mapa;
    const [filas] = await conexion.query(
        'SELECT id, nombre FROM categorias WHERE empresa_id = ?',
        [empresaId]
    );
    const mapa = new Map();
    for (const f of filas) mapa.set(norm(f.nombre), { id: f.id, nombre: f.nombre });
    categoriasCache = { empresaId, mapa };
    return mapa;
};

const ALIAS = {
    codigo: 'codigo', cod: 'codigo', sku: 'codigo', referencia: 'codigo',
    nombre: 'nombre', producto: 'nombre', articulo: 'nombre',
    categoria: 'categoria', categoria_id: 'categoria_id', categoriaid: 'categoria_id', grupo: 'categoria',
    precio_compra: 'precio_compra', preciocompra: 'precio_compra', costo: 'precio_compra', costocompra: 'precio_compra',
    precio: 'precio', precio_venta: 'precio', precioventa: 'precio', preciodeventa: 'precio',
    valorventa: 'precio', pvp: 'precio', valor: 'precio',
    stock: 'stock', existencias: 'stock', cantidad: 'stock', inventario: 'stock',
    descripcion: 'descripcion', detalle: 'descripcion',
    activo: 'activo', estado: 'activo'
};

/* Convierte cualquier valor de celda a texto plano */
const textoCelda = (valor) => {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'object') {
        if (valor.text !== undefined) return String(valor.text);
        if (valor.result !== undefined) return String(valor.result);
        if (valor.richText) return valor.richText.map((p) => p.text).join('');
        return '';
    }
    return String(valor).trim();
};

/* NUMERO TOLERANTE con formato colombiano:
   "1.200,50" -> 1200.50   (punto de miles + coma decimal)
   "1,200.50" -> 1200.50   (coma de miles + punto decimal)
   "2500"     -> 2500      (sin separadores)
   El ULTIMO separador que aparece es el decimal. */
const numeroCelda = (valor) => {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
    let texto = textoCelda(valor).replace(/\s/g, '');
    if (!texto) return 0;

    const limpio = texto.replace(/[^0-9.,\-]/g, '');
    const ultimoPunto = limpio.lastIndexOf('.');
    const ultimaComa = limpio.lastIndexOf(',');
    let normalizado = limpio;

    if (ultimoPunto >= 0 && ultimaComa >= 0) {
        /* El separador que aparece mas a la derecha es el decimal */
        normalizado = ultimaComa > ultimoPunto
            ? limpio.replace(/\./g, '').replace(',', '.')
            : limpio.replace(/,/g, '');
    } else if (ultimaComa >= 0) {
        normalizado = limpio.replace(',', '.');
    } else if (ultimoPunto >= 0) {
        /* Varios puntos con 3 digitos detrás = separador de miles: "1.200.000" */
        const partes = limpio.split('.');
        const decimales = partes[partes.length - 1].length;
        normalizado = (partes.length > 2 && decimales === 3)
            ? limpio.replace(/\./g, '')
            : limpio;
    }

    const numero = Number(normalizado);
    return Number.isFinite(numero) ? numero : 0;
};

/* Booleano tolerante para la columna activo */
const booleanoCelda = (valor) => {
    if (typeof valor === 'boolean') return valor;
    const texto = norm(valor);
    if (['0', 'false', 'no', 'inactivo', 'inactiva', 'f'].includes(texto)) return false;
    return true;
};


/* Detecta la fila de encabezados y devuelve el indice de cada columna interna */
const mapearEncabezados = (fila) => {
    const mapa = {};
    fila.eachCell((celda, numeroColumna) => {
        const clave = norm(textoCelda(celda.value)).replace(/[^a-z0-9_]/g, '');
        const interno = ALIAS[clave] || ALIAS[clave.replace(/_/g, '')];
        if (interno && mapa[interno] === undefined) mapa[interno] = numeroColumna;
    });
    return mapa;
};

const siguienteCodigo = async (empresaId, db = conexion) => {
    const [filas] = await db.query(
        'SELECT codigo FROM productos_producto WHERE empresa_id = ? AND codigo LIKE \'PRD-%\'',
        [empresaId]
    );
    let maximo = 0;
    filas.forEach((fila) => {
        const coincidencia = String(fila.codigo || '').match(/PRD-(\d+)/i);
        if (coincidencia) maximo = Math.max(maximo, Number(coincidencia[1]));
    });
    return `PRD-${String(maximo + 1).padStart(5, '0')}`;
};

/* 5.3: devuelve el id de categoría usando el mapa cacheado; si no existe,
   la crea y la devuelve. */
const categoriaPorNombreCache = async (empresaId, nombre, db = conexion) => {
    if (!nombre) return null;
    const mapa = await obtenerCategoriasEmpresa(empresaId);
    const clave = norm(nombre);
    let resultado = mapa.get(clave);
    if (resultado) return resultado.id;
    /* No existe: la insertamos */
    const [creada] = await db.query(
        'INSERT INTO categorias (empresa_id, nombre, activo) VALUES (?, ?, 1)',
        [empresaId, nombre]
    );
    const idNuevo = creada.insertId;
    mapa.set(clave, { id: idNuevo, nombre: nombre });
    return idNuevo;
};

/* Genera una plantilla .xlsx con los encabezados sugeridos, una fila de
   ejemplo guiada y una hoja de "Instrucciones" para que el usuario sepa
   exactamente que colocar en cada columna antes de importar. */
const plantilla = async () => {
    const libro = new ExcelJS.Workbook();
    libro.creator = 'KAJA';
    libro.created = new Date();

    /* ---------- HOJA 1: Inventario ---------- */
    const hoja = libro.addWorksheet('Inventario', {
        views: [{ state: 'frozen', ySplit: 1 }]   /* deja el encabezado visible al desplazar */
    });

    hoja.columns = [
        { header: 'codigo', key: 'codigo', width: 16 },
        { header: 'nombre', key: 'nombre', width: 34 },
        { header: 'categoria', key: 'categoria', width: 20 },
        { header: 'precio_compra', key: 'precio_compra', width: 16 },
        { header: 'precio', key: 'precio', width: 16 },
        { header: 'stock', key: 'stock', width: 12 },
        { header: 'descripcion', key: 'descripcion', width: 40 },
        { header: 'activo', key: 'activo', width: 10 }
    ];

    /* Encabezado oscuro y en negrilla */
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    hoja.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
    hoja.getRow(1).height = 22;

    /* Fila de ejemplo (en cursiva gris) para que sirva de guia.
       El importador la tomara como un producto real si el usuario la deja,
       por eso se marca claramente como "EJEMPLO". */
    hoja.addRow({
        codigo: 'PRD-00001',
        nombre: 'EJEMPLO - borre esta fila',
        categoria: 'General',
        precio_compra: 2500,
        precio: 4000,
        stock: 10,
        descripcion: 'Fila de ejemplo, eliminar antes de importar',
        activo: 1
    });
    const filaEjemplo = hoja.getRow(2);
    filaEjemplo.font = { italic: true, color: { argb: 'FF94A3B8' } };
    filaEjemplo.commit();

    /* Formato de numero con separador de miles para precios */
    ['D', 'E'].forEach((col) => {
        hoja.getColumn(col).numFmt = '#,##0.00';
    });

    /* Autofiltro sobre el encabezado para facilitar el trabajo del usuario */
    hoja.autoFilter = { from: 'A1', to: 'H1' };

    /* Nota aclaratoria debajo de los datos */
    hoja.mergeCells('A4:H4');
    const nota = hoja.getCell('A4');
    nota.value = 'Nota: solo "nombre" es obligatorio. Si deja "codigo" vacio se genera uno automatico. La "categoria" se crea si no existe.';
    nota.font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
    nota.alignment = { vertical: 'middle', horizontal: 'left' };

    /* ---------- HOJA 2: Instrucciones ---------- */
    const guia = libro.addWorksheet('Instrucciones');
    guia.columns = [
        { header: 'Columna', key: 'columna', width: 18 },
        { header: 'Obligatorio', key: 'obligatorio', width: 14 },
        { header: 'Descripcion', key: 'descripcion', width: 78 }
    ];
    guia.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    guia.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };

    const filasGuia = [
        { columna: 'codigo', obligatorio: 'No', descripcion: 'Codigo unico del producto. Si coincide con uno existente se ACTUALIZA. Si lo deja vacio se genera automatico (PRD-00001...).' },
        { columna: 'nombre', obligatorio: 'Si', descripcion: 'Nombre del producto. Es el unico campo obligatorio.' },
        { columna: 'categoria', obligatorio: 'No', descripcion: 'Nombre de la categoria. Si no existe se crea automaticamente.' },
        { columna: 'precio_compra', obligatorio: 'No', descripcion: 'Precio de costo. Acepta formato colombiano (1.200,50) o normal (1200.50).' },
        { columna: 'precio', obligatorio: 'No', descripcion: 'Precio de venta. Mismo formato numerico tolerante.' },
        { columna: 'stock', obligatorio: 'No', descripcion: 'Cantidad en inventario. Debe ser un numero entero.' },
        { columna: 'descripcion', obligatorio: 'No', descripcion: 'Texto libre con el detalle del producto.' },
        { columna: 'activo', obligatorio: 'No', descripcion: 'TRUE/FALSE, SI/NO, 1/0. Si lo deja vacio se asume activo.' }
    ];
    filasGuia.forEach((fila) => guia.addRow(fila));
    guia.eachRow((row, n) => { if (n > 1) row.getCell('descripcion').alignment = { wrapText: true, vertical: 'top' }; });

    return libro.xlsx.writeBuffer();
};

/**
 * Importa el inventario de un archivo .xlsx recibido como Buffer.
 * @param {number} empresaId  empresa propietaria de los productos
 * @param {Buffer} buffer      contenido binario del archivo
 * @returns {Promise<object>}  resumen con creados, actualizados, omitidos y errores
 */
const importarInventario = async (empresaId, buffer) => {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
        throw new Error('No se recibio ningun archivo');
    }

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer);
    const hoja = libro.worksheets[0];
    if (!hoja) throw new Error('El archivo no tiene hojas de calculo');
    if (hoja.rowCount > MAX_FILAS_IMPORT + 1) {
        throw new Error(`El archivo supera el limite de ${MAX_FILAS_IMPORT} filas por importacion`);
    }

    /* Se busca la fila que tenga encabezados reconocibles */
    let filaEncabezado = null;
    let mapa = null;
    hoja.eachRow((fila, numero) => {
        if (filaEncabezado) return;
        const candidato = mapearEncabezados(fila);
        if (candidato.nombre !== undefined || candidato.codigo !== undefined) {
            filaEncabezado = numero;
            mapa = candidato;
        }
    });

    if (!filaEncabezado) {
        throw new Error('No se encontro la fila de encabezados (se necesita "nombre" o "codigo")');
    }
    if (mapa.nombre === undefined) {
        throw new Error('Falta la columna "nombre" del producto');
    }

    /* Codigos y nombres ya usados: permiten decidir crear o actualizar */
    const [actuales] = await conexion.query(
        'SELECT id, codigo, nombre FROM productos_producto WHERE empresa_id = ?',
        [empresaId]
    );
    const porCodigo = new Map(actuales.map((fila) => [norm(fila.codigo), fila.id]));
    const porNombre = new Map(actuales.map((fila) => [norm(fila.nombre), fila.id]));

    let codigoAutomatico = null;
    const resumen = { creados: 0, actualizados: 0, omitidos: 0, errores: [], filas: 0 };

    for (let numero = filaEncabezado + 1; numero <= hoja.rowCount; numero++) {
        const fila = hoja.getRow(numero);
        const celda = (clave) => (mapa[clave] ? fila.getCell(mapa[clave]).value : null);
        const texto = (clave) => textoCelda(celda(clave));

        const nombre = texto('nombre').trim();
        const codigo = texto('codigo').trim();

        /* Fila vacia: se ignora */
        if (!nombre && !codigo) continue;
        resumen.filas++;

        if (!nombre) {
            resumen.omitidos++;
            resumen.errores.push({ fila: numero, mensaje: 'Sin nombre' });
            continue;
        }

        try {
            /* Categoria: por id si viene numerico, si no por nombre (creandola).
               El id numerico SE VALIDA contra la empresa (1.8): si no, un
               Excel con "categoria: 7" podria colgar el producto de una
               categoria de OTRA empresa. */
            const textoCategoria = texto('categoria');
            let categoriaId = null;
            if (textoCategoria) {
                const posibleId = Number(textoCategoria);
                if (Number.isInteger(posibleId) && posibleId > 0) {
                    const [propia] = await conexion.query(
                        'SELECT id FROM categorias WHERE id = ? AND empresa_id = ? LIMIT 1',
                        [posibleId, empresaId]
                    );
                    categoriaId = propia.length ? posibleId : null;
                }
            }
            if (categoriaId === null) categoriaId = await categoriaPorNombreCache(empresaId, textoCategoria);

            const precioCompra = numeroCelda(celda('precio_compra'));
            const precio = numeroCelda(celda('precio'));
            const stock = Math.max(0, Math.trunc(numeroCelda(celda('stock'))));
            const descripcion = texto('descripcion').trim();
            const activo = mapa.activo ? booleanoCelda(celda('activo')) : true;

            /* Busca coincidencia por codigo y, si no hay codigo, por nombre
               (asi recargar el mismo archivo no duplica productos). */
            const idExistente = codigo
                ? porCodigo.get(norm(codigo)) || porNombre.get(norm(nombre))
                : porNombre.get(norm(nombre));

            if (idExistente) {
                await conexion.query(
                    `UPDATE productos_producto
                     SET categoria_id = ?, nombre = ?, descripcion = ?,
                         precio_compra = ?, precio = ?, stock = ?, activo = ?
                     WHERE id = ? AND empresa_id = ?`,
                    [categoriaId, nombre, descripcion, precioCompra, precio, stock, activo ? 1 : 0, idExistente, empresaId]
                );
                resumen.actualizados++;
                continue;
            }

            let codigoFinal = codigo;
            if (!codigoFinal) {
                if (!codigoAutomatico) codigoAutomatico = await siguienteCodigo(empresaId);
                const sufijo = codigoAutomatico.match(/(\d+)$/);
                codigoFinal = codigoAutomatico;
                codigoAutomatico = `PRD-${String(Number(sufijo[1]) + 1).padStart(5, '0')}`;
            }

            const [resultadoInsert] = await conexion.query(
                `INSERT INTO productos_producto
                 (empresa_id, categoria_id, codigo, nombre, descripcion, precio_compra, precio, stock, activo, fecha_creacion)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now())`,
                [empresaId, categoriaId, codigoFinal, nombre, descripcion, precioCompra, precio, stock, activo ? 1 : 0]
            );
            /* Guardar el ID REAL del insert (el adaptador agrega RETURNING * a
               los INSERT). Antes se guardaba `true`: si el archivo repetia el
               codigo/nombre, la siguiente fila entraba por idExistente y
               ejecutaba `UPDATE ... WHERE id = true` (error 42883). */
            const nuevoId = Number(resultadoInsert?.rows?.[0]?.id ?? resultadoInsert?.insertId) || null;
            if (nuevoId) {
                porCodigo.set(norm(codigoFinal), nuevoId);
                porNombre.set(norm(nombre), nuevoId);
            }
            resumen.creados++;
        } catch (error) {
            resumen.omitidos++;
            resumen.errores.push({ fila: numero, mensaje: error.message || String(error) });
        }
    }

    if (resumen.filas === 0) {
        throw new Error('El archivo no tiene filas de datos debajo del encabezado');
    }
    return resumen;
};

module.exports = { importarInventario, plantilla };
