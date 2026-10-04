const conexion = require('../config/conexion');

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
            LEFT JOIN categorias c ON c.id = p.categoria_id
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

    async obtenerPorId(id, empresa_id) {
        const [resultados] = await conexion.query(
            `SELECT p.*, COALESCE(c.nombre, 'General') AS categoria,
                    COALESCE(p.precio_compra, 0) AS precio_compra,
                    COALESCE(p.precio, 0) AS precio_venta,
                    (COALESCE(p.precio, 0) - COALESCE(p.precio_compra, 0)) AS utilidad
             FROM productos_producto p
             LEFT JOIN categorias c ON c.id = p.categoria_id
             WHERE p.id = ? AND p.empresa_id = ?`,
            [id, empresa_id]
        );
        return resultados[0];
    },

    async crear(producto, empresa_id) {
        const codigoGenerado = (producto.codigo || '').trim() || await generarCodigoAutomatico(empresa_id);
        const precioCompra = Number(producto.precio_compra ?? producto.precioCompra ?? 0);
        const precioVenta = Number(producto.precio ?? producto.precioVenta ?? 0);
        const [resultado] = await conexion.query(
            `INSERT INTO productos_producto
             (empresa_id, categoria_id, codigo, nombre, descripcion, precio_compra, precio, stock, activo, fecha_creacion)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [empresa_id, producto.categoria_id || null, codigoGenerado, producto.nombre, producto.descripcion || '', precioCompra, precioVenta, producto.stock, producto.activo ?? 1]
        );
        return resultado;
    },

    async actualizar(id, producto, empresa_id) {
        const precioCompra = Number(producto.precio_compra ?? producto.precioCompra ?? 0);
        const precioVenta = Number(producto.precio ?? producto.precioVenta ?? 0);
        const [resultado] = await conexion.query(
            `UPDATE productos_producto
             SET categoria_id = ?, codigo = ?, nombre = ?, descripcion = ?, precio_compra = ?, precio = ?, stock = ?, activo = ?
             WHERE id = ? AND empresa_id = ?`,
            [producto.categoria_id || null, producto.codigo, producto.nombre, producto.descripcion || '', precioCompra, precioVenta, producto.stock, producto.activo ?? 1, id, empresa_id]
        );
        return resultado;
    },

    /* ELIMINADO DEFINITIVO DE PRODUCTO POR ID Y EMPRESA.
       Se elimina fisicamente del catalogo para cumplir la regla del sistema.
       El historial de ventas se conserva: se desasocian los detalles (SET NULL cuando
       la columna lo permite) y los movimientos de inventario del producto se borran,
       porque su producto_id es NOT NULL y bloqueaba el DELETE con error de FK. */
    async eliminar(id, empresa_id, forzar = true) {
        const connection = await conexion.getConnection();
        try {
            await connection.beginTransaction();

            /* 1) DETALLES DE VENTA: se desasocian (NULL) si la columna lo admite. */
            const [detalleCols] = await connection.query(
                `SELECT is_nullable FROM information_schema.columns
                 WHERE table_schema = DATABASE() AND table_name = 'venta_detalles' AND column_name = 'producto_id' LIMIT 1`
            );
            if (detalleCols.length && String(detalleCols[0].is_nullable).toUpperCase() === 'YES') {
                await connection.query('UPDATE venta_detalles SET producto_id = NULL WHERE producto_id = ?', [id]);
            }

            /* 2) MOVIMIENTOS DE INVENTARIO: producto_id es NOT NULL, por eso se BORRAN
                  los movimientos del producto en vez de dejarlos huerfanos. */
            const [movCols] = await connection.query(
                `SELECT is_nullable FROM information_schema.columns
                 WHERE table_schema = DATABASE() AND table_name = 'movimientos_inventario' AND column_name = 'producto_id' LIMIT 1`
            );
            if (movCols.length && String(movCols[0].is_nullable).toUpperCase() === 'YES') {
                await connection.query('UPDATE movimientos_inventario SET producto_id = NULL WHERE producto_id = ?', [id]);
            } else {
                await connection.query('DELETE FROM movimientos_inventario WHERE producto_id = ?', [id]);
            }

            /* 3) AUDITORIA: si existe la columna producto_id, se desasocia igual. */
            const [audCols] = await connection.query(
                `SELECT is_nullable FROM information_schema.columns
                 WHERE table_schema = DATABASE() AND table_name = 'auditoria' AND column_name = 'producto_id' LIMIT 1`
            );
            if (audCols.length) {
                if (String(audCols[0].is_nullable).toUpperCase() === 'YES') {
                    await connection.query('UPDATE auditoria SET producto_id = NULL WHERE producto_id = ?', [id]);
                } else {
                    await connection.query('DELETE FROM auditoria WHERE producto_id = ?', [id]);
                }
            }

            /* 4) BORRADO DEL PRODUCTO */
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
