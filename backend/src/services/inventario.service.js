const conexion = require('../config/conexion');

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/* Ajusta stock de forma atomica dentro de una transaccion abierta.
   delta != 0 (positivo aumenta, negativo descuenta). NO permite stock negativo.
   Registra movimientos_inventario con `tipo`. Devuelve el stock nuevo. */
const ajustarStock = async (connection, { productoId, empresaId, delta, tipo = 'AJUSTE', usuarioId = null, referencia = null }) => {
    const pid = Math.trunc(Number(productoId));
    const eid = Math.trunc(Number(empresaId));
    const d = Math.trunc(Number(delta));
    if (!Number.isInteger(pid) || pid <= 0) throw new Error('Producto inválido');
    if (!Number.isInteger(d) || d === 0) throw new Error('La cantidad de ajuste debe ser un entero distinto de 0');

    const [rows] = await connection.query(
        'SELECT stock, nombre FROM productos_producto WHERE id = ? AND empresa_id = ? FOR UPDATE',
        [pid, eid]
    );
    const prod = rows?.[0];
    if (!prod) throw new Error('Producto no encontrado');
    const actual = Math.trunc(Number(prod.stock ?? 0));
    const nuevo = actual + d;
    if (nuevo < 0) {
        throw new Error(`Stock insuficiente para ${prod.nombre || 'el producto'}: hay ${actual}, se intenta descontar ${-d}`);
    }
    await connection.query('UPDATE productos_producto SET stock = ? WHERE id = ? AND empresa_id = ?', [nuevo, pid, eid]);
    await connection.query(
        `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [eid, pid, usuarioId || null, tipo, Math.abs(d), referencia]
    );
    return { stockAnterior: actual, stockNuevo: nuevo, productoId: pid };
};

/* AJUSTE DE INVENTARIO manual: aumenta o descuenta N unidades de un producto. */
const ajustarInventario = async ({ empresaId, productoId, delta, motivo = null, usuarioId = null }) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const resultado = await ajustarStock(connection, {
            productoId, empresaId, delta, tipo: 'AJUSTE', usuarioId,
            referencia: motivo ? `AJUSTE: ${String(motivo).slice(0, 100)}` : 'AJUSTE_MANUAL'
        });
        await connection.commit();
        return { ...resultado, motivo: motivo || null };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/* Ajuste masivo: aplica varios ajustes en una sola transaccion (todo-o-nada). */
const ajustarInventarioMasivo = async ({ empresaId, items = [], motivo = null, usuarioId = null }) => {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error('Debes enviar al menos un producto para ajustar');
    }
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const resultados = [];
        for (const item of items) {
            const productoId = Number(item?.producto_id ?? item?.productoId);
            let delta = item?.delta;
            if (delta == null) {
                const cantidad = Math.abs(Math.trunc(Number(item?.cantidad || 0)));
                const tipo = String(item?.tipo || 'AUMENTAR').toUpperCase();
                delta = tipo.startsWith('DESC') || tipo.startsWith('REST') || tipo.startsWith('SALIDA') ? -cantidad : cantidad;
            }
            delta = Math.trunc(Number(delta));
            const motivoItem = item?.motivo ?? motivo ?? null;
            const resultado = await ajustarStock(connection, {
                productoId,
                empresaId,
                delta,
                tipo: 'AJUSTE',
                usuarioId,
                referencia: motivoItem ? `AJUSTE: ${String(motivoItem).slice(0, 100)}` : 'AJUSTE_MANUAL'
            });
            resultados.push({ ...resultado, delta, motivo: motivoItem || null });
        }
        await connection.commit();
        return { aplicados: resultados.length, items: resultados };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

module.exports = { ajustarStock, ajustarInventario, ajustarInventarioMasivo, roundMoney };
