const conexion = require('../config/conexion');
const auditoriaService = require('../services/auditoria.service');
const { hoyISO: hoyISOLocal, esFechaISO, inicioDia, finDia } = require('../utils/fecha');

const hoyISO = () => hoyISOLocal(new Date());

/* Timestamp -> texto ISO UTC: parametro estable para timestamptz (inmune a
   la zona de la sesion de BD; ver utils/fecha.js). null pasa tal cual. */
const ts = (valor) => (valor instanceof Date ? valor.toISOString() : valor);

/* Error de negocio con status HTTP: el controller hace `error.status || 500`
   (antes TODO caia en un 500 generico y el cajero no sabia que paso). */
const errorNegocio = (mensaje, status = 409) => {
    const error = new Error(mensaje);
    error.status = status;
    return error;
};

/* ---------------------------------------------------------------------------
   PERIODO ABIERTO  -  desde el ULTIMO cierre hasta AHORA.
   ---------------------------------------------------------------------------
   Un cierre cubre TODO lo vendido desde el cierre anterior (no un dia
   calendario): si se cierra a las 02:00, las ventas de la noche anterior
   entran en ese cierre; si se cierra a las 20:00 y sigue vendiendo, esas
   ventas quedan para el SIGUIENTE cierre (no se pierden ni se duplican).
   - Sin ningun cierre previo: desde la PRIMERA venta de la empresa.
   - Sin ventas: `desde = null` (no hay nada que cerrar).
   Rango semiabierto [desde, hasta) como utils/fecha.js. */
const periodoAbierto = async (empresaId, conn = conexion) => {
    /* Limite superior: el instante en que se pregunta (lo fija el servidor;
       el cliente no puede decir "cierre hasta las..."). */
    const hasta = new Date();
    const [ultimos] = await conn.query(
        `SELECT COALESCE(periodo_hasta, fecha_creacion) AS desde
           FROM cierres_caja
          WHERE empresa_id = ? AND tipo = 'CIERRE'
          ORDER BY fecha_creacion DESC
          LIMIT 1`,
        [empresaId]
    );
    if (ultimos[0]?.desde) return { desde: ultimos[0].desde, hasta };
    const [primeras] = await conn.query(
        'SELECT MIN(fecha_creacion) AS desde FROM ventas WHERE empresa_id = ?',
        [empresaId]
    );
    return { desde: primeras[0]?.desde || null, hasta };
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const bucketsVacios = () => ({ EFECTIVO: 0, NEQUI: 0, DAVIPLATA: 0, TARJETA: 0, MIXTO: 0, OTROS: 0 });

const clasificarMetodo = (metodo) => {
    const m = String(metodo || '').toUpperCase();
    if (m === 'EFECTIVO') return 'EFECTIVO';
    if (m === 'NEQUI') return 'NEQUI';
    if (m === 'DAVIPLATA') return 'DAVIPLATA';
    if (m === 'TARJETA') return 'TARJETA';
    if (m === 'MIXTO') return 'MIXTO';
    return 'OTROS';
};

/* Desglose por método usando venta_pagos (pagos reales; MIXTO queda repartido
   a su método real). Si no hay fila en venta_pagos, usa ventas.metodo_pago.
   `rango` = [empresaId, desde, hasta]. */
const desglosePagos = async (rango, conn = conexion) => {
    const filtro = `v.empresa_id = ? AND v.estado = 'EMITIDA' AND v.fecha_creacion >= ? AND v.fecha_creacion < ?`;
    try {
        const [rows] = await conn.query(
            `SELECT metodo, SUM(monto) AS total FROM (
               SELECT COALESCE(p.metodo_pago, v.metodo_pago) AS metodo,
                      CASE WHEN p.id IS NULL THEN v.total ELSE p.monto END AS monto
               FROM ventas v
               LEFT JOIN venta_pagos p ON p.venta_id = v.id
               WHERE ${filtro}
             ) t GROUP BY metodo`,
            rango
        );
        return rows;
    } catch {
        const [rows] = await conn.query(
            `SELECT v.metodo_pago AS metodo, SUM(v.total) AS total FROM ventas v WHERE ${filtro} GROUP BY v.metodo_pago`,
            rango
        );
        return rows;
    }
};

/* ---------------------------------------------------------------------------
   ARQUEO sobre un RANGO EXPLICITO [desde, hasta).
   Es el corazon del cierre: totales EMITIDA, anuladas informativas,
   desglose por método (venta_pagos), devoluciones y efectivo esperado.
   `desde`/`hasta` = timestamps (ISO con offset o Date); `desde = null`
   (periodo sin ventas) devuelve ceros.
   `conn` permite correr dentro de la transaccion del cierre. */
const calcularArqueo = async ({
    empresaId,
    desde,
    hasta,
    baseInicial = 0,
    ingresosEfectivo = 0,
    egresosEfectivo = 0,
    conn = conexion
}) => {
    const rango = [empresaId, ts(desde), ts(hasta)];

    /* Ventas EMITIDA del rango. */
    const [totales] = await conn.query(
        `SELECT COUNT(*) AS ventas, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(iva), 0) AS iva
         FROM ventas WHERE empresa_id = ? AND estado = 'EMITIDA' AND fecha_creacion >= ? AND fecha_creacion < ?`,
        rango
    );
    const totalGeneral = r2(totales[0]?.total || 0);
    const ventas = Number(totales[0]?.ventas || 0);

    /* Anuladas del rango (informativo, NO suman). */
    const [anuladas] = await conn.query(
        `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
         FROM ventas WHERE empresa_id = ? AND estado = 'ANULADA' AND fecha_creacion >= ? AND fecha_creacion < ?`,
        rango
    );

    /* Desglose por método. */
    const desgloseRows = await desglosePagos(rango, conn);
    const pagos = bucketsVacios();
    for (const row of desgloseRows) {
        const bucket = clasificarMetodo(row.metodo);
        pagos[bucket] += Number(row.total || 0);
    }
    // Redondear buckets.
    for (const k of Object.keys(pagos)) pagos[k] = r2(pagos[k]);

    /* Devoluciones aprobadas del rango. */
    let devoluciones = 0;
    try {
        const [dev] = await conn.query(
            `SELECT COALESCE(SUM(total), 0) AS total FROM devoluciones
             WHERE empresa_id = ? AND estado <> 'ANULADA' AND fecha_creacion >= ? AND fecha_creacion < ?`,
            rango
        );
        devoluciones = r2(dev[0]?.total || 0);
    } catch { devoluciones = 0; }

    const totalEfectivo = pagos.EFECTIVO;
    const totalNequi = pagos.NEQUI + pagos.DAVIPLATA;
    const totalTarjeta = pagos.TARJETA;
    const totalOtros = pagos.MIXTO + pagos.OTROS;
    const base = r2(baseInicial);
    const ingresos = r2(ingresosEfectivo);
    const egresos = r2(egresosEfectivo);
    const esperadoEfectivo = r2(base + totalEfectivo + ingresos - egresos - devoluciones);

    return {
        desde: ts(desde),
        hasta: ts(hasta),
        ventas,
        total_general: totalGeneral,
        iva: r2(totales[0]?.iva || 0),
        total_efectivo: totalEfectivo,
        total_nequi: totalNequi,
        total_tarjeta: totalTarjeta,
        total_otros: totalOtros,
        pagos,
        devoluciones,
        anuladas_count: Number(anuladas[0]?.count || 0),
        anuladas_total: r2(anuladas[0]?.total || 0),
        base_inicial: base,
        ingresos_efectivo: ingresos,
        egresos_efectivo: egresos,
        esperado_efectivo: esperadoEfectivo
    };
};

/* Preview del arqueo.
   - SIN `fecha`: periodo ABIERTO (desde el ultimo cierre)  -  es lo que
     mostraran el cierre, el arqueo del POS y la confirmacion previa.
   - CON `fecha` (YYYY-MM-DD): ese dia calendario (opcion "otro dia"). */
const obtenerArqueo = async (empresaId, fecha, opts = {}) => {
    if (fecha === undefined || fecha === null || fecha === '') {
        const rango = await periodoAbierto(empresaId);
        const arqueo = await calcularArqueo({ empresaId, ...rango, ...opts });
        return { fecha: hoyISO(), ...arqueo };
    }
    const dia = esFechaISO(fecha) ? String(fecha) : hoyISO();
    /* Dia local con offset explicito + corte semiabierto `<` (ver utils/fecha.js). */
    const arqueo = await calcularArqueo({ empresaId, desde: inicioDia(dia), hasta: finDia(dia), ...opts });
    return { fecha: dia, ...arqueo };
};

/* ---------------------------------------------------------------------------
   CREAR CIERRE  -  transaccional y por periodo. */
const crear = async ({ empresaId, usuarioId, notas }) => {
    const conn = await conexion.getConnection();
    try {
        await conn.beginTransaction();
        /* Serializa los cierres de la empresa: el segundo cierre concurrente
           espera aqui y luego ve el periodo ya cerrado. El indice unico
           `uq_cierres_caja_periodo` es la red de seguridad (409 si pierde). */
        await conn.query('SELECT id FROM empresas WHERE id = ? FOR UPDATE', [empresaId]);

        const { desde, hasta } = await periodoAbierto(empresaId, conn);
        if (!desde) throw errorNegocio('No hay ventas para cerrar desde el ultimo cierre', 409);

        /* Reutiliza el arqueo completo (TODAS las ventas del periodo, sin
           LIMIT; por método vía venta_pagos; anuladas informativas;
           devoluciones). Sin base inicial ni conteo en el "cierre" simple. */
        const previo = await calcularArqueo({ empresaId, desde, hasta, baseInicial: 0, ingresosEfectivo: 0, egresosEfectivo: 0, conn });
        /* Periodo sin NADA que cerrar (ej.: dos cierres seguidos sin ventas
           en medio): no se registra un cierre vacio. */
        if (!previo.ventas && !previo.anuladas_count) {
            throw errorNegocio('No hay ventas desde el ultimo cierre', 409);
        }
        const fecha = hoyISO();
        const [result] = await conn.query(
            `INSERT INTO cierres_caja (
               empresa_id, usuario_id, fecha, periodo_desde, periodo_hasta,
               total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas,
               estado, notas, tipo, base_inicial, esperado_efectivo, diferencia, devoluciones,
               anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [empresaId, usuarioId || null, fecha, ts(desde), ts(hasta),
                previo.total_efectivo, previo.total_nequi, previo.total_tarjeta, previo.total_otros, previo.total_general, previo.ventas,
                'CERRADA', notas ? String(notas).slice(0, 200) : null, 'CIERRE',
                0, previo.esperado_efectivo, null, previo.devoluciones,
                previo.anuladas_total, previo.anuladas_count, 0, 0]
        );
        const id = result.insertId;
        /* Snapshot discriminado de CADA venta del periodo (EMITIDA + ANULADA). */
        await registrarVentasCierre(id, empresaId, { desde, hasta }, conn);

        await conn.commit();
        return {
            id, fecha,
            periodo_desde: ts(desde), periodo_hasta: ts(hasta),
            totalEfectivo: previo.total_efectivo, totalNequi: previo.total_nequi, totalTarjeta: previo.total_tarjeta,
            totalOtros: previo.total_otros, totalGeneral: previo.total_general, ventas: previo.ventas,
            anuladas_total: previo.anuladas_total, anuladas_count: previo.anuladas_count, devoluciones: previo.devoluciones
        };
    } catch (error) {
        try { await conn.rollback(); } catch { /* ya cerrada */ }
        /* Indice unico: dos cierres del mismo periodo a la vez -> 409. */
        if (/uq_cierres_caja_periodo|duplicate key|unique constraint/i.test(String(error?.message || ''))) {
            throw errorNegocio('Ya hay un cierre registrado para este periodo. Recarga el historial.', 409);
        }
        throw error;
    } finally {
        conn.release();
    }
};

/* Historial. `tipo` opcional ('CIERRE' | 'ARQUEO') para pedir, por ejemplo,
   solo el ULTIMO cierre (badge "Ultimo cierre" del POS). */
const listar = async (empresaId, limit = 30, tipo = null) => {
    const tipoFiltro = tipo === 'CIERRE' || tipo === 'ARQUEO' ? tipo : null;
    const where = tipoFiltro
        ? 'WHERE empresa_id = ? AND tipo = ?'
        : 'WHERE empresa_id = ?';
    const params = tipoFiltro ? [empresaId, tipoFiltro, Math.trunc(limit)] : [empresaId, Math.trunc(limit)];
    let rows;
    try {
        [rows] = await conexion.query(
            `SELECT id, fecha, periodo_desde, periodo_hasta,
                    total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas, estado,
                    fecha_creacion, tipo, base_inicial, efectivo_contado, esperado_efectivo, diferencia, devoluciones,
                    anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo, detalle_denominaciones,
                    usuario_id, usuario_nombre
             FROM cierres_caja ${where} ORDER BY fecha_creacion DESC LIMIT ?`,
            params
        );
    } catch {
        /* Esquema antiguo sin columnas de arqueo: responder igual. */
        [rows] = await conexion.query(
            `SELECT id, fecha, total_efectivo, total_nequi, total_tarjeta, total_general, ventas, estado, fecha_creacion
             FROM cierres_caja ${where} ORDER BY fecha_creacion DESC LIMIT ?`,
            params
        );
    }
    return rows;
};

/* Guardar arqueo. RECALCULA en el servidor; solo se confía en los datos de
   conteo del usuario (base, contado, ingresos/egresos, denominaciones, notas).
   SIN `fecha`: periodo abierto (mismo rango que el cierre). CON `fecha`: dia. */
const guardarArqueo = async ({ empresaId, usuarioId, usuarioNombre, fecha, baseInicial = 0, efectivoContado = null, ingresosEfectivo = 0, egresosEfectivo = 0, denominaciones = null, notas = null }) => {
    const esDia = esFechaISO(fecha);
    const dia = esDia ? String(fecha) : hoyISO();
    const rango = esDia
        ? { desde: inicioDia(dia), hasta: finDia(dia) }
        : await periodoAbierto(empresaId);
    const base = r2(baseInicial);
    const ingresos = r2(ingresosEfectivo);
    const egresos = r2(egresosEfectivo);

    const previo = await calcularArqueo({ empresaId, ...rango, baseInicial: base, ingresosEfectivo: ingresos, egresosEfectivo: egresos });

    const contadoRaw = efectivoContado === null || efectivoContado === undefined || efectivoContado === ''
        ? null
        : r2(efectivoContado);
    const diferencia = contadoRaw === null ? null : r2(contadoRaw - previo.esperado_efectivo);

    let detalleDenom = null;
    if (Array.isArray(denominaciones) && denominaciones.length) {
        detalleDenom = JSON.stringify(denominaciones
            .map((d) => ({ valor: r2(d.valor), cantidad: Math.trunc(Number(d.cantidad) || 0) }))
            .filter((d) => d.valor > 0 && d.cantidad > 0));
    }

    const [result] = await conexion.query(
        `INSERT INTO cierres_caja (
           empresa_id, usuario_id, fecha, periodo_desde, periodo_hasta,
           total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas,
           estado, notas, tipo, base_inicial, efectivo_contado, esperado_efectivo, diferencia, devoluciones,
           anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo, detalle_denominaciones, usuario_nombre
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [empresaId, usuarioId || null, dia, ts(rango.desde), ts(rango.hasta),
            previo.total_efectivo, previo.total_nequi, previo.total_tarjeta, previo.total_otros, previo.total_general, previo.ventas,
            'ARQUEO', notas ? String(notas).slice(0, 200) : null, 'ARQUEO',
            base, contadoRaw, previo.esperado_efectivo, diferencia, previo.devoluciones,
            previo.anuladas_total, previo.anuladas_count, ingresos, egresos, detalleDenom,
            usuarioNombre ? String(usuarioNombre).slice(0, 120) : null]
    );

    /* Snapshot discriminado de CADA venta del periodo/día (EMITIDA + ANULADA). */
    await registrarVentasCierre(result.insertId, empresaId, rango);
    return {
        id: result.insertId, fecha: dia,
        periodo_desde: ts(rango.desde), periodo_hasta: ts(rango.hasta),
        ...previo,
        efectivo_contado: contadoRaw, diferencia, detalle_denominaciones: detalleDenom, notas: notas || null
    };
};

/* Snapshot discriminado: inserta CADA venta del rango (sin LIMIT; EMITIDA +
   ANULADA; sin estado se suma solo EMITIDA en totales pero se conserva aquí),
   con método, montos y `venta_pagos` (JSON texto). Append-only.
   Sin N+1: usuarios via JOIN y pagos en UNA sola consulta por rango. */
const registrarVentasCierre = async (cierreId, empresaId, { desde, hasta }, conn = conexion) => {
    const rango = [empresaId, ts(desde), ts(hasta)];
    const [ventas] = await conn.query(
        `SELECT v.id AS venta_id, v.numero_factura, v.fecha_creacion, v.usuario_id, v.caja,
                v.metodo_pago, v.subtotal, v.iva, v.total, v.estado,
                u.nombre AS u_nombre, u.usuario AS u_usuario
         FROM ventas v
         LEFT JOIN usuarios u ON u.id = v.usuario_id
         WHERE v.empresa_id = ? AND v.fecha_creacion >= ? AND v.fecha_creacion < ?
         ORDER BY v.fecha_creacion ASC, v.id ASC`,
        rango
    );
    if (!ventas.length) return 0;

    /* Pagos del rango en una consulta (antes: 1 SELECT por venta). */
    const pagosPorVenta = new Map();
    try {
        const [pagos] = await conn.query(
            `SELECT p.venta_id, p.metodo_pago, p.monto
               FROM venta_pagos p
               INNER JOIN ventas v ON v.id = p.venta_id
              WHERE v.empresa_id = ? AND v.fecha_creacion >= ? AND v.fecha_creacion < ?
              ORDER BY p.id ASC`,
            rango
        );
        for (const p of pagos) {
            const lista = pagosPorVenta.get(p.venta_id) || [];
            lista.push({ metodo_pago: p.metodo_pago, monto: Number(p.monto) || 0 });
            pagosPorVenta.set(p.venta_id, lista);
        }
    } catch { /* esquema sin venta_pagos: pagos_detalle queda null */ }

    /* Items (productos/cantidades) de las ventas del rango en UNA consulta.
       Se guardan como snapshot JSON para ver el detalle de cada venta aunque
       luego cambie el catalogo o se borre `venta_detalles`. */
    const itemsPorVenta = new Map();
    try {
        const [items] = await conn.query(
            `SELECT d.venta_id, d.codigo, d.nombre_producto, d.cantidad, d.precio_unitario, d.subtotal
               FROM venta_detalles d
               INNER JOIN ventas v ON v.id = d.venta_id
              WHERE v.empresa_id = ? AND v.fecha_creacion >= ? AND v.fecha_creacion < ?
              ORDER BY d.id ASC`,
            rango
        );
        for (const it of items) {
            const lista = itemsPorVenta.get(it.venta_id) || [];
            lista.push({
                codigo: it.codigo,
                nombre_producto: it.nombre_producto,
                cantidad: Number(it.cantidad) || 0,
                precio_unitario: r2(it.precio_unitario),
                subtotal: r2(it.subtotal)
            });
            itemsPorVenta.set(it.venta_id, lista);
        }
    } catch { /* esquema sin venta_detalles: detalle_items queda null */ }

    /* Resiliencia de despliegue: si la migracion 0031 aun no se aplico
       (MIGRATE_ON_BOOT=false en produccion), se inserta sin `detalle_items`
       y el cierre sigue funcionando (el detalle cae a venta_detalles). */
    let tieneDetalleItems = true;
    try { await conn.query('SELECT detalle_items FROM cierre_ventas LIMIT 1'); }
    catch { tieneDetalleItems = false; }

    for (const v of ventas) {
        const pagos = pagosPorVenta.get(v.venta_id) || [];
        const pagosDetalle = pagos.length ? JSON.stringify(pagos) : null;
        const items = itemsPorVenta.get(v.venta_id) || [];
        const detalleItems = items.length ? JSON.stringify(items) : null;
        const usuarioNombre = v.u_nombre || v.u_usuario || null;
        if (tieneDetalleItems) {
            await conn.query(
                `INSERT INTO cierre_ventas (
                   cierre_id, empresa_id, venta_id, numero_factura, fecha_creacion, usuario_id, usuario_nombre,
                   caja, metodo_pago, subtotal, iva, total, estado, pagos_detalle, detalle_items
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [cierreId, empresaId, v.venta_id ?? null, v.numero_factura, v.fecha_creacion ?? null, v.usuario_id ?? null,
                    usuarioNombre, v.caja ?? null, v.metodo_pago ?? null, r2(v.subtotal), r2(v.iva), r2(v.total),
                    v.estado || 'EMITIDA', pagosDetalle, detalleItems]
            );
        } else {
            await conn.query(
                `INSERT INTO cierre_ventas (
                   cierre_id, empresa_id, venta_id, numero_factura, fecha_creacion, usuario_id, usuario_nombre,
                   caja, metodo_pago, subtotal, iva, total, estado, pagos_detalle
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [cierreId, empresaId, v.venta_id ?? null, v.numero_factura, v.fecha_creacion ?? null, v.usuario_id ?? null,
                    usuarioNombre, v.caja ?? null, v.metodo_pago ?? null, r2(v.subtotal), r2(v.iva), r2(v.total),
                    v.estado || 'EMITIDA', pagosDetalle]
            );
        }
    }
    return ventas.length;
};

/* Ventas discriminadas de un cierre. */
const detalleVentas = async (cierreId, empresaId) => {
    const [rows] = await conexion.query(
        `SELECT id, cierre_id, empresa_id, venta_id, numero_factura, fecha_creacion, usuario_id, usuario_nombre,
                caja, metodo_pago, subtotal, iva, total, estado, pagos_detalle, creado_en
         FROM cierre_ventas
         WHERE cierre_id = ? AND empresa_id = ?
         ORDER BY fecha_creacion ASC, id ASC`,
        [Math.trunc(Number(cierreId)) || 0, empresaId]
    );
    return rows;
};

/* Items de UNA venta del cierre: usa el snapshot `detalle_items` y, si no
   existe (cierres previos a la migracion 0031), cae a `venta_detalles`. */
const detalleItemsVenta = async (cierreId, empresaId, cierreVentaId) => {
    const id = Math.trunc(Number(cierreVentaId)) || 0;
    const cierre = Math.trunc(Number(cierreId)) || 0;
    if (!id || !cierre) return null;

    let fila = null;
    try {
        const [rows] = await conexion.query(
            `SELECT id, venta_id, numero_factura, detalle_items FROM cierre_ventas
              WHERE id = ? AND cierre_id = ? AND empresa_id = ? LIMIT 1`,
            [id, cierre, empresaId]
        );
        fila = rows[0] || null;
    } catch {
        /* Columna `detalle_items` aun no existe (migracion pendiente). */
        const [rows] = await conexion.query(
            `SELECT id, venta_id, numero_factura FROM cierre_ventas
              WHERE id = ? AND cierre_id = ? AND empresa_id = ? LIMIT 1`,
            [id, cierre, empresaId]
        );
        fila = rows[0] || null;
    }
    if (!fila) return null;

    let items = [];
    if (fila.detalle_items) {
        try { items = JSON.parse(fila.detalle_items); } catch { items = []; }
    }
    if (!Array.isArray(items) || !items.length) {
        if (fila.venta_id != null) {
            try {
                const [det] = await conexion.query(
                    `SELECT codigo, nombre_producto, cantidad, precio_unitario, subtotal
                       FROM venta_detalles WHERE venta_id = ? ORDER BY id`,
                    [fila.venta_id]
                );
                items = det;
            } catch { items = []; }
        }
    }

    return {
        cierre_id: cierre,
        cierre_venta_id: Number(fila.id),
        venta_id: fila.venta_id ?? null,
        numero_factura: fila.numero_factura,
        items: (Array.isArray(items) ? items : []).map((it) => ({
            codigo: it.codigo ?? null,
            nombre_producto: it.nombre_producto ?? '',
            cantidad: Number(it.cantidad) || 0,
            precio_unitario: Number(it.precio_unitario) || 0,
            subtotal: Number(it.subtotal) || 0
        }))
    };
};

/* Un cierre por id (y empresa). */
const obtener = async (cierreId, empresaId) => {
    const [rows] = await conexion.query(
        'SELECT * FROM cierres_caja WHERE id = ? AND empresa_id = ? LIMIT 1',
        [Math.trunc(Number(cierreId)) || 0, empresaId]
    );
    return rows[0] || null;
};

/* ELIMINAR un cierre (admin). Hard delete; `cierre_ventas` CASCADE; `ventas`
   intactas. Auditoría `CIERRE_ELIMINADO` con snapshot `antes` + `cierre_ventas`. */
const eliminar = async ({ cierreId, empresaId, usuarioId = null, usuarioNombre = null, usuarioRol = null, motivo = null }) => {
    const id = Math.trunc(Number(cierreId)) || 0;
    // 1) snapshot antes de borrar
    const [existRows] = await conexion.query(
        'SELECT * FROM cierres_caja WHERE id = ? AND empresa_id = ? LIMIT 1',
        [id, empresaId]
    );
    const cierre = existRows[0] || null;
    if (!cierre) return { eliminado: false, id, empresaId };

    let cierreVentas = 0;
    try {
        const [cv] = await conexion.query('SELECT COUNT(*) AS total FROM cierre_ventas WHERE cierre_id = ?', [id]);
        cierreVentas = Number(cv[0]?.total ?? cv[0]?.n ?? 0) || 0;
    } catch { cierreVentas = 0; }

    const antes = { ...cierre, cierre_ventas_count: cierreVentas };

    // 2) hard delete (cierre_ventas ON DELETE CASCADE). NO toca `ventas`.
    const [result] = await conexion.query(
        'DELETE FROM cierres_caja WHERE id = ? AND empresa_id = ?',
        [id, empresaId]
    );
    const eliminado = Number(result?.affectedRows ?? result?.rowCount ?? 0) > 0;

    // 3) auditoría de eliminación
    if (eliminado) {
        await auditoriaService.registrar({
            empresaId,
            usuarioId,
            accion: 'CIERRE_ELIMINADO',
            entidad: 'cierre_caja',
            entidad_id: id,
            forzar: true,
            detalle: {
                cierre_id: id,
                empresa_id: empresaId,
                tipo: antes.tipo ?? null,
                estado: antes.estado ?? null,
                fecha: antes.fecha ?? null,
                fecha_creacion: antes.fecha_creacion ?? null,
                periodo_desde: antes.periodo_desde ?? null,
                periodo_hasta: antes.periodo_hasta ?? null,
                total_efectivo: Number(antes.total_efectivo) || 0,
                total_nequi: Number(antes.total_nequi) || 0,
                total_tarjeta: Number(antes.total_tarjeta) || 0,
                total_otros: Number(antes.total_otros) || 0,
                total_general: Number(antes.total_general) || 0,
                ventas: Number(antes.ventas) || 0,
                anuladas_total: Number(antes.anuladas_total) || 0,
                anuladas_count: Number(antes.anuladas_count) || 0,
                devoluciones: Number(antes.devoluciones) || 0,
                diferencia: antes.diferencia ?? null,
                notas: antes.notas ?? null,
                usuario_nombre_cierre: antes.usuario_nombre ?? null,
                cierre_ventas_count: cierreVentas,
                eliminado_por_usuario_id: usuarioId,
                eliminado_por_usuario: usuarioNombre,
                eliminado_por_rol: usuarioRol,
                motivo: motivo ? String(motivo).slice(0, 500) : null,
                antes
            }
        });
    }

    return { eliminado, id, empresaId, antes };
};

module.exports = { crear, listar, hoyISO, periodoAbierto, calcularArqueo, obtenerArqueo, guardarArqueo, registrarVentasCierre, detalleVentas, detalleItemsVenta, obtener, eliminar };
