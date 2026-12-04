const conexion = require('../config/conexion');
const Notificacion = require('./notificacion.model');
const Auditoria = require('../services/auditoria.service');
const { ajustarStock, roundMoney } = require('../services/inventario.service');

const normalizeItems = (items) => {
    if (!Array.isArray(items) || !items.length) throw new Error('La factura de compra debe contener productos');
    return items.map((item) => {
        const id = Number(item.producto_id ?? item.id);
        const cantidad = Number(item.cantidad);
        const precioRaw = item.precio_compra ?? item.precioUnitario ?? item.precio ?? item.costo;
        const precio = precioRaw == null || precioRaw === '' ? 0 : Number(precioRaw);
        if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cantidad) || cantidad <= 0) {
            throw new Error('Los productos y cantidades de la compra no son válidos');
        }
        if (!Number.isFinite(precio) || precio < 0) throw new Error('El precio de compra no es válido');
        return { id, cantidad, precio };
    });
};

/* Registra una FACTURA DE COMPRA (entrada de inventario). En UNA transaccion:
   - guarda factura + detalles,
   - AUMENTA stock por item (movimiento ENTRADA),
   - ACTUALIZA precio_compra (y no toca precio de venta),
   - notifica FACTURA_COMPRA a cada CAJERO activo de la empresa (no al admin).
   Llamar solo desde ruta restringida a administrador. */
const crear = async ({ empresaId, usuarioId, proveedor = null, numeroFactura = null, fechaCompra = null, notas = null, items }) => {
    const normalized = normalizeItems(items);
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();

        const ids = [...new Set(normalized.map((i) => i.id))];
        const [products] = await connection.query(
            `SELECT id, codigo, nombre FROM productos_producto
             WHERE empresa_id = ? AND id IN (${ids.map(() => '?').join(', ')})`,
            [empresaId, ...ids]
        );
        const byId = new Map(products.map((p) => [Number(p.id), p]));

        const subtotalTotal = roundMoney(normalized.reduce((sum, i) => sum + roundMoney(i.precio * i.cantidad), 0));
        const numero = numeroFactura ? String(numeroFactura).slice(0, 60) : `COMPRA-${Date.now()}`;

        const [result] = await connection.query(
            `INSERT INTO facturas_compra (empresa_id, usuario_id, proveedor, numero_factura, fecha_compra, subtotal, total, notas)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [empresaId, usuarioId || null, proveedor ? String(proveedor).slice(0, 150) : null, numero,
                fechaCompra || null, subtotalTotal, subtotalTotal, notas ? String(notas).slice(0, 255) : null]
        );
        const facturaId = result.insertId;

        for (const item of normalized) {
            const prod = byId.get(item.id);
            if (!prod) throw new Error(`Producto #${item.id} no encontrado en esta empresa`);
            const subtotal = roundMoney(item.precio * item.cantidad);
            await connection.query(
                `INSERT INTO factura_compra_detalles (factura_compra_id, producto_id, codigo, nombre_producto, cantidad, precio_compra, subtotal)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [facturaId, prod.id, prod.codigo, prod.nombre, item.cantidad, roundMoney(item.precio), subtotal]
            );
            /* AUMENTA INVENTARIO (movimiento ENTRADA) referenciando la compra. */
            await ajustarStock(connection, {
                productoId: item.id, empresaId, delta: item.cantidad, tipo: 'ENTRADA',
                usuarioId, referencia: `COMPRA ${numero}`
            });
            /* ACTUALIZA precio_compra (costo); no toca precio de venta. */
            await connection.query(
                'UPDATE productos_producto SET precio_compra = ? WHERE id = ? AND empresa_id = ?',
                [roundMoney(item.precio), item.id, empresaId]
            );
        }

        await connection.commit();

        /* NOTIFICACION AL CAJERO/CAJEROS (no al admin que registra).
           Notificaciones dirigidas por usuario_id. */
        const [cajeros] = await conexion.query(
            `SELECT id FROM usuarios
             WHERE empresa_id = ? AND activo = 1 AND UPPER(rol) = 'CAJERO'`,
            [empresaId]
        );
        const titulo = 'Factura de compra registrada';
        const mensaje = `${proveedor ? proveedor + ' · ' : ''}${numero}: inventario aumentado (${normalized.reduce((s, i) => s + i.cantidad, 0)} unidades). Total ${subtotalTotal}.`;
        for (const cajero of cajeros) {
            await Notificacion.crear(empresaId, { tipo: 'FACTURA_COMPRA', titulo, mensaje, usuario_id: cajero.id }).catch(() => {});
        }

        await Auditoria.registrar({
            empresaId, usuarioId, accion: 'FACTURA_COMPRA_CREADA',
            detalle: `Factura de compra ${numero} (${proveedor || 'sin proveedor'}) total ${subtotalTotal}; +stock`
        }).catch(() => {});

        return { id: facturaId, numero_factura: numero, proveedor: proveedor || null, total: subtotalTotal, items: normalized.length, notificados_cajeros: cajeros.length };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

const getById = async (id, empresaId) => {
    const [rows] = await conexion.query('SELECT * FROM facturas_compra WHERE id = ? AND empresa_id = ? LIMIT 1', [id, empresaId]);
    if (!rows[0]) return null;
    const [detalles] = await conexion.query('SELECT * FROM factura_compra_detalles WHERE factura_compra_id = ? ORDER BY id', [id]);
    return { ...rows[0], detalles };
};

const listar = async (empresaId) => {
    const [rows] = await conexion.query(
        'SELECT * FROM facturas_compra WHERE empresa_id = ? ORDER BY fecha_creacion DESC, id DESC LIMIT 100',
        [empresaId]
    );
    return rows;
};

module.exports = { crear, getById, listar };
