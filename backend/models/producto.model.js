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
            filters.push('(p.codigo LIKE ? OR p.nombre LIKE ?)');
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
                   CASE WHEN COALESCE(p.precio, 0) > 0 THEN ROUND(((COALESCE(p.precio, 0) - COALESCE(p.precio_compra, 0)) / p.precio) * 100, 2) ELSE 0 END AS margen_utilidad
            FROM productos_producto p
            LEFT JOIN categorias c ON c.id = p.categoria_id AND c.empresa_id = p.empresa_id
            WHERE ${where}
            ORDER BY p.${column} ${direction}`;

        if (page === '' || pageSize === '') {
            const [rows] = await conexion.query(baseSelect, params);
            return rows;
        }

        const safePage = Math.max(Number(page) || 1, 1);
        const safePageSize = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
        const [countRows] = await conexion.query(`SELECT COUNT(*) AS total FROM productos_producto p WHERE ${where}`, params);
        const [rows] = await conexion.query(`${baseSelect} LIMIT ? OFFSET ?`, [...params, safePageSize, (safePage - 1) * safePageSize]);
        return { rows, total: Number(countRows[0]?.total || 0), page: safePage, pageSize: safePageSize };
    },

    async crear(producto, empresa_id) {
        const codigoGenerado = (producto.codigo || '').trim() || await generarCodigoAutomatico(empresa_id);
        const categoriaId = await resolverCategoriaId(empresa_id, producto);
        const precioCompra = Number(producto.precio_compra ?? producto.precioCompra ?? 0);
        const precioVenta = Number(producto.precio ?? producto.precioVenta ?? 0);
        const [resultado] = await conexion.query(
            `INSERT INTO productos_producto
             (empresa_id, categoria_id, codigo, nombre, descripcion, precio_compra, precio, stock, activo, fecha_creacion)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [empresa_id, categoriaId, codigoGenerado, producto.nombre, producto.descripcion || '', precioCompra, precioVenta, producto.stock, producto.activo ?? 1]
        );
        return resultado;
    },

    async actualizar(id, producto, empresa_id) {
        const categoriaId = await resolverCategoriaId(empresa_id, producto);
        const precioCompra = Number(producto.precio_compra ?? producto.precioCompra ?? 0);
        const precioVenta = Number(producto.precio ?? producto.precioVenta ?? 0);
        const [resultado] = await conexion.query(
            `UPDATE productos_producto
             SET categoria_id = ?, codigo = ?, nombre = ?, descripcion = ?, precio_compra = ?, precio = ?, stock = ?, activo = ?
             WHERE id = ? AND empresa_id = ?`,
            [categoriaId, producto.codigo, producto.nombre, producto.descripcion || '', precioCompra, precioVenta, producto.stock, producto.activo ?? 1, id, empresa_id]
        );
        return resultado;
    },

    /* BORRADO DE PRODUCTO (2.2) — DOS MODOS DISTINTOS:
       - forzar=false (POR DEFECTO): DESACTIVACION (soft delete). El producto
         queda con activo=0: desaparece del catalogo pero se conservan sus
         ventas, movimientos e historial. Es lo que hace el boton "Desactivar".
       - forzar=true (?forzar=1): borrado FISICO definitivo. Antes se
         desasocian TODAS las tablas que lo referencian (descubiertas con
         information_schema), de modo que:
         - si la columna admite NULL, se desasocia y el historial se conserva;
         - si es NOT NULL, se vuelve nullable en el momento y luego se desasocia;
         - solo si eso no es posible, se borra la fila dependiente.
         Asi el DELETE nunca falla por FK (ER_ROW_IS_REFERENCED_2). */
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

            /* 1) TODAS LAS CLAVES FORANEAS QUE APUNTAN A productos_producto.id */
            const [referencias] = await connection.query(
                `SELECT k.TABLE_NAME, k.COLUMN_NAME, c.IS_NULLABLE, c.COLUMN_TYPE
                 FROM information_schema.KEY_COLUMN_USAGE k
                 JOIN information_schema.COLUMNS c
                   ON c.TABLE_SCHEMA = k.TABLE_SCHEMA AND c.TABLE_NAME = k.TABLE_NAME AND c.COLUMN_NAME = k.COLUMN_NAME
                 WHERE k.TABLE_SCHEMA = DATABASE()
                   AND k.REFERENCED_TABLE_NAME = 'productos_producto'
                   AND k.REFERENCED_COLUMN_NAME = 'id'`
            );

            for (const ref of referencias) {
                const tabla = ref.TABLE_NAME;
                const columna = ref.COLUMN_NAME;
                const sqlTabla = `\`${tabla}\``;
                const sqlColumna = `\`${columna}\``;

                /* information_schema puede entregar las claves en mayusculas o minusculas
                   segun el driver: se leen ambas variantes y se valida el tipo antes de alterar. */
                const tipoColumna = ref.COLUMN_TYPE || ref.column_type;
                const admiteNull = String(ref.IS_NULLABLE || ref.is_nullable || '').toUpperCase() === 'YES';

                /* Si la columna es NOT NULL se vuelve nullable (asi se conserva el historial). */
                if (!admiteNull && tipoColumna) {
                    try {
                        await connection.query(`ALTER TABLE ${sqlTabla} MODIFY COLUMN ${sqlColumna} ${tipoColumna} NULL`);
                    } catch (alterError) {
                        /* Si no se puede alterar, se continuara con el borrado de la fila dependiente. */
                    }
                }

                try {
                    await connection.query(`UPDATE ${sqlTabla} SET ${sqlColumna} = NULL WHERE ${sqlColumna} = ?`, [id]);
                } catch (nullError) {
                    await connection.query(`DELETE FROM ${sqlTabla} WHERE ${sqlColumna} = ?`, [id]);
                }
            }

            /* 2) BORRADO DEL PRODUCTO */
            let resultado;
            if (empresa_id == null || empresa_id === undefined || Number(empresa_id) === 0) {
                [resultado] = await connection.query('DELETE FROM productos_producto WHERE id = ?', [id]);
            } else {
                [resultado] = await connection.query('DELETE FROM productos_producto WHERE id = ? AND empresa_id = ?', [id, empresa_id]);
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
    }
};

module.exports = Producto;
