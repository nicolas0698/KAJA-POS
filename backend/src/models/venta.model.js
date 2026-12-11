const conexion = require('../config/conexion');
const Notificacion = require('../models/notificacion.model');
const Auditoria = require('../services/auditoria.service');
const toBool = require('../utils/toBool');
const { inicioDia, finDia } = require('../utils/fecha');

/* SIN DECIMALES: COP entero. roundMoney/roundCOP => Math.round. */
const roundMoney = (value) => Math.round(Number(value) + Number.EPSILON);
const roundCOP = roundMoney;

/* Redondeo a 2 decimales (venta_pagos.monto numeric(12,2)). */
const round2 = (value) => Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;

/* PAGO MIXTO: tolerancia para absorber residuos de decimales (ej. `.01`,`.99`,2 decimales
   al final) en vez de bloquear el cierre. `total` sigue COP entero; se ajusta
   el ULTIMO pago para que la suma == total exacto. */
const TOLERANCIA_PAGO_ABSORCION = 0.02;

/* Dado pagos [{metodo,monto}] y `total`, redondea `monto` a 2 decimales, valida
   que no haya montos <=0, y si `suma` difiere de `total` por un residual
   pequeno (<= TOLERANCIA_PAGO_ABSORCION) lo AJUSTA automaticamente en el ultimo
   pago. Devuelve pagos con suma == total. Lanza si la diferencia es mayor. */
const reconciliarPagosMixtos = (pagos, total) => {
    const lista = (Array.isArray(pagos) ? pagos : []).map((pago) => ({
        metodo: pago.metodo,
        monto: round2(pago.monto)
    }));
    if (!lista.length) return [];
    if (lista.some((pago) => pago.monto <= 0)) {
        throw new Error(`Los pagos de la venta no son válidos: hay montos <= 0 (total=${roundMoney(total)})`);
    }
    const objetivo = roundMoney(total);
    let suma = round2(lista.reduce((acc, pago) => acc + pago.monto, 0));
    const diferencia = round2(objetivo - suma);
    if (diferencia !== 0) {
        if (Math.abs(diferencia) > TOLERANCIA_PAGO_ABSORCION) {
            throw new Error(`Los pagos de la venta no son válidos: suma=${suma}, total=${objetivo}`);
        }
        /* AJUSTE AUTOMATICO del residual de decimales al ULTIMO pago. */
        const ultimo = lista[lista.length - 1];
        ultimo.monto = round2(ultimo.monto + diferencia);
        if (ultimo.monto <= 0) {
            throw new Error(`Los pagos de la venta no son válidos: ajuste deja monto<=0 (suma=${suma}, total=${objetivo})`);
        }
        suma = round2(lista.reduce((acc, pago) => acc + pago.monto, 0));
    }
    return lista;
};

const createInvoiceNumber = () => {
    /* Fecha HORA LOCAL del servidor (con TZ=America/Bogota fijada en el
       entorno). Antes usaba toISOString() (UTC): a partir de ~19:00 COT las
       facturas de "hoy" llevaban fecha de mañana. */
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    return `FAC-${stamp}-${Math.floor(Math.random() * 900 + 100)}`;
};

const normalizeItems = (items) => {
    if (!Array.isArray(items) || !items.length) throw new Error('La venta debe contener productos');
    return items.map((item) => {
        const id = Number(item.producto_id ?? item.id);
        const cantidad = Number(item.cantidad);
        if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cantidad) || cantidad <= 0) {
            throw new Error('Los productos y cantidades de la venta no son válidos');
        }
        /* PRECIO OPCIONAL: una factura de PREVENTA editable puede fijar el
           precio unitario por linea; si no viene, se usa el precio de catalogo.
           (El stock SIEMPRE se valida contra productos_producto, no contra esto.) */
        const precioRaw = item.precio_unitario ?? item.precioUnitario ?? item.precio;
        const precioUnitario = precioRaw == null || precioRaw === '' ? null : Number(precioRaw);
        if (precioUnitario != null && (!Number.isFinite(precioUnitario) || precioUnitario < 0)) {
            throw new Error('El precio unitario no es válido');
        }
        return { id, cantidad, precioUnitario };
    });
};

const METODOS_PAGO = ['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'TARJETA', 'BANCOLOMBIA'];
const normalizarMetodo = (m) => {
    const v = String(m || 'EFECTIVO').toUpperCase().trim();
    return METODOS_PAGO.includes(v) ? v : 'EFECTIVO';
};

const getById = async (id, empresaId) => {
    let sales = [];
    try {
        [sales] = await conexion.query(
            `SELECT v.id, v.empresa_id, v.usuario_id, v.numero_factura, v.caja, v.metodo_pago,
                    v.subtotal, v.iva, v.iva_tasa, v.total, v.estado, v.fecha_creacion, v.fecha_anulacion,
                    v.cufe, v.qr_data, v.dian_estado,
                    u.usuario AS usuario_nombre
             FROM ventas v
             LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE v.id = ? AND v.empresa_id = ?
             LIMIT 1`,
            [id, empresaId]
        );
    } catch (e) {
        /* BD ANTIGUA SIN metodo_pago: SE RESPONDE IGUAL PARA NO ROMPER LA IMPRESION DE FACTURAS */
        [sales] = await conexion.query(
            `SELECT v.id, v.empresa_id, v.usuario_id, v.numero_factura, v.caja, 'EFECTIVO' AS metodo_pago,
                    v.subtotal, v.iva, v.iva_tasa, v.total, v.estado, v.fecha_creacion, v.fecha_anulacion,
                    v.cufe, v.qr_data, v.dian_estado,
                    u.usuario AS usuario_nombre
             FROM ventas v
             LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE v.id = ? AND v.empresa_id = ?
             LIMIT 1`,
            [id, empresaId]
        );
    }
    if (!sales[0]) return null;
    const [details] = await conexion.query(
        `SELECT id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal
         FROM venta_detalles WHERE venta_id = ? ORDER BY id`,
        [id]
    );
    let pagos = [];
    try {
        [pagos] = await conexion.query(
            `SELECT id, metodo_pago, monto FROM venta_pagos WHERE venta_id = ? ORDER BY id`,
            [id]
        );
    } catch { /* BD anterior a pagos mixtos */ }
    return { ...sales[0], detalles: details, pagos };
};

/* Ajusta el stock sumando `delta` (negativo = venta, positivo = devolucion).
   Lee el stock actual bajo FOR UPDATE y asigna el valor nuevo calculado en
   JS: pg-mem evalua mal `stock = stock - ?` (lo niega) y asi el mismo codigo
   es correcto en pg-mem y en PostgreSQL real. */
const ajustarStock = async (connection, productoId, empresaId, delta) => {
    const pid = Math.trunc(Number(productoId));
    const eid = Math.trunc(Number(empresaId));
    const [rows] = await connection.query(
        'SELECT stock FROM productos_producto WHERE id = ? AND empresa_id = ? FOR UPDATE',
        [pid, eid]
    );
    const actual = Math.trunc(Number(rows?.[0]?.stock ?? 0));
    const nuevo = actual + Math.trunc(Number(delta));
    if (nuevo < 0) throw new Error('Stock insuficiente');
    await connection.query(
        'UPDATE productos_producto SET stock = ? WHERE id = ? AND empresa_id = ?',
        [nuevo, pid, eid]
    );
    /* Notificacion de stock bajo (solo en ventas que descuentan). */
    if (delta < 0 && nuevo <= 10) {
        const [prod] = await connection.query(
            'SELECT nombre FROM productos_producto WHERE id = ? AND empresa_id = ? LIMIT 1',
            [pid, eid]
        );
        const nombre = prod?.[0]?.nombre || `Producto #${pid}`;
        await Notificacion.crear(eid, {
            tipo: 'STOCK_BAJO',
            titulo: 'Stock bajo',
            mensaje: `${nombre} quedo con ${nuevo} unidades (umbral 10).`
        }).catch(() => {});
    }
    return nuevo;
};

/* IDEMPOTENCIA OFFLINE: el POS, al estar sin conexion, guarda la venta en su
   cola local con un client_uuid generado en el navegador (crypto.randomUUID)
   y la reenvia cuando vuelve la red. Si el servidor ya registro esa venta,
   se devuelve tal cual en vez de crear una factura duplicada. */
const findByClientUuid = async (empresaId, clientUuid, connection = null) => {
    const sql = `SELECT id FROM ventas WHERE empresa_id = ? AND client_uuid = ? LIMIT 1`;
    const params = [empresaId, clientUuid];
    const executor = connection || conexion;
    const [rows] = await executor.query(sql, params);
    if (!rows?.length) return null;
    return getById(rows[0].id, empresaId);
};

const crearInterno = async ({ empresaId, usuarioId, caja = 'Caja principal', items, metodo_pago = 'EFECTIVO', pagos, clientUuid = null, aplicar_iva, iva_tasa }) => {
    const normalizedItems = normalizeItems(items);
    const uuidLimpio = clientUuid ? String(clientUuid).trim().slice(0, 64) : null;
    const metodo = normalizarMetodo(metodo_pago);
    /* `let`: tras conocer `total`, se reconcilia con reconciliarPagosMixtos
       (ajuste automatico de residual de decimales al ultimo pago). */
    let pagosNormalizados = Array.isArray(pagos) && pagos.length
        ? pagos.map((pago) => ({
            metodo: normalizarMetodo(pago?.metodo_pago),
            monto: round2(Number(pago?.monto || 0))
          }))
        : [];
    const connection = await conexion.getConnection();

    try {
        await connection.beginTransaction();
        /* Reenvio de la cola offline: si este client_uuid ya se registro
           (p.ej. el POST original llego aunque el cliente no recibio la
           respuesta), no se crea otra factura. Se devuelve la existente. */
        if (uuidLimpio) {
            const [previas] = await connection.query(
                'SELECT id FROM ventas WHERE empresa_id = ? AND client_uuid = ? LIMIT 1',
                [empresaId, uuidLimpio]
            );
            if (previas.length) {
                await connection.rollback();
                const existente = await getById(previas[0].id, empresaId);
                return { ...existente, duplicada: true };
            }
        }
        /* Los ids se pasan con IN (?, ?, ...) en lugar de ANY($1): los
           adaptadores ligeros de desarrollo (pg-mem) serializan los
           parametros de array como texto y el cast a integer falla. Una
           venta nunca tiene miles de items, asi que el IN dinamico es
           seguro en pg-mem y en PostgreSQL real. */
        const ids = [...new Set(normalizedItems.map((item) => Math.trunc(Number(item.id))))].filter(Number.isFinite);
        if (!ids.length) throw new Error('Los productos de la venta no son válidos');
        const [products] = await connection.query(
            `SELECT id, empresa_id, codigo, nombre, precio, stock, activo, es_combo
             FROM productos_producto
             WHERE empresa_id = ? AND id IN (${ids.map(() => '?').join(', ')})
             FOR UPDATE`,
            [Math.trunc(Number(empresaId)), ...ids]
        );
        const byId = new Map(products.map((product) => [Number(product.id), product]));
        const details = normalizedItems.map((item) => {
            const product = byId.get(item.id);
            if (!product || Number(product.activo) !== 1) throw new Error('Uno de los productos no está activo');
            const price = item.precioUnitario != null ? roundMoney(item.precioUnitario) : roundMoney(Number(product.price ?? product.precio ?? 0));
            return {
                product,
                cantidad: item.cantidad,
                precioUnitario: price,
                subtotal: roundMoney(price * item.cantidad)
            };
        });

        /* COMBOS: armar demanda de inventario sobre COMPONENTES + PRODUCTO PRINCIPAL.
           Vender un combo N unidades descuenta N * componente.cantidad de cada
           componente Y N del propio `producto principal` (combo). */
        const comboIds = [...new Set(details.filter((d) => Number(d.product.es_combo) === 1).map((d) => d.product.id))];
        const comboMap = new Map();
        const componentById = new Map();
        if (comboIds.length) {
            const [comboRows] = await connection.query(
                `SELECT combo_id, producto_id, cantidad FROM combo_items WHERE combo_id IN (${comboIds.map(() => '?').join(', ')})`,
                comboIds
            );
            for (const row of comboRows) {
                const k = Number(row.combo_id);
                if (!comboMap.has(k)) comboMap.set(k, []);
                comboMap.get(k).push({ producto_id: Number(row.producto_id), cantidad: Math.trunc(Number(row.cantidad)) });
            }
            const componentIds = [...new Set(comboRows.map((row) => Number(row.producto_id)))].filter((n) => !byId.has(n));
            if (componentIds.length) {
                const [comps] = await connection.query(
                    `SELECT id, empresa_id, codigo, nombre, precio, stock, activo, es_combo
                     FROM productos_producto
                     WHERE empresa_id = ? AND id IN (${componentIds.map(() => '?').join(', ')})
                     FOR UPDATE`,
                    [Math.trunc(Number(empresaId)), ...componentIds]
                );
                for (const c of comps) componentById.set(Number(c.id), c);
            }
        }
        const productoPorId = (pid) => byId.get(pid) || componentById.get(pid);

        const movimientos = [];
        for (const detail of details) {
            if (Number(detail.product.es_combo) === 1) {
                const componentes = comboMap.get(detail.product.id) || [];
                if (!componentes.length) throw new Error(`El combo "${detail.product.nombre}" no tiene componentes`);
                for (const c of componentes) {
                    const prod = productoPorId(c.producto_id);
                    if (!prod || Number(prod.activo) !== 1) throw new Error(`Componente de combo no esta activo (#${c.producto_id})`);
                    if (Number(prod.es_combo) === 1) throw new Error('No se permiten combos anidados');
                    movimientos.push({ producto_id: c.producto_id, cantidad: detail.cantidad * c.cantidad, nombre: prod.nombre });
                }
                /* PRODUCTO PRINCIPAL (combo): también se descuenta N. */
                movimientos.push({ producto_id: detail.product.id, cantidad: detail.cantidad, nombre: detail.product.nombre });
            } else {
                movimientos.push({ producto_id: detail.product.id, cantidad: detail.cantidad, nombre: detail.product.nombre });
            }
        }
        const demanda = new Map();
        for (const m of movimientos) demanda.set(m.producto_id, (demanda.get(m.producto_id) || 0) + m.cantidad);
        for (const [pid, qty] of demanda) {
            const prod = productoPorId(pid);
            const disponible = Math.trunc(Number(prod?.stock ?? 0));
            if (disponible < qty) throw new Error(`Stock insuficiente para ${prod?.nombre || `#${pid}`}`);
        }

        const [empresaRows] = await connection.query('SELECT iva_tasa FROM empresas WHERE id = ? LIMIT 1', [empresaId]);
        /* IVA SELECCIONABLE / NO AUTOMATICO: por defecto NO se aplica IVA.
           Si `aplicar_iva` no viene (o es null/false/0/'false'), iva=0,
           total=subtotal, iva_tasa=0. Solo `aplicar_iva=true/1/'true'` aplica.
           La tasa por defecto es empresa.iva_tasa; `iva_tasa` opcional la
           sobreescribe. */
        const aplicarIva = aplicar_iva === undefined ? false : toBool(aplicar_iva);
        const tasaEmpresa = Math.max(0, Number(empresaRows[0]?.iva_tasa ?? 19));
        const tasaOverride = iva_tasa === undefined || iva_tasa === null || iva_tasa === '' ? null : Number(iva_tasa);
        const ivaTasa = aplicarIva
            ? Math.max(0, Number.isFinite(tasaOverride) ? tasaOverride : tasaEmpresa)
            : 0;
        const subtotal = roundMoney(details.reduce((sum, detail) => sum + detail.subtotal, 0));
        const iva = aplicarIva ? roundMoney(subtotal * (ivaTasa / 100)) : 0;
        const total = roundMoney(subtotal + iva);
        let metodoFinal = metodo;
        if (pagosNormalizados.length) {
            /* AJUSTE AUTOMATICO: residual de decimales (<= tolerancia) se absorbe
               en el ultimo pago; suma(venta_pagos) == ventas.total. */
            pagosNormalizados = reconciliarPagosMixtos(pagosNormalizados, total);
            metodoFinal = pagosNormalizados.length > 1 ? 'MIXTO' : pagosNormalizados[0].metodo;
        }
        const numeroFactura = createInvoiceNumber();
        const [saleResult] = await connection.query(
            `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, iva_tasa, total, estado, client_uuid)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'EMITIDA', ?)`,
            [empresaId, usuarioId || null, numeroFactura, caja, metodoFinal, subtotal, iva, ivaTasa, total, uuidLimpio]
        );

        for (const detail of details) {
            /* `precio_compra_unitario` (migración 0025) NO se inserta aquí:
               si no existe, la venta no debe tumbarse. `kpisQuery` hace
               COALESCE(d.precio_compra_unitario, p.precio_compra, 0). */
            await connection.query(
                `INSERT INTO venta_detalles
                 (venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [saleResult.insertId, detail.product.id, detail.product.codigo, detail.product.nombre, detail.cantidad, detail.precioUnitario, detail.subtotal]
            );
        }

        /* Stock + kardex: descontar/registrar COMPONENTES (combo) o producto. */
        for (const mov of movimientos) {
            await ajustarStock(connection, mov.producto_id, empresaId, -mov.cantidad);
            await connection.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, ?, 'VENTA', ?, ?)`,
                [empresaId, mov.producto_id, usuarioId || null, mov.cantidad, numeroFactura]
            );
        }

        for (const pago of (pagosNormalizados.length ? pagosNormalizados : [{ metodo: metodoFinal, monto: total }])) {
            await connection.query(
                `INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto) VALUES (?, ?, ?, ?)`,
                [saleResult.insertId, empresaId, pago.metodo, pago.monto]
            );
        }

        await connection.commit();
        const [saleRows] = await connection.query('SELECT id FROM ventas WHERE id = ?', [saleResult.insertId]);
        return { id: saleRows[0].id, numero_factura: numeroFactura, caja, metodo_pago: metodoFinal, subtotal, iva, iva_tasa: ivaTasa, total, estado: 'EMITIDA',
            pagos: pagosNormalizados.length ? pagosNormalizados : [{ metodo: metodoFinal, monto: total }],
            detalles: details.map((detail) => ({ producto_id: detail.product.id, codigo: detail.product.codigo, nombre_producto: detail.product.nombre, cantidad: detail.cantidad, precio_unitario: detail.precioUnitario, subtotal: detail.subtotal })) };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally { connection.release(); }
};

const listar = async (empresaId, query = {}) => {
    const filters = ['v.empresa_id = ?'];
    const params = [empresaId];
    /* Rango del dia con OFFSET EXPLICITO e intervalo semiabierto `<`:
       - Independiente de la zona horaria de la sesion de BD (en produccion
         queda en UTC y el dia se corria a las 19:00 hora local, dejando
         fuera todo lo vendido antes de esa hora).
       - `< inicioDia(dia+1)` incluye el ultimo milisegundo del dia. */
    if (query.desde) { filters.push('v.fecha_creacion >= ?'); params.push(inicioDia(query.desde)); }
    if (query.hasta) { filters.push('v.fecha_creacion < ?'); params.push(finDia(query.hasta)); }
    /* Jornada: timestamps exactos (no `desde/hasta` por día). */
    if (query.desde_ts) { filters.push('v.fecha_creacion >= ?'); params.push(String(query.desde_ts)); }
    if (query.hasta_ts) { filters.push('v.fecha_creacion <= ?'); params.push(String(query.hasta_ts)); }
    if (query.estado) { filters.push('v.estado = ?'); params.push(query.estado); }
    if (query.usuario_id) { filters.push('v.usuario_id = ?'); params.push(query.usuario_id); }
    if (query.metodo_pago) { filters.push('v.metodo_pago = ?'); params.push(String(query.metodo_pago).toUpperCase()); }
    /* Busqueda por N° de factura (ILIKE, parcial).
       `%` y `_` quedan como comodines naturales de LIKE  -  se comportan IGUAL
       en desarrollo (pg-mem) y en producción, y solo se descarta `\` porque
       PostgreSQL lo toma como carácter de escape y pg-mem lo trata literal
       (esa seria la ÚNICA divergencia entre ambos motores). */
    const q = String(query.q ?? query.busqueda ?? '').replace(/\\/g, '').trim();
    if (q) {
        filters.push('v.numero_factura ILIKE ?');
        params.push(`%${q}%`);
    }
    /* Orden WHITELIST: nunca se concatena texto del cliente en SQL. */
    const columnasOrden = { fecha: 'v.fecha_creacion', total: 'v.total', numero: 'v.numero_factura', factura: 'v.numero_factura' };
    const columna = columnasOrden[String(query.orden || 'fecha').toLowerCase()] || 'v.fecha_creacion';
    const dir = String(query.direccion || query.dir || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(Number(query.page) || 1, 1);
    /* Tope 500 (antes 100): evita que el registro de facturas se corte al 100
       cuando hay mas facturas; `page` sigue disponible. */
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 25, 1), 500);
    const where = filters.join(' AND ');
    /* LIMIT/OFFSET interpolados como enteros calculados (motores ligeros
       de desarrollo no parsean LIMIT ? con placeholders). */
    const paginacion = `LIMIT ${Math.trunc(pageSize)} OFFSET ${Math.trunc((page - 1) * pageSize)}`;
    const orden = `ORDER BY ${columna} ${dir}, v.id ${dir}`;
    const [countRows] = await conexion.query(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN estado = 'EMITIDA' THEN 1 ELSE 0 END), 0) AS emitidas,
                COALESCE(SUM(CASE WHEN estado = 'ANULADA' THEN 1 ELSE 0 END), 0) AS anuladas
         FROM ventas v WHERE ${where}`,
        params
    );
    let rows = [];
    try {
        [rows] = await conexion.query(
            `SELECT v.id, v.numero_factura, v.caja, v.metodo_pago, v.subtotal, v.iva, v.total, v.estado, v.fecha_creacion,
                    u.usuario AS usuario_nombre
             FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE ${where}
             ${orden} ${paginacion}`,
            params
        );
    } catch (e) {
        [rows] = await conexion.query(
            `SELECT v.id, v.numero_factura, v.caja, v.subtotal, v.iva, v.total, v.estado, v.fecha_creacion,
                    u.usuario AS usuario_nombre
             FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE ${where}
             ${orden} ${paginacion}`,
            params
        );
        rows = rows.map((r) => ({ ...r, metodo_pago: 'EFECTIVO' }));
    }
    return {
        rows,
        total: Number(countRows[0]?.total || 0),
        /* Conteos por estado del RANGO FILTRADO: alimentan los badges del
           reporte de facturas sin tener que cargar todas las filas. */
        emitidas: Number(countRows[0]?.emitidas || 0),
        anuladas: Number(countRows[0]?.anuladas || 0),
        page,
        pageSize
    };
};

const anular = async (id, empresaId, usuarioId) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [sales] = await connection.query('SELECT * FROM ventas WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresaId]);
        const sale = sales[0];
        if (!sale) throw new Error('Venta no encontrada');
        if (sale.estado === 'ANULADA') throw new Error('La venta ya está anulada');
        /* Restaurar stock leyendo movimientos VENTA (componentes de combo + producto principal incluidos). */
        const [movs] = await connection.query(
            "SELECT producto_id, cantidad FROM movimientos_inventario WHERE empresa_id = ? AND referencia = ? AND tipo = 'VENTA'",
            [empresaId, sale.numero_factura]
        );
        const [details] = await connection.query('SELECT * FROM venta_detalles WHERE venta_id = ?', [id]);
        for (const mov of movs) {
            if (!mov.producto_id) continue;
            await ajustarStock(connection, mov.producto_id, empresaId, Number(mov.cantidad));
            await connection.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, ?, 'ANULACION_VENTA', ?, ?)`,
                [empresaId, mov.producto_id, usuarioId || null, mov.cantidad, sale.numero_factura]
            );
        }
        await connection.query("UPDATE ventas SET estado = 'ANULADA', fecha_anulacion = now() WHERE id = ?", [id]);
        await connection.commit();
        return getById(id, empresaId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally { connection.release(); }
};

/* P1.1: "ELIMINAR" FACTURA = ANULACIÓN LÓGICA. Ya no borra físicamente
   venta_detalles ni ventas (perdía historial fiscal y de reportes para
   siempre): la factura queda en estado ANULADA, el stock vuelve al
   inventario con movimiento compensatorio 'ANULACION_VENTA' y la acción
   se registra en auditoría. Es distinta de "anular" en el permiso que
   exige (solo ADMINISTRADOR en la ruta) y en el mensaje, no en el dato. */
const eliminar = async (id, empresaId, usuarioId) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();

        const [sales] = await connection.query('SELECT * FROM ventas WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresaId]);
        const sale = sales[0];
        if (!sale) throw new Error('La venta no existe');
        if (sale.estado === 'ANULADA') throw new Error('La venta ya está anulada');

        const [details] = await connection.query('SELECT * FROM venta_detalles WHERE venta_id = ?', [id]);

        /* El stock todavía está descontado: se devuelve con su movimiento.
           Se leen movimientos VENTA (componentes de combo + producto principal incluidos). */
        const [movs] = await connection.query(
            "SELECT producto_id, cantidad FROM movimientos_inventario WHERE empresa_id = ? AND referencia = ? AND tipo = 'VENTA'",
            [empresaId, sale.numero_factura]
        );
        for (const mov of movs) {
            if (!mov.producto_id) continue;
            await ajustarStock(connection, mov.producto_id, empresaId, Number(mov.cantidad));
            await connection.query(
                `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
                 VALUES (?, ?, ?, 'ANULACION_VENTA', ?, ?)`,
                [empresaId, mov.producto_id, usuarioId || null, mov.cantidad, sale.numero_factura]
            );
        }

        await connection.query("UPDATE ventas SET estado = 'ANULADA', fecha_anulacion = now() WHERE id = ?", [id]);

        await connection.commit();
        await Auditoria.registrar({
            empresaId,
            usuarioId,
            accion: 'VENTA_ELIMINADA',
            detalle: `Factura ${sale.numero_factura} anulada (borrado logico) por eliminar`
        });
        return { id, numero_factura: sale.numero_factura, estado: 'ANULADA', detalles: details.length };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/* PURGAR FACTURA ANULADA (borrado FISICO, irreversible).
   A diferencia de `eliminar` (que solo ANULA), `purgar` exige que la factura
   ya este en estado ANULADA y borra la fila real. Se conserva un rastro en
   auditoria (`VENTA_PURGADA`) porque la factura desaparece de los reportes.
   No toca stock: al anular, el stock ya volvio al inventario.
   Orden de borrado: devoluciones (sus detalles son CASCADE) -> venta
   (venta_detalles/venta_pagos son CASCADE). */
const purgar = async (id, empresaId, usuarioId) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();
        const [sales] = await connection.query('SELECT * FROM ventas WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresaId]);
        const sale = sales[0];
        if (!sale) throw new Error('La venta no existe');
        if (sale.estado !== 'ANULADA') throw new Error('Solo se puede borrar definitivamente una factura ANULADA. Primero anúlala.');

        await connection.query('DELETE FROM devoluciones WHERE venta_id = ?', [id]);
        await connection.query('DELETE FROM ventas WHERE id = ? AND empresa_id = ?', [id, empresaId]);
        await connection.commit();

        await Auditoria.registrar({
            empresaId,
            usuarioId,
            accion: 'VENTA_PURGADA',
            detalle: `Factura ${sale.numero_factura} (total ${sale.total}, fecha ${sale.fecha_creacion}) borrada definitivamente`
        });
        return { id, numero_factura: sale.numero_factura, total: Number(sale.total || 0), eliminada: true };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally { connection.release(); }
};

/* Colision de numero de factura: el sufijo es aleatorio (100-999), asi que
   dos ventas en el mismo segundo pueden chocar contra
   uk_ventas_empresa_factura. Antes eso era un 500 y la venta se perdia:
   se reintenta con un numero nuevo y, si persiste, 409 controlado. */
const FACTURA_DUPLICADA_RE = /uk_ventas_empresa_factura|numero_factura/i;
/* Colision de client_uuid: dos reenvios simultaneos de la MISMA venta offline
   (p.ej. doble pestana o reintento mientras el primero aun corre). Gana el
   primero; el segundo recibe la venta ya registrada. */
const CLIENT_UUID_DUPLICADO_RE = /uk_ventas_empresa_client_uuid|client_uuid/i;

const crear = async (payload) => {
    let ultimoError = null;
    for (let intento = 0; intento < 3; intento += 1) {
        try {
            return await crearInterno(payload);
        } catch (error) {
            ultimoError = error;
            const esColision = (error?.code || error?.codigo) === '23505';
            if (!esColision) throw error;
            /* Mismo client_uuid concurrente: devolver la venta ganadora. */
            if (payload.clientUuid && CLIENT_UUID_DUPLICADO_RE.test(String(error?.message || ''))) {
                const existente = await findByClientUuid(payload.empresaId, payload.clientUuid);
                if (existente) return { ...existente, duplicada: true };
            }
            if (!FACTURA_DUPLICADA_RE.test(String(error?.message || ''))) throw error;
        }
    }
    const error = new Error('No se pudo generar un número de factura único, reintenta la venta');
    error.status = 409;
    error.codigo = 'FACTURA_DUPLICADA';
    error.causa = ultimoError?.message;
    throw error;
};

module.exports = { crear, listar, getById, anular, eliminar, purgar, findByClientUuid };
