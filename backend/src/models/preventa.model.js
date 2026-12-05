const conexion = require('../config/conexion');
const Venta = require('./venta.model');
const toBool = require('../utils/toBool');

/* SIN DECIMALES: COP entero. */
const roundMoney = (value) => Math.round(Number(value) + Number.EPSILON);
const MAX_MESAS = 12;

const normalizePreventaItems = (items) => {
    if (!Array.isArray(items)) throw new Error('Los items de la preventa no son válidos');
    return items
        .map((item) => {
            const id = Number(item.producto_id ?? item.id);
            const cantidad = Number(item.cantidad);
            const precioRaw = item.precio_unitario ?? item.precioUnitario ?? item.precio;
            const precioUnitario = precioRaw == null || precioRaw === '' ? null : Number(precioRaw);
            if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cantidad) || cantidad <= 0) {
                throw new Error('Los productos y cantidades de la preventa no son válidos');
            }
            if (precioUnitario != null && (!Number.isFinite(precioUnitario) || precioUnitario < 0)) {
                throw new Error('El precio unitario no es válido');
            }
            return { id, cantidad, precioUnitario };
        });
};

const numeroPreventa = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    return `PV-${stamp}-${Math.floor(Math.random() * 900 + 100)}`;
};

/* Crea las 12 mesas de la empresa si no existen (idempotente). */
const asegurarMesas = async (executor, empresaId) => {
    for (let numero = 1; numero <= MAX_MESAS; numero += 1) {
        await executor.query(
            `INSERT INTO mesas (empresa_id, numero, nombre)
             VALUES (?, ?, ?)
             ON CONFLICT (empresa_id, numero) DO NOTHING`,
            [empresaId, numero, `Mesa ${numero}`]
        );
    }
};

const ivaTasa = async (executor, empresaId) => {
    const [rows] = await executor.query('SELECT iva_tasa FROM empresas WHERE id = ? LIMIT 1', [empresaId]);
    return Math.max(0, Number(rows?.[0]?.iva_tasa ?? 19));
};

const recalcular = async (executor, preventaId, empresaId) => {
    const tasaEmpresa = await ivaTasa(executor, empresaId);
    const [filaRows] = await executor.query(
        'SELECT aplicar_iva FROM preventas WHERE id = ? LIMIT 1',
        [preventaId]
    );
    /* IVA SELECCIONABLE: si la mesa no aplica IVA, iva=0, total=subtotal,
       iva_tasa=0. La tasa sigue siendo empresa.iva_tasa. */
    const aplicarIva = toBool(filaRows?.[0]?.aplicar_iva ?? 0);
    const tasa = aplicarIva ? tasaEmpresa : 0;
    const [rows] = await executor.query(
        'SELECT COALESCE(SUM(subtotal), 0) AS subtotal FROM preventa_detalles WHERE preventa_id = ?',
        [preventaId]
    );
    const subtotal = roundMoney(Number(rows?.[0]?.subtotal || 0));
    const iva = aplicarIva ? roundMoney(subtotal * (tasa / 100)) : 0;
    const total = roundMoney(subtotal + iva);
    await executor.query(
        `UPDATE preventas SET subtotal = ?, iva = ?, iva_tasa = ?, total = ?, fecha_actualizacion = now() WHERE id = ?`,
        [subtotal, iva, tasa, total, preventaId]
    );
};

const attachDetalles = async (preventa) => {
    if (!preventa) return null;
    const [detalles] = await conexion.query(
        `SELECT id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal
         FROM preventa_detalles WHERE preventa_id = ? ORDER BY id`,
        [preventa.id]
    );
    return { ...preventa, detalles };
};

const getById = async (id, empresaId) => {
    const [rows] = await conexion.query(
        `SELECT p.*, m.numero AS mesa_numero, m.nombre AS mesa_nombre
         FROM preventas p INNER JOIN mesas m ON m.id = p.mesa_id
         WHERE p.id = ? AND p.empresa_id = ? LIMIT 1`,
        [id, empresaId]
    );
    return attachDetalles(rows[0] || null);
};

const listarMesas = async (empresaId) => {
    try { await asegurarMesas(conexion, empresaId); } catch { /* lectura tolerante */ }

    const [mesas] = await conexion.query(
        `SELECT id, numero, nombre, activa FROM mesas WHERE empresa_id = ? ORDER BY numero LIMIT ${MAX_MESAS}`,
        [empresaId]
    );
    const [abiertas] = await conexion.query(
        `SELECT id, mesa_id, numero_preventa, total, fecha_creacion FROM preventas
         WHERE empresa_id = ? AND estado = 'ABIERTA'`,
        [empresaId]
    );
    const porMesa = new Map(abiertas.map((a) => [Number(a.mesa_id), a]));
    return mesas.map((m) => ({ ...m, preventa_abierta: porMesa.get(Number(m.id)) || null }));
};

const abrirMesa = async ({ empresaId, mesaNumero, usuarioId }) => {
    const numero = Math.trunc(Number(mesaNumero));
    if (!Number.isInteger(numero) || numero < 1 || numero > MAX_MESAS) {
        throw new Error(`Mesa inválida: debe ser un número entre 1 y ${MAX_MESAS}`);
    }
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        await asegurarMesas(connection, empresaId);

        const [mesas] = await connection.query(
            'SELECT id FROM mesas WHERE empresa_id = ? AND numero = ? LIMIT 1 FOR UPDATE',
            [empresaId, numero]
        );
        const mesa = mesas[0];
        if (!mesa) throw new Error('Mesa no encontrada');

        /* UNA preventa ABIERTA por mesa. */
        const [existentes] = await connection.query(
            `SELECT id FROM preventas WHERE mesa_id = ? AND estado = 'ABIERTA' ORDER BY id LIMIT 1 FOR UPDATE`,
            [mesa.id]
        );
        if (existentes.length) {
            await connection.commit();
            return getById(existentes[0].id, empresaId);
        }

        const tasa = await ivaTasa(connection, empresaId);
        /* IVA no automatico en mesas nuevas: el usuario lo activa con el boton. */
        const [result] = await connection.query(
            `INSERT INTO preventas (empresa_id, mesa_id, usuario_id, numero_preventa, estado, iva_tasa, aplicar_iva)
             VALUES (?, ?, ?, ?, 'ABIERTA', ?, 0)`,
            [empresaId, mesa.id, usuarioId || null, numeroPreventa(), tasa]
        );
        await connection.commit();
        return getById(result.insertId, empresaId);
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/* Reemplaza los items de una preventa ABIERTA. NO toca stock. Recalcula totales. */
const editar = async (id, empresaId, { items, notas, aplicar_iva } = {}) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT id, estado FROM preventas WHERE id = ? AND empresa_id = ? LIMIT 1 FOR UPDATE`,
            [id, empresaId]
        );
        const preventa = rows[0];
        if (!preventa) throw new Error('Preventa no encontrada');
        if (preventa.estado !== 'ABIERTA') throw new Error('Solo se puede editar una preventa ABIERTA');

        if (notas !== undefined) {
            await connection.query('UPDATE preventas SET notas = ? WHERE id = ?', [notas ? String(notas).slice(0, 255) : null, id]);
        }

        if (aplicar_iva !== undefined) {
            await connection.query('UPDATE preventas SET aplicar_iva = ? WHERE id = ?', [toBool(aplicar_iva) ? 1 : 0, id]);
        }

        if (items !== undefined) {
            const normalized = normalizePreventaItems(items);
            /* Valida que cada producto exista y esté activo; snapshot de codigo/nombre/precio.
               (El STOCK no se verifica aquí: se revalida al cerrar.) */
            const productos = new Map();
            for (const item of normalized) {
                if (productos.has(item.id)) continue;
                const [prodRows] = await connection.query(
                    'SELECT id, codigo, nombre, precio, activo FROM productos_producto WHERE id = ? AND empresa_id = ? LIMIT 1',
                    [item.id, empresaId]
                );
                const prod = prodRows[0];
                if (!prod || Number(prod.activo) !== 1) throw new Error(`Uno de los productos no está activo (#${item.id})`);
                productos.set(item.id, prod);
            }

            await connection.query('DELETE FROM preventa_detalles WHERE preventa_id = ?', [id]);
            for (const item of normalized) {
                const prod = productos.get(item.id);
                /* `precio_unitario` se guarda tal cual (numeric 12,2); `subtotal` COP entero. */
                const precio = item.precioUnitario != null ? Number(item.precioUnitario) : Number(prod.precio ?? 0);
                const subtotal = roundMoney(precio * item.cantidad);
                await connection.query(
                    `INSERT INTO preventa_detalles (preventa_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [id, prod.id, prod.codigo, prod.nombre, item.cantidad, precio, subtotal]
                );
            }
        }

        await recalcular(connection, id, empresaId);
        await connection.commit();
        return getById(id, empresaId);
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

const cancelar = async (id, empresaId) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT id, estado FROM preventas WHERE id = ? AND empresa_id = ? LIMIT 1 FOR UPDATE`,
            [id, empresaId]
        );
        const preventa = rows[0];
        if (!preventa) throw new Error('Preventa no encontrada');
        if (preventa.estado !== 'ABIERTA') throw new Error('Solo se puede cancelar una preventa ABIERTA');
        await connection.query(
            `UPDATE preventas SET estado = 'CANCELADA', fecha_cierre = now(), fecha_actualizacion = now() WHERE id = ?`,
            [id]
        );
        await connection.commit();
        return getById(id, empresaId);
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/* Cierra una preventa ABIERTA: crea venta EMITIDA reutilizando Venta.crear
   (stock + kardex + factura, UNA sola vez) y marca la preventa CERRADA.
   Mantiene el lock sobre la preventa durante todo el proceso. */
const cerrar = async ({ id, empresaId, usuarioId, caja = 'Caja principal', metodo_pago = 'EFECTIVO', pagos = null, aplicar_iva }) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT p.*, m.numero AS mesa_numero FROM preventas p INNER JOIN mesas m ON m.id = p.mesa_id
             WHERE p.id = ? AND p.empresa_id = ? LIMIT 1 FOR UPDATE`,
            [id, empresaId]
        );
        const preventa = rows[0];
        if (!preventa) throw new Error('Preventa no encontrada');
        if (preventa.estado !== 'ABIERTA') throw new Error('Solo se puede cerrar una preventa ABIERTA');

        /* Si se manda explicito, persiste el flag y RECALCULA totales antes
           de cerrar, para que preventa.total == venta.total. */
        if (aplicar_iva !== undefined) {
            await connection.query('UPDATE preventas SET aplicar_iva = ? WHERE id = ?', [toBool(aplicar_iva) ? 1 : 0, id]);
            preventa.aplicar_iva = toBool(aplicar_iva) ? 1 : 0;
            await recalcular(connection, id, empresaId);
        }

        const [detalles] = await connection.query(
            'SELECT producto_id, cantidad, precio_unitario FROM preventa_detalles WHERE preventa_id = ? ORDER BY id',
            [id]
        );
        const items = detalles
            .filter((d) => d.producto_id != null)
            .map((d) => ({ producto_id: Number(d.producto_id), cantidad: Number(d.cantidad), precio_unitario: Number(d.precio_unitario) }));
        if (!items.length) throw new Error('No se puede cerrar una preventa vacía');

        /* Venta real. Su propia transacción valida stock y descuenta UNA vez.
           clientUuid idempotente = 'preventa-<id>'. */
        const venta = await Venta.crear({
            empresaId,
            usuarioId: usuarioId || preventa.usuario_id || null,
            caja,
            items,
            metodo_pago,
            pagos,
            /* IVA seleccionable: mismo flag que uso la mesa para su total. */
            aplicar_iva: toBool(preventa.aplicar_iva ?? 0),
            clientUuid: `preventa-${id}`
        });

        await connection.query(
            `UPDATE preventas SET estado = 'CERRADA', venta_id = ?, fecha_cierre = now(), fecha_actualizacion = now() WHERE id = ?`,
            [venta.id, id]
        );
        await connection.commit();
        const preventaCerrada = await getById(id, empresaId);
        return { preventa: preventaCerrada, venta };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

module.exports = { MAX_MESAS, listarMesas, getById, abrirMesa, editar, cancelar, cerrar, asegurarMesas };
