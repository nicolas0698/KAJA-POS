const conexion = require('../config/conexion');

/* RESUELVE LA CATEGORIA DE UN PRODUCTO.
   El formulario puede mandar la categoria por NOMBRE (lista desplegable o texto libre),
   por eso aqui se busca por nombre y, si no existe, se crea para esa empresa.
   Asi el producto siempre queda con categoria_id real y nunca se muestra como "General". */
const GENERAL = 'general';

const normalizar = (texto) => String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const resolverCategoriaId = async (empresa_id, { categoria_id, categoria }) => {
    /* 1) Si llega el ID y existe en esa empresa, se usa tal cual */
    const idNumerico = Number(categoria_id);
    if (Number.isInteger(idNumerico) && idNumerico > 0) {
        const [porId] = await conexion.query('SELECT id FROM categorias WHERE id = ? AND empresa_id = ? LIMIT 1', [idNumerico, empresa_id]);
        if (porId.length) return porId[0].id;
    }

    /* 2) Si no hay ID valido, se busca por nombre (ignora mayusculas y acentos) */
    const nombre = String(categoria || '').trim();
    if (!nombre || normalizar(nombre) === GENERAL) return null;

    const [existentes] = await conexion.query('SELECT id, nombre FROM categorias WHERE empresa_id = ?', [empresa_id]);
    const coincide = existentes.find((fila) => normalizar(fila.nombre) === normalizar(nombre));
    if (coincide) return coincide.id;

    /* 3) Categoria nueva: se registra para que pueda reutilizarse */
    const [creada] = await conexion.query('INSERT INTO categorias (empresa_id, nombre, icono, activo) VALUES (?, ?, NULL, 1)', [empresa_id, nombre]);
    return creada.insertId;
};

const existingUnique = (rows) => new Set((rows || []).map((row) => Number(row.id)));

/* Adjunta `combo_items` a los combos (componentes + cantidad). */
const attachComboItems = async (rows) => {
    const lista = rows || [];
    const comboIds = [...new Set(lista.filter((r) => Number(r.es_combo) === 1).map((r) => Number(r.id)))];
    if (!comboIds.length) return lista;
    const [items] = await conexion.query(
        `SELECT combo_id, producto_id, cantidad FROM combo_items WHERE combo_id IN (${comboIds.map(() => '?').join(', ')})`,
        comboIds
    );
    const porCombo = new Map();
    for (const it of items) {
        const k = Number(it.combo_id);
        if (!porCombo.has(k)) porCombo.set(k, []);
        porCombo.get(k).push({ producto_id: Number(it.producto_id), cantidad: Math.trunc(Number(it.cantidad)) });
    }
    return lista.map((r) => ({ ...r, combo_items: Number(r.es_combo) === 1 ? (porCombo.get(Number(r.id)) || []) : [] }));
};

/* Guarda componentes de un combo. Valida que existan en la misma empresa,
   esten activos, no sean el propio combo y cantidad entera >0. No permite
   combos anidados (un componente que sea combo). */
const guardarComboItems = async (executor, empresa_id, comboId, comboItems) => {
    await executor.query('DELETE FROM combo_items WHERE combo_id = ?', [comboId]);
    if (!Array.isArray(comboItems) || !comboItems.length) return;
    const comboIdNum = Number(comboId);
    for (const item of comboItems) {
        const productoId = Number(item?.producto_id ?? item?.productoId ?? item?.id);
        const cantidad = Math.trunc(Number(item?.cantidad ?? 1));
        if (!Number.isInteger(productoId) || productoId <= 0) throw Object.assign(new Error('Componente de combo invalido'), { status: 400 });
        if (!Number.isInteger(cantidad) || cantidad <= 0) throw Object.assign(new Error('Cantidad de componente debe ser entero > 0'), { status: 400 });
        if (productoId === comboIdNum) throw Object.assign(new Error('Un combo no puede incluirse a si mismo'), { status: 400 });
        const [prod] = await executor.query('SELECT id, activo, es_combo FROM productos_producto WHERE id = ? AND empresa_id = ? LIMIT 1', [productoId, empresa_id]);
        if (!prod.length || Number(prod[0].activo) !== 1) throw Object.assign(new Error(`Componente no existe o inactivo (#${productoId})`), { status: 400 });
        if (Number(prod[0].es_combo) === 1) throw Object.assign(new Error('No se permiten combos anidados'), { status: 400 });
        await executor.query('INSERT INTO combo_items (empresa_id, combo_id, producto_id, cantidad) VALUES (?, ?, ?, ?)', [empresa_id, comboIdNum, productoId, cantidad]);
    }
};

const generarCodigoAutomatico = async (empresa_id) => {
    const [rows] = await conexion.query(
        'SELECT COALESCE(MAX(id), 0) + 1 AS siguiente FROM productos_producto WHERE empresa_id = ?',
        [empresa_id]
    );
    const siguiente = Number(rows?.[0]?.siguiente || 1);
    return `PRD-${String(siguiente).padStart(5, '0')}`;
};

const Producto = {
    async obtenerTodos(empresa_id, { search = '', categoria_id = '', activo = '', page = '', pageSize = '', sortBy = 'id', sortDir = 'asc' } = {}) {
        const filters = ['p.empresa_id = ?'];
        const params = [empresa_id];
        if (search) {
            filters.push('(p.codigo ILIKE ? OR p.nombre ILIKE ?)');
            const term = `%${search}%`;
            params.push(term, term);
        }
        if (categoria_id) { filters.push('p.categoria_id = ?'); params.push(categoria_id); }
        if (activo !== '') { filters.push('p.activo = ?'); params.push(Number(activo) ? 1 : 0); }

        const allowedSort = new Set(['id', 'codigo', 'nombre', 'stock', 'precio_compra', 'precio', 'utilidad', 'fecha_creacion']);
        const column = allowedSort.has(sortBy) ? sortBy : 'id';
        const direction = String(sortDir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
        const where = filters.join(' AND ');
        const baseSelect = `
            SELECT p.*, COALESCE(c.nombre, 'General') AS categoria,
                   COALESCE(p.precio_compra, 0) AS precio_compra,
                   COALESCE(p.precio, 0) AS precio_venta,
                   (COALESCE(p.precio, 0) - COALESCE(p.precio_compra, 0)) AS utilidad,
                   CASE WHEN COALESCE(p.precio, 0) > 0 THEN CAST(((COALESCE(p.precio, 0) - COALESCE(p.precio_compra, 0)) / p.precio) * 100 AS numeric(10,2)) ELSE 0 END AS margen_utilidad
            FROM productos_producto p
            LEFT JOIN categorias c ON c.id = p.categoria_id AND c.empresa_id = p.empresa_id
            WHERE ${where}
            ORDER BY p.${column} ${direction}`;

        if (page === '' || pageSize === '') {
            const [rows] = await conexion.query(baseSelect, params);
            return attachComboItems(rows);
        }

        const safePage = Math.max(Number(page) || 1, 1);
        const safePageSize = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
        const [countRows] = await conexion.query(`SELECT COUNT(*) AS total FROM productos_producto p WHERE ${where}`, params);
        /* LIMIT/OFFSET interpolados como enteros calculados (motores ligeros
           de desarrollo no parsean LIMIT ? con placeholders). */
        const [rows] = await conexion.query(
            `${baseSelect} LIMIT ${Math.trunc(safePageSize)} OFFSET ${Math.trunc((safePage - 1) * safePageSize)}`,
            params
        );
        return { rows: await attachComboItems(rows), total: Number(countRows[0]?.total || 0), page: safePage, pageSize: safePageSize };
    },

    async crear(producto, empresa_id) {
        const codigoGenerado = (producto.codigo || '').trim() || await generarCodigoAutomatico(empresa_id);
        const categoriaId = await resolverCategoriaId(empresa_id, producto);
        const precioCompra = Number(producto.precio_compra ?? producto.precioCompra ?? 0);
        const precioVenta = Number(producto.precio ?? producto.precioVenta ?? 0);
        const stockInicial = Math.trunc(Number(producto.stock ?? 0)) || 0;
        const esCombo = producto.es_combo === true || Number(producto.es_combo) === 1 ? 1 : 0;
        const [resultado] = await conexion.query(
            `INSERT INTO productos_producto
             (empresa_id, categoria_id, codigo, nombre, descripcion, precio_compra, precio, stock, activo, es_combo, fecha_creacion)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, now())`,
            [empresa_id, categoriaId, codigoGenerado, producto.nombre, producto.descripcion || '', precioCompra, precioVenta, stockInicial, producto.activo ?? 1, esCombo]
        );
        /* KARDEX: el stock inicial queda como ENTRADA (no stock sin movimiento). */
        if (stockInicial > 0 && resultado.insertId != null) {
            await conexion.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, NULL, 'ENTRADA', ?, 'STOCK_INICIAL')`,
                [empresa_id, resultado.insertId, stockInicial]
            );
        }
        if (esCombo && resultado.insertId != null) {
            await guardarComboItems(conexion, empresa_id, resultado.insertId, producto.combo_items);
        }
        return resultado;
    },

    async actualizar(id, producto, empresa_id) {
        /* MERGE con el producto existente: el panel puede enviar una edicion
           parcial (solo nombre, o solo precio). Sin este merge, un PUT sin
           `codigo` o sin `precio_compra` los sobrescribia con null/0  -  error
           "not-null constraint" en PostgreSQL real. */
        const [actuales] = await conexion.query(
            `SELECT codigo, nombre, descripcion, categoria_id, precio_compra, precio, stock, activo, es_combo
             FROM productos_producto WHERE id = ? AND empresa_id = ? LIMIT 1`,
            [id, empresa_id]
        );
        if (!actuales.length) {
            throw Object.assign(new Error('El producto no existe o no pertenece a la empresa actual'), { status: 404 });
        }
        const previo = actuales[0];

        /* Resolver la categoria SOLO si el payload trae una nueva. */
        let categoriaId = previo.categoria_id ?? null;
        if (producto.categoria_id != null || producto.categoria != null) {
            categoriaId = await resolverCategoriaId(empresa_id, producto);
        }

        const codigo = producto.codigo != null && String(producto.codigo).trim() !== ''
            ? String(producto.codigo).trim()
            : previo.codigo;
        const nombre = producto.nombre != null && String(producto.nombre).trim() !== ''
            ? String(producto.nombre).trim()
            : previo.nombre;
        const descripcion = producto.descripcion != null ? String(producto.descripcion) : (previo.descripcion || '');
        const precioCompra = producto.precio_compra != null || producto.precioCompra != null
            ? Number(producto.precio_compra ?? producto.precioCompra)
            : Number(previo.precio_compra ?? 0);
        const precioVenta = producto.precio != null || producto.precioVenta != null
            ? Number(producto.precio ?? producto.precioVenta)
            : Number(previo.precio ?? 0);
        const stock = producto.stock != null ? Number(producto.stock) : Number(previo.stock ?? 0);
        const activo = producto.activo != null ? (Number(producto.activo) ? 1 : 0) : Number(previo.activo ?? 1);
        const esCombo = producto.es_combo !== undefined
            ? (producto.es_combo === true || Number(producto.es_combo) === 1 ? 1 : 0)
            : Number(previo.es_combo ?? 0);

        const [resultado] = await conexion.query(
            `UPDATE productos_producto
             SET categoria_id = ?, codigo = ?, nombre = ?, descripcion = ?, precio_compra = ?, precio = ?, stock = ?, activo = ?, es_combo = ?
             WHERE id = ? AND empresa_id = ?`,
            [categoriaId, codigo, nombre, descripcion, precioCompra, precioVenta, stock, activo, esCombo, id, empresa_id]
        );

        if (producto.es_combo !== undefined || producto.combo_items !== undefined) {
            await guardarComboItems(conexion, empresa_id, id, esCombo ? producto.combo_items : []);
        }
        /* KARDEX (I3): si el stock cambia por edicion directa, registra AJUSTE.
           Preferible usar POST /api/inventario/ajuste, pero nunca stock sin movimiento. */
        const stockAnterior = Math.trunc(Number(previo.stock ?? 0));
        const stockNuevo = Math.trunc(Number(stock ?? 0));
        if (stockNuevo !== stockAnterior) {
            await conexion.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, NULL, 'AJUSTE', ?, 'EDICION_PRODUCTO')`,
                [empresa_id, id, Math.abs(stockNuevo - stockAnterior)]
            );
        }
        return resultado;
    },

    /* BORRADO DE PRODUCTO (2.2)  -  DOS MODOS DISTINTOS:
       - forzar=false (POR DEFECTO): DESACTIVACION (soft delete). El producto
         queda con activo=0: desaparece del catalogo pero se conservan sus
         ventas, movimientos e historial. Es lo que hace el boton "Desactivar".
       - forzar=true (?forzar=1): borrado FISICO definitivo. Las claves
         foraneas del esquema PostgreSQL ya estan preparadas:
           - venta_detalles.producto_id -> ON DELETE SET NULL
           - movimientos_inventario.producto_id -> ON DELETE SET NULL
         Asi el historial de ventas y movimientos se conserva aunque el
         producto desaparezca del catalogo. */
    async eliminar(id, empresa_id, forzar = false) {
        /* --- MODO SUAVE: desactivar --- */
        if (!forzar) {
            const [existentes] = await conexion.query(
                'SELECT activo FROM productos_producto WHERE id = ? AND empresa_id = ? LIMIT 1',
                [id, empresa_id]
            );
            if (!existentes.length) {
                throw new Error('El producto no existe o no pertenece a la empresa actual');
            }
            if (Number(existentes[0].activo) === 1) {
                await conexion.query(
                    'UPDATE productos_producto SET activo = 0 WHERE id = ? AND empresa_id = ?',
                    [id, empresa_id]
                );
            }
            return { desactivado: true };
        }

        /* --- MODO FORZADO: borrado fisico definitivo --- */
        const connection = await conexion.getConnection();
        try {
            await connection.beginTransaction();

            let resultado;
            if (empresa_id == null || empresa_id === undefined || Number(empresa_id) === 0) {
                [resultado] = await connection.query('DELETE FROM productos_producto WHERE id = ?', [id]);
            } else {
                [resultado] = await connection.query(
                    'DELETE FROM productos_producto WHERE id = ? AND empresa_id = ?',
                    [id, empresa_id]
                );
            }

            if (!resultado.affectedRows) {
                throw new Error('El producto no existe o no pertenece a la empresa actual');
            }

            await connection.commit();
            return resultado;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    },

    /* BORRADO MASIVO en zona de peligro.
       - siempre acotado a la empresa (empresa_id = ?);
       - definitivo=false: desactivacion (activo=0), conserva historial;
       - definitivo=true: borrado fisico (FKs ON DELETE SET NULL en ventas/
         movimientos conservan el historial);
       - todos=true: ignora `ids` y afecta a TODOS los productos de la empresa.
       Devuelve { procesados, noEncontrados }. */
    async eliminarMasivo(empresaId, { ids = [], definitivo = false, todos = false } = {}) {
        const idList = Array.isArray(ids)
            ? ids.map((id) => Math.trunc(Number(id))).filter((id) => Number.isFinite(id) && id > 0)
            : [];
        if (!todos && !idList.length) return { procesados: 0, noEncontrados: 0 };

        const connection = await conexion.getConnection();
        try {
            await connection.beginTransaction();

            let procesados = 0;
            let noEncontrados = 0;

            if (!todos) {
                // Separa placeholders `?` (pg-mem compatible, sin ANY($1)).
                const marcas = idList.map(() => '?').join(',');
                const [existentes] = await connection.query(
                    `SELECT id FROM productos_producto WHERE empresa_id = ? AND id IN (${marcas})`,
                    [empresaId, ...idList]
                );
                noEncontrados = idList.length - existingUnique(existentes).size;

                if (definitivo) {
                    const [resultado] = await connection.query(
                        `DELETE FROM productos_producto WHERE empresa_id = ? AND id IN (${marcas})`,
                        [empresaId, ...idList]
                    );
                    procesados = Number(resultado?.affectedRows || 0);
                } else {
                    const [resultado] = await connection.query(
                        `UPDATE productos_producto SET activo = 0 WHERE empresa_id = ? AND activo = 1 AND id IN (${marcas})`,
                        [empresaId, ...idList]
                    );
                    procesados = Number(resultado?.affectedRows || 0);
                    // Los que ya estaban inactivos cuentan como procesados si existen.
                    procesados = Math.max(procesados, idList.length - noEncontrados);
                }
            } else {
                if (definitivo) {
                    const [resultado] = await connection.query(
                        'DELETE FROM productos_producto WHERE empresa_id = ?',
                        [empresaId]
                    );
                    procesados = Number(resultado?.affectedRows || 0);
                } else {
                    const [resultado] = await connection.query(
                        'UPDATE productos_producto SET activo = 0 WHERE empresa_id = ? AND activo = 1',
                        [empresaId]
                    );
                    procesados = Number(resultado?.affectedRows || 0);
                }
            }

            await connection.commit();
            return { procesados, noEncontrados };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    },

    /* Kardex: movimientos de inventario de un producto de la empresa. */
    async movimientos(productoId, empresaId) {
        const [rows] = await conexion.query(
            `SELECT m.id, m.tipo, m.cantidad, m.referencia, m.fecha_creacion, m.usuario_id, u.usuario
             FROM movimientos_inventario m
             LEFT JOIN usuarios u ON u.id = m.usuario_id
             WHERE m.empresa_id = ? AND m.producto_id = ?
             ORDER BY m.fecha_creacion DESC, m.id DESC
             LIMIT 200`,
            [empresaId, productoId]
        );
        return rows;
    }
};

module.exports = Producto;
