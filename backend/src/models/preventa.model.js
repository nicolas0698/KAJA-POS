const conexion = require('../config/conexion');
const Venta = require('./venta.model');
const toBool = require('../utils/toBool');

/* SIN DECIMALES: COP entero. */
const roundMoney = (value) => Math.round(Number(value) + Number.EPSILON);
const MAX_MESAS = 12;
const MAX_CUENTAS = 50;

const normalizePreventaItems = (items) => {
    if (!Array.isArray(items)) throw new Error('Los items de la preventa no son válidos');
    return items
        .map((item) => {
            const id = Number(item.producto_id ?? item.id);
            const cantidad = Number(item.cantidad);
            const precioRaw = item.precio_unitario ?? item.precioUnitario ?? item.precio;
            const precioUnitario = precioRaw == null || precioRaw === '' ? null : Number(precioRaw);
            const cuenta = Number(item.cuenta ?? 1);
            if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cantidad) || cantidad <= 0) {
                throw new Error('Los productos y cantidades de la preventa no son válidos');
            }
            if (precioUnitario != null && (!Number.isFinite(precioUnitario) || precioUnitario < 0)) {
                throw new Error('El precio unitario no es válido');
            }
            if (!Number.isInteger(cuenta) || cuenta < 1 || cuenta > MAX_CUENTAS) {
                throw new Error('La cuenta de la preventa no es válida');
            }
            return { id, cantidad, precioUnitario, cuenta };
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
    const aplicarIva = toBool(filaRows?.[0]?.aplicar_iva ?? 1);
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
        `SELECT id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal, cuenta
         FROM preventa_detalles WHERE preventa_id = ? ORDER BY cuenta, id`,
        [preventa.id]
    );
    const [cuentas] = await conexion.query(
        `SELECT id, numero, nombre, estado, venta_id, origen_mesa_numero,
                fecha_creacion, fecha_traslado, fecha_cierre
         FROM preventa_cuentas WHERE preventa_id = ? ORDER BY numero`,
        [preventa.id]
    );
    return { ...preventa, cuentas, detalles };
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
        `SELECT id, mesa_id, numero_preventa, total, fecha_creacion
         FROM preventas
         WHERE empresa_id = ? AND estado = 'ABIERTA'`,
        [empresaId]
    );
    /* Conteo de cuentas abiertas por preventa (sin subconsultas correlacionadas). */
    const idsAbiertas = abiertas.map((a) => a.id);
    const cuentasPorPreventa = new Map();
    if (idsAbiertas.length) {
        const placeholders = idsAbiertas.map(() => '?').join(', ');
        const [cuentas] = await conexion.query(
            `SELECT preventa_id, COUNT(*) AS total FROM preventa_cuentas
             WHERE estado = 'ABIERTA' AND preventa_id IN (${placeholders})
             GROUP BY preventa_id`,
            idsAbiertas
        );
        for (const row of cuentas) cuentasPorPreventa.set(Number(row.preventa_id), Number(row.total || 0));
    }
    const porMesa = new Map(abiertas.map((a) => [Number(a.mesa_id), a]));
    return mesas.map((m) => {
        const abierta = porMesa.get(Number(m.id)) || null;
        return {
            ...m,
            preventa_abierta: abierta
                ? { ...abierta, cuentas_abiertas: cuentasPorPreventa.get(Number(abierta.id)) ?? 0 }
                : null
        };
    });
};

/** Renombra una mesa. Nombre vacío vuelve al valor por defecto "Mesa N". */
const renombrarMesa = async (empresaId, mesaNumero, nombre) => {
    const numero = Math.trunc(Number(mesaNumero));
    if (!Number.isInteger(numero) || numero < 1 || numero > MAX_MESAS) {
        throw new Error(`Mesa inválida: debe ser un número entre 1 y ${MAX_MESAS}`);
    }
    await asegurarMesas(conexion, empresaId);
    const limpio = String(nombre ?? '').trim().slice(0, 80);
    const final = limpio || `Mesa ${numero}`;
    const [result] = await conexion.query(
        'UPDATE mesas SET nombre = ? WHERE empresa_id = ? AND numero = ?',
        [final, empresaId, numero]
    );
    if (!result.affectedRows) throw new Error('Mesa no encontrada');
    const [rows] = await conexion.query(
        'SELECT id, numero, nombre, activa FROM mesas WHERE empresa_id = ? AND numero = ? LIMIT 1',
        [empresaId, numero]
    );
    return rows[0] || null;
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
            /* Defensivo: garantiza la Cuenta 1 en preventas creadas antes de 0032. */
            await connection.query(
                `INSERT INTO preventa_cuentas (preventa_id, numero) VALUES (?, 1)
                 ON CONFLICT (preventa_id, numero) DO NOTHING`,
                [existentes[0].id]
            );
            await connection.commit();
            return getById(existentes[0].id, empresaId);
        }

        /* IVA APAGADO POR DEFECTO: la mesa arranca sin IVA (iva=0, iva_tasa=0).
           El cajero lo activa manualmente si la cuenta lo requiere. */
        const [result] = await connection.query(
            `INSERT INTO preventas (empresa_id, mesa_id, usuario_id, numero_preventa, estado, iva_tasa, aplicar_iva)
             VALUES (?, ?, ?, ?, 'ABIERTA', 0, 0)`,
            [empresaId, mesa.id, usuarioId || null, numeroPreventa()]
        );
        await connection.query(
            `INSERT INTO preventa_cuentas (preventa_id, numero) VALUES (?, 1)
             ON CONFLICT (preventa_id, numero) DO NOTHING`,
            [result.insertId]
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

            /* Cada línea pertenece a una sub-cuenta. No se puede guardar en una
               cuenta ya cobrada; si la cuenta no existe todavía se crea. */
            const cuentasUsadas = [...new Set(normalized.map((item) => item.cuenta))];
            for (const numeroCuenta of cuentasUsadas) {
                const [cuentaRows] = await connection.query(
                    'SELECT numero, estado FROM preventa_cuentas WHERE preventa_id = ? AND numero = ? LIMIT 1 FOR UPDATE',
                    [id, numeroCuenta]
                );
                if (!cuentaRows.length) {
                    await connection.query(
                        'INSERT INTO preventa_cuentas (preventa_id, numero) VALUES (?, ?)',
                        [id, numeroCuenta]
                    );
                } else if (cuentaRows[0].estado !== 'ABIERTA') {
                    throw new Error(`La Cuenta ${numeroCuenta} ya está cerrada`);
                }
            }

            await connection.query('DELETE FROM preventa_detalles WHERE preventa_id = ?', [id]);
            for (const item of normalized) {
                const prod = productos.get(item.id);
                /* `precio_unitario` se guarda tal cual (numeric 12,2); `subtotal` COP entero. */
                const precio = item.precioUnitario != null ? Number(item.precioUnitario) : Number(prod.precio ?? 0);
                const subtotal = roundMoney(precio * item.cantidad);
                await connection.query(
                    `INSERT INTO preventa_detalles
                       (preventa_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal, cuenta)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [id, prod.id, prod.codigo, prod.nombre, item.cantidad, precio, subtotal, item.cuenta]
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
        await connection.query(
            `UPDATE preventa_cuentas SET estado = 'CERRADA', fecha_cierre = now()
             WHERE preventa_id = ? AND estado = 'ABIERTA'`,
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
        /* El cierre completo salda todas las sub-cuentas abiertas. */
        await connection.query(
            `UPDATE preventa_cuentas SET estado = 'CERRADA', venta_id = ?, fecha_cierre = now()
             WHERE preventa_id = ? AND estado = 'ABIERTA'`,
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

/* =========================================================================
   SUB-CUENTAS: crear / eliminar / cobrar / trasladar
   ========================================================================= */

/** Crea la siguiente sub-cuenta de una preventa ABIERTA. */
const crearCuenta = async ({ id, empresaId, nombre = null }) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            'SELECT id, estado FROM preventas WHERE id = ? AND empresa_id = ? LIMIT 1 FOR UPDATE',
            [id, empresaId]
        );
        if (!rows[0]) throw new Error('Preventa no encontrada');
        if (rows[0].estado !== 'ABIERTA') throw new Error('Solo se pueden crear cuentas en una preventa ABIERTA');

        const [maxRows] = await connection.query(
            'SELECT COALESCE(MAX(numero), 0) AS maximo FROM preventa_cuentas WHERE preventa_id = ?',
            [id]
        );
        const numero = Number(maxRows?.[0]?.maximo || 0) + 1;
        if (numero > MAX_CUENTAS) throw new Error(`Máximo ${MAX_CUENTAS} cuentas por mesa`);

        await connection.query(
            'INSERT INTO preventa_cuentas (preventa_id, numero, nombre) VALUES (?, ?, ?)',
            [id, numero, nombre ? String(nombre).trim().slice(0, 40) : null]
        );
        await connection.commit();
        return getById(id, empresaId);
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/** Elimina una sub-cuenta vacía (no se puede quitar la última). */
const eliminarCuenta = async ({ id, empresaId, cuenta }) => {
    const numeroCuenta = Math.trunc(Number(cuenta));
    if (!Number.isInteger(numeroCuenta) || numeroCuenta < 1 || numeroCuenta > MAX_CUENTAS) {
        throw new Error('Cuenta inválida');
    }
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            'SELECT id, estado FROM preventas WHERE id = ? AND empresa_id = ? LIMIT 1 FOR UPDATE',
            [id, empresaId]
        );
        if (!rows[0]) throw new Error('Preventa no encontrada');
        if (rows[0].estado !== 'ABIERTA') throw new Error('Solo se pueden eliminar cuentas de una preventa ABIERTA');

        const [cuentaRows] = await connection.query(
            'SELECT numero, estado FROM preventa_cuentas WHERE preventa_id = ? AND numero = ? LIMIT 1 FOR UPDATE',
            [id, numeroCuenta]
        );
        if (!cuentaRows[0]) throw new Error('Cuenta no encontrada');
        if (cuentaRows[0].estado !== 'ABIERTA') throw new Error('Solo se puede eliminar una cuenta abierta');

        const [detalleRows] = await connection.query(
            'SELECT COUNT(*) AS total FROM preventa_detalles WHERE preventa_id = ? AND cuenta = ?',
            [id, numeroCuenta]
        );
        if (Number(detalleRows?.[0]?.total || 0) > 0) throw new Error('La cuenta tiene productos; vacíala antes de eliminarla');

        const [totalCuentas] = await connection.query(
            'SELECT COUNT(*) AS total FROM preventa_cuentas WHERE preventa_id = ?',
            [id]
        );
        if (Number(totalCuentas?.[0]?.total || 0) <= 1) throw new Error('La mesa debe conservar al menos una cuenta');

        await connection.query(
            'DELETE FROM preventa_cuentas WHERE preventa_id = ? AND numero = ?',
            [id, numeroCuenta]
        );
        await connection.commit();
        return getById(id, empresaId);
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/** Cierra (cobra) UNA sub-cuenta: venta + stock solo de sus productos. */
const cerrarCuenta = async ({
    id,
    empresaId,
    usuarioId,
    cuenta,
    caja = 'Caja principal',
    metodo_pago = 'EFECTIVO',
    pagos = null,
    aplicar_iva
}) => {
    const numeroCuenta = Math.trunc(Number(cuenta));
    if (!Number.isInteger(numeroCuenta) || numeroCuenta < 1 || numeroCuenta > MAX_CUENTAS) {
        throw new Error('Cuenta inválida');
    }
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

        const [cuentaRows] = await connection.query(
            'SELECT numero, estado, venta_id FROM preventa_cuentas WHERE preventa_id = ? AND numero = ? LIMIT 1 FOR UPDATE',
            [id, numeroCuenta]
        );
        const cuentaRow = cuentaRows[0];
        if (!cuentaRow) throw new Error('Cuenta no encontrada');
        if (preventa.estado === 'CANCELADA') throw new Error('No se puede cobrar una cuenta de una preventa CANCELADA');
        if (cuentaRow.estado === 'CERRADA') {
            /* Reintento/doble clic: devuelve la venta ya generada si existe. */
            if (cuentaRow.venta_id) {
                await connection.commit();
                const venta = await Venta.getById(cuentaRow.venta_id, empresaId);
                return { preventa: await getById(id, empresaId), venta, yaCerrada: true };
            }
            throw new Error('La cuenta ya está cerrada');
        }
        if (preventa.estado !== 'ABIERTA') throw new Error('Solo se puede cobrar una cuenta de una preventa ABIERTA');

        if (aplicar_iva !== undefined) {
            await connection.query('UPDATE preventas SET aplicar_iva = ? WHERE id = ?', [toBool(aplicar_iva) ? 1 : 0, id]);
            preventa.aplicar_iva = toBool(aplicar_iva) ? 1 : 0;
            await recalcular(connection, id, empresaId);
        }

        const [detalles] = await connection.query(
            'SELECT producto_id, cantidad, precio_unitario FROM preventa_detalles WHERE preventa_id = ? AND cuenta = ? ORDER BY id',
            [id, numeroCuenta]
        );
        const items = detalles
            .filter((d) => d.producto_id != null)
            .map((d) => ({ producto_id: Number(d.producto_id), cantidad: Number(d.cantidad), precio_unitario: Number(d.precio_unitario) }));
        if (!items.length) throw new Error('La cuenta no tiene productos para cobrar');

        /* Idempotente por (preventa, cuenta): el número de cuenta nunca se reutiliza. */
        const venta = await Venta.crear({
            empresaId,
            usuarioId: usuarioId || preventa.usuario_id || null,
            caja,
            items,
            metodo_pago,
            pagos,
            aplicar_iva: toBool(preventa.aplicar_iva ?? 0),
            clientUuid: `preventa-${id}-c${numeroCuenta}`
        });

        await connection.query('DELETE FROM preventa_detalles WHERE preventa_id = ? AND cuenta = ?', [id, numeroCuenta]);
        await connection.query(
            `UPDATE preventa_cuentas SET estado = 'CERRADA', venta_id = ?, fecha_cierre = now()
             WHERE preventa_id = ? AND numero = ?`,
            [venta.id, id, numeroCuenta]
        );
        await recalcular(connection, id, empresaId);

        const [restantes] = await connection.query(
            'SELECT COUNT(*) AS total FROM preventa_detalles WHERE preventa_id = ?',
            [id]
        );
        if (Number(restantes?.[0]?.total || 0) === 0) {
            /* Mesa saldada: la preventa se marca CERRADA con la última venta. */
            await connection.query(
                `UPDATE preventas SET estado = 'CERRADA', venta_id = ?, fecha_cierre = now(), fecha_actualizacion = now() WHERE id = ?`,
                [venta.id, id]
            );
        }
        await connection.commit();
        return { preventa: await getById(id, empresaId), venta };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

/** Traslada UNA sub-cuenta completa a otra mesa (sin venta ni stock). */
const trasladarCuenta = async ({ id, empresaId, usuarioId, cuenta, mesaDestino }) => {
    const numeroCuenta = Math.trunc(Number(cuenta));
    const destinoNumero = Math.trunc(Number(mesaDestino));
    if (!Number.isInteger(numeroCuenta) || numeroCuenta < 1 || numeroCuenta > MAX_CUENTAS) {
        throw new Error('Cuenta inválida');
    }
    if (!Number.isInteger(destinoNumero) || destinoNumero < 1 || destinoNumero > MAX_MESAS) {
        throw new Error(`Mesa destino inválida: debe ser un número entre 1 y ${MAX_MESAS}`);
    }

    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT p.*, m.numero AS mesa_numero FROM preventas p INNER JOIN mesas m ON m.id = p.mesa_id
             WHERE p.id = ? AND p.empresa_id = ? LIMIT 1 FOR UPDATE`,
            [id, empresaId]
        );
        const origen = rows[0];
        if (!origen) throw new Error('Preventa no encontrada');
        if (origen.estado !== 'ABIERTA') throw new Error('Solo se pueden trasladar cuentas de una preventa ABIERTA');
        if (Number(origen.mesa_numero) === destinoNumero) throw new Error('La cuenta ya pertenece a esa mesa');

        const [cuentaRows] = await connection.query(
            'SELECT numero, estado FROM preventa_cuentas WHERE preventa_id = ? AND numero = ? LIMIT 1 FOR UPDATE',
            [id, numeroCuenta]
        );
        if (!cuentaRows[0]) throw new Error('Cuenta no encontrada');
        if (cuentaRows[0].estado !== 'ABIERTA') throw new Error('Solo se puede trasladar una cuenta abierta');

        const [detalleRows] = await connection.query(
            'SELECT COUNT(*) AS total FROM preventa_detalles WHERE preventa_id = ? AND cuenta = ?',
            [id, numeroCuenta]
        );
        if (Number(detalleRows?.[0]?.total || 0) === 0) throw new Error('La cuenta no tiene productos para trasladar');

        await asegurarMesas(connection, empresaId);
        const [mesaRows] = await connection.query(
            'SELECT id, numero FROM mesas WHERE empresa_id = ? AND numero = ? LIMIT 1',
            [empresaId, destinoNumero]
        );
        const mesaDestinoRow = mesaRows[0];
        if (!mesaDestinoRow) throw new Error('Mesa destino no encontrada');

        const [destinoRows] = await connection.query(
            `SELECT id FROM preventas WHERE mesa_id = ? AND estado = 'ABIERTA' ORDER BY id LIMIT 1 FOR UPDATE`,
            [mesaDestinoRow.id]
        );
        let destinoId;
        let numeroDestino;
        if (destinoRows.length) {
            destinoId = destinoRows[0].id;
            const [maxRows] = await connection.query(
                'SELECT COALESCE(MAX(numero), 0) AS maximo FROM preventa_cuentas WHERE preventa_id = ?',
                [destinoId]
            );
            numeroDestino = Number(maxRows?.[0]?.maximo || 0) + 1;
            if (numeroDestino > MAX_CUENTAS) throw new Error(`La mesa destino ya tiene ${MAX_CUENTAS} cuentas`);
        } else {
            const [result] = await connection.query(
                `INSERT INTO preventas (empresa_id, mesa_id, usuario_id, numero_preventa, estado, iva_tasa, aplicar_iva)
                 VALUES (?, ?, ?, ?, 'ABIERTA', 0, 0)`,
                [empresaId, mesaDestinoRow.id, usuarioId || null, numeroPreventa()]
            );
            destinoId = result.insertId;
            numeroDestino = 1;
        }

        await connection.query(
            `INSERT INTO preventa_cuentas (preventa_id, numero, origen_mesa_numero, fecha_traslado)
             VALUES (?, ?, ?, now())`,
            [destinoId, numeroDestino, Number(origen.mesa_numero)]
        );
        await connection.query(
            'UPDATE preventa_detalles SET preventa_id = ?, cuenta = ? WHERE preventa_id = ? AND cuenta = ?',
            [destinoId, numeroDestino, id, numeroCuenta]
        );
        await connection.query(
            'DELETE FROM preventa_cuentas WHERE preventa_id = ? AND numero = ?',
            [id, numeroCuenta]
        );

        /* La mesa origen debe seguir operable: si quedó sin cuentas abiertas,
           se le crea una nueva con el menor número libre. */
        const [abiertas] = await connection.query(
            `SELECT COUNT(*) AS total FROM preventa_cuentas WHERE preventa_id = ? AND estado = 'ABIERTA'`,
            [id]
        );
        if (Number(abiertas?.[0]?.total || 0) === 0) {
            const [usados] = await connection.query(
                'SELECT numero FROM preventa_cuentas WHERE preventa_id = ? ORDER BY numero',
                [id]
            );
            const ocupados = new Set(usados.map((row) => Number(row.numero)));
            let nuevo = 1;
            while (ocupados.has(nuevo) && nuevo <= MAX_CUENTAS) nuevo += 1;
            await connection.query(
                'INSERT INTO preventa_cuentas (preventa_id, numero) VALUES (?, ?)',
                [id, nuevo]
            );
        }

        await recalcular(connection, id, empresaId);
        await recalcular(connection, destinoId, empresaId);
        await connection.commit();

        return {
            origen: await getById(id, empresaId),
            destino: await getById(destinoId, empresaId),
            cuenta_destino: numeroDestino
        };
    } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
    } finally { connection.release(); }
};

module.exports = {
    MAX_MESAS,
    MAX_CUENTAS,
    listarMesas,
    getById,
    renombrarMesa,
    abrirMesa,
    editar,
    cancelar,
    cerrar,
    crearCuenta,
    eliminarCuenta,
    cerrarCuenta,
    trasladarCuenta,
    asegurarMesas
};
