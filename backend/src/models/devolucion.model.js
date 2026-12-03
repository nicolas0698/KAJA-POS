const conexion = require('../config/conexion');
const Auditoria = require('../services/auditoria.service');

const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;
const numeroNota = () => `NC-${Date.now()}-${String(Math.floor(Math.random() * 900) + 100)}`;

const ajustarStock = async (connection, productoId, empresaId, delta) => {
    const [rows] = await connection.query(
        'SELECT stock FROM productos_producto WHERE id = ? AND empresa_id = ? FOR UPDATE',
        [Math.trunc(Number(productoId)), Math.trunc(Number(empresaId))]
    );
    if (!rows.length) throw new Error('Producto no encontrado');
    const nuevo = Math.max(0, Number(rows[0].stock || 0) + delta);
    await connection.query(
        'UPDATE productos_producto SET stock = ? WHERE id = ? AND empresa_id = ?',
        [nuevo, Math.trunc(Number(productoId)), Math.trunc(Number(empresaId))]
    );
};

const crear = async ({ empresaId, usuarioId, ventaId, items, motivo }) => {
    const [ventas] = await conexion.query(
        'SELECT id, estado FROM ventas WHERE id = ? AND empresa_id = ? LIMIT 1',
        [ventaId, empresaId]
    );
    if (!ventas.length) throw Object.assign(new Error('Venta no encontrada'), { status: 404 });
    if (ventas[0].estado === 'ANULADA') throw Object.assign(new Error('La venta está anulada'), { status: 400 });

    const [detalles] = await conexion.query(
        'SELECT producto_id, cantidad, precio_unitario FROM venta_detalles WHERE venta_id = ?',
        [ventaId]
    );
    const [devueltosRows] = await conexion.query(
        `SELECT dd.producto_id, SUM(dd.cantidad) AS devuelto
         FROM devolucion_detalles dd
         INNER JOIN devoluciones d ON d.id = dd.devolucion_id
         WHERE d.venta_id = ? AND d.empresa_id = ? AND d.estado = 'APROBADA'
         GROUP BY dd.producto_id`,
        [ventaId, empresaId]
    );
    const vendido = new Map(detalles.map((d) => [Number(d.producto_id), { cantidad: Number(d.cantidad), precio: Number(d.precio_unitario) }]));
    const devuelto = new Map(devueltosRows.map((d) => [Number(d.producto_id), Number(d.devuelto)]));
    const normalizados = Array.isArray(items)
        ? items.map((item) => {
            const id = Math.trunc(Number(item?.producto_id));
            const cantidad = Math.trunc(Number(item?.cantidad || 0));
            const info = vendido.get(id);
            if (!info || !Number.isFinite(cantidad) || cantidad <= 0) {
                throw Object.assign(new Error('Los productos de la devolución no son válidos'), { status: 400 });
            }
            const maximo = info.cantidad - (devuelto.get(id) || 0);
            if (cantidad > maximo) {
                throw Object.assign(new Error('La cantidad a devolver supera lo vendido'), { status: 400 });
            }
            return { producto_id: id, cantidad, precio_unitario: info.precio, subtotal: roundMoney(info.precio * cantidad) };
        })
        : [];
    if (!normalizados.length) throw Object.assign(new Error('Debe indicar al menos un producto'), { status: 400 });

    const total = roundMoney(normalizados.reduce((acc, item) => acc + item.subtotal, 0));
    const nota = numeroNota();
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [resultado] = await connection.query(
            `INSERT INTO devoluciones (empresa_id, venta_id, usuario_id, numero_nota, motivo, total)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [empresaId, ventaId, usuarioId || null, nota, String(motivo || '').slice(0, 200), total]
        );
        for (const item of normalizados) {
            await connection.query(
                `INSERT INTO devolucion_detalles (devolucion_id, producto_id, cantidad, precio_unitario, subtotal)
                 VALUES (?, ?, ?, ?, ?)`,
                [resultado.insertId, item.producto_id, item.cantidad, item.precio_unitario, item.subtotal]
            );
            await ajustarStock(connection, item.producto_id, empresaId, item.cantidad);
            await connection.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, ?, 'AJUSTE', ?, ?)`,
                [empresaId, item.producto_id, usuarioId || null, item.cantidad, nota]
            );
        }
        await connection.commit();
        Auditoria.registrar({
            empresaId,
            usuarioId,
            accion: 'DEVOLUCION_VENTA',
            detalle: `${nota} · venta ${ventaId} · $${total}`
        }).catch(() => {});
        return { id: resultado.insertId, numero_nota: nota, total, detalles: normalizados };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const listar = async (empresaId, ventaId) => {
    const [rows] = await conexion.query(
        `SELECT d.id, d.numero_nota, d.motivo, d.total, d.estado, d.fecha_creacion
         FROM devoluciones d WHERE d.empresa_id = ? AND d.venta_id = ? ORDER BY d.fecha_creacion DESC`,
        [empresaId, ventaId]
    );
    return rows;
};

module.exports = { crear, listar };
