const conexion = require('../config/conexion');
const Cierre = require('../models/cierre.model');
const paginacion = require('../utils/paginacion');
const { inicioDia, finDia, zonaSQL, hoyISO, sumarDiasISO, esFechaISO, diaISO } = require('../utils/fecha');

const dateFilter = (query, alias = 'v') => {
    const filters = [`${alias}.empresa_id = ?`];
    const params = [query.empresaId];
    /* Periodo EXACTO [desde_ts, hasta_ts] (p. ej. desde el ultimo cierre):
       timestamps con offset, no dias. Evita re-incluir ventas que ya quedaron
       cerradas el mismo dia del cierre. */
    if (query.desde_ts) {
        filters.push(`${alias}.fecha_creacion >= ?`);
        params.push(query.desde_ts);
        if (query.hasta_ts) {
            filters.push(`${alias}.fecha_creacion <= ?`);
            params.push(query.hasta_ts);
        }
    } else {
        /* Dia local con offset explicito (ver utils/fecha.js): la sesion de BD
           puede estar en UTC y el corte de "hoy" se corría a las 19:00 (COT). */
        if (query.desde) { filters.push(`${alias}.fecha_creacion >= ?`); params.push(inicioDia(query.desde)); }
        if (query.hasta) { filters.push(`${alias}.fecha_creacion < ?`); params.push(finDia(query.hasta)); }
    }
    return { where: filters.join(' AND '), params };
};

const kpisQuery = async (where, params) => {
    const [kpis] = await conexion.query(
        `SELECT COUNT(CASE WHEN v.estado = 'EMITIDA' THEN 1 ELSE NULL END) AS facturas,
                COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN v.total ELSE 0 END), 0) AS ventas,
                COALESCE(AVG(CASE WHEN v.estado = 'EMITIDA' THEN v.total ELSE NULL END), 0) AS ticket_promedio
         FROM ventas v WHERE ${where}`,
        params
    );
    /* Utilidad REAL: precio de compra SNAPSHOT al vender (d.precio_compra_unitario);
       fallback al precio_compra actual del producto para ventas antiguas.
       RESILIENTE: si la columna `precio_compra_unitario` aún no existe
       (migración 0025 no aplicada), se usa `p.precio_compra`. */
    let utilidadVentas;
    try {
        [utilidadVentas] = await conexion.query(
            `SELECT COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(d.precio_compra_unitario, p.precio_compra, 0)) ELSE 0 END), 0) AS utilidad_total,
                    COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN d.cantidad * COALESCE(d.precio_compra_unitario, p.precio_compra, 0) ELSE 0 END), 0) AS costo_total
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             LEFT JOIN productos_producto p ON p.id = d.producto_id
             WHERE ${where}`,
            params
        );
    } catch {
        [utilidadVentas] = await conexion.query(
            `SELECT COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(p.precio_compra, 0)) ELSE 0 END), 0) AS utilidad_total,
                    COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN d.cantidad * COALESCE(p.precio_compra, 0) ELSE 0 END), 0) AS costo_total
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             LEFT JOIN productos_producto p ON p.id = d.producto_id
             WHERE ${where}`,
            params
        );
    }
    return {
        ...kpis[0],
        utilidad: utilidadVentas[0]?.utilidad_total || 0,
        costo_total: utilidadVentas[0]?.costo_total || 0
    };
};

const dashboard = async (empresaId, query = {}) => {
    /* Sin rango manual: usar el periodo abierto desde el ULTIMO CIERRE. Se
       trabaja con timestamps exactos (desde_ts/hasta_ts) para no re-incluir
       ventas anteriores al cierre que ocurrio el mismo dia. */
    const q = { ...query, empresaId };
    let periodo = null;
    const tieneRango = Boolean(query.desde && query.hasta);
    if (!tieneRango) {
        const { desde, hasta } = await Cierre.periodoAbierto(empresaId);
        const inicio = desde ? new Date(desde) : new Date(hasta);
        const fin = new Date(hasta);
        q.desde_ts = inicio.toISOString();
        q.hasta_ts = fin.toISOString();
        /* Dias (zona del negocio) solo para etiquetas y para rellenar el
           grafico diario; el filtro real usa los timestamps. */
        q.desde = hoyISO(inicio);
        q.hasta = hoyISO(fin);
        periodo = {
            desde: q.desde_ts,
            hasta: q.hasta_ts,
            desde_dia: q.desde,
            hasta_dia: q.hasta
        };
    }
    const { where, params } = dateFilter(q);

    const kpisFinal = await kpisQuery(where, params);

    /* `::date` usa la zona de la SESION de BD (en produccion, UTC) y agrupaba
       mal el dia: se convierte explicitamente a la zona horaria del negocio.
       RESILIENTE: si el motor no soporta `AT TIME ZONE` (pg-mem en dev),
       se cae al `::date` clasico. */
    let daily;
    try {
        [daily] = await conexion.query(
            `SELECT (v.fecha_creacion AT TIME ZONE '${zonaSQL()}')::date AS fecha,
                    COUNT(CASE WHEN v.estado = 'EMITIDA' THEN 1 ELSE NULL END) AS facturas,
                    COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN v.total ELSE 0 END), 0) AS total
             FROM ventas v WHERE ${where}
             GROUP BY (v.fecha_creacion AT TIME ZONE '${zonaSQL()}')::date ORDER BY fecha`,
            params
        );
    } catch {
        [daily] = await conexion.query(
            `SELECT v.fecha_creacion::date AS fecha,
                    COUNT(CASE WHEN v.estado = 'EMITIDA' THEN 1 ELSE NULL END) AS facturas,
                    COALESCE(SUM(CASE WHEN v.estado = 'EMITIDA' THEN v.total ELSE 0 END), 0) AS total
             FROM ventas v WHERE ${where}
             GROUP BY v.fecha_creacion::date ORDER BY fecha`,
            params
        );
    }
    /* TOP PRODUCTOS: INNER JOIN con productos_producto para que solo salgan los que SIGUEN
       en el inventario. Con LEFT JOIN el historial de ventas mantenia en el dashboard
       productos ya eliminados del catalogo y los datos no cuadraban con el inventario. */
    /* RESILIENTE: si `precio_compra_unitario` no existe (0025 no aplicada), `p.precio_compra`. */
    let topProducts;
    try {
        [topProducts] = await conexion.query(
            `SELECT d.producto_id, d.nombre_producto AS nombre, SUM(d.cantidad) AS unidades,
                    SUM(d.subtotal) AS total,
                    SUM(d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(d.precio_compra_unitario, p.precio_compra, 0))) AS utilidad
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             INNER JOIN productos_producto p ON p.id = d.producto_id AND p.empresa_id = v.empresa_id
             WHERE ${where} AND v.estado = 'EMITIDA'
             GROUP BY d.producto_id, d.nombre_producto ORDER BY unidades DESC LIMIT 8`,
            params
        );
    } catch {
        [topProducts] = await conexion.query(
            `SELECT d.producto_id, d.nombre_producto AS nombre, SUM(d.cantidad) AS unidades,
                    SUM(d.subtotal) AS total,
                    SUM(d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(p.precio_compra, 0))) AS utilidad
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             INNER JOIN productos_producto p ON p.id = d.producto_id AND p.empresa_id = v.empresa_id
             WHERE ${where} AND v.estado = 'EMITIDA'
             GROUP BY d.producto_id, d.nombre_producto ORDER BY unidades DESC LIMIT 8`,
            params
        );
    }
    const [stock] = await conexion.query(
        `SELECT
            SUM(CASE WHEN p.stock > 20 THEN 1 ELSE 0 END) AS alto,
            SUM(CASE WHEN p.stock BETWEEN 11 AND 20 THEN 1 ELSE 0 END) AS medio,
            SUM(CASE WHEN p.stock <= 10 THEN 1 ELSE 0 END) AS bajo,
            COUNT(*) AS total
         FROM productos_producto p WHERE p.empresa_id = ? AND p.activo = 1`,
        [empresaId]
    );
    const [critical] = await conexion.query(
        `SELECT p.id, p.codigo, p.nombre, p.stock
         FROM productos_producto p
         WHERE p.empresa_id = ? AND p.activo = 1 AND p.stock <= 10
         ORDER BY p.stock ASC, p.nombre LIMIT 10`,
        [empresaId]
    );
    /* Stock crítico REAL total (no capado por el LIMIT 10 de `alertas`). */
    const [criticalCount] = await conexion.query(
        `SELECT COUNT(*) AS total
         FROM productos_producto p
         WHERE p.empresa_id = ? AND p.activo = 1 AND p.stock <= 10`,
        [empresaId]
    );
    /* VENTAS POR CATEGORIA: tambien INNER JOIN para no inventar la categoria "General"
       con productos que ya no existen en el catalogo. */
    const [byCategory] = await conexion.query(
        `SELECT COALESCE(c.nombre, 'General') AS categoria, COALESCE(SUM(d.subtotal), 0) AS total
         FROM venta_detalles d
         INNER JOIN ventas v ON v.id = d.venta_id
         INNER JOIN productos_producto p ON p.id = d.producto_id AND p.empresa_id = v.empresa_id
         LEFT JOIN categorias c ON c.id = p.categoria_id AND c.empresa_id = p.empresa_id
         WHERE ${where} AND v.estado = 'EMITIDA'
         GROUP BY COALESCE(c.nombre, 'General') ORDER BY total DESC`,
        params
    );

    // Comparativa con el periodo anterior (misma duracion, inmediatamente antes)
    let kpisAnterior = null;
    if (query.comparar) {
        let prevQuery;
        if (q.desde_ts) {
            const inicio = new Date(q.desde_ts).getTime();
            const fin = new Date(q.hasta_ts).getTime();
            const duracion = Math.max(1, fin - inicio);
            prevQuery = {
                empresaId,
                desde_ts: new Date(inicio - duracion).toISOString(),
                hasta_ts: new Date(inicio).toISOString()
            };
        } else {
            const desde = new Date((q.desde || hoyISO()) + 'T00:00:00');
            const hasta = new Date((q.hasta || hoyISO()) + 'T00:00:00');
            const duracion = Math.max(1, Math.round((hasta - desde) / 86400000) + 1);
            const prevHasta = new Date(desde.getTime() - 86400000);
            const prevDesde = new Date(prevHasta.getTime() - (duracion - 1) * 86400000);
            prevQuery = {
                ...q,
                desde: prevDesde.toISOString().slice(0, 10),
                hasta: prevHasta.toISOString().slice(0, 10)
            };
        }
        const { where: pw, params: pp } = dateFilter(prevQuery);
        kpisAnterior = await kpisQuery(pw, pp);
    }

    /* `date` de PostgreSQL llega como Date: se normaliza a 'YYYY-MM-DD'
       (String(Date) daba "Wed Dec 09" y el grafico quedaba en cero). */
    const dailyNormalizado = daily.map((fila) => ({ ...fila, fecha: diaISO(fila.fecha) }));
    let ventasPorDia = dailyNormalizado;
    if (q.desde && q.hasta) {
        const inicio = new Date(`${q.desde}T00:00:00`);
        const fin = new Date(`${q.hasta}T00:00:00`);
        if (!Number.isNaN(inicio.getTime()) && !Number.isNaN(fin.getTime()) && inicio <= fin) {
            const mapa = new Map(dailyNormalizado.map((fila) => [fila.fecha, fila]));
            ventasPorDia = [];
            for (let cursor = new Date(inicio); cursor <= fin; cursor.setDate(cursor.getDate() + 1)) {
                const fecha = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
                const existente = mapa.get(fecha);
                ventasPorDia.push({
                    fecha,
                    facturas: Number(existente?.facturas || 0),
                    total: Number(existente?.total || 0)
                });
            }
        }
    }

    return {
        periodo,
        kpis: kpisFinal,
        kpis_anterior: kpisAnterior,
        ventas_por_dia: ventasPorDia,
        top_productos: topProducts,
        stock_por_nivel: stock[0],
        alertas: critical,
        stock_critico_total: Number(criticalCount[0]?.total || 0),
        ventas_por_categoria: byCategory
    };
};

const inventario = async (empresaId, query = {}) => {
    /* P1.12: paginación validada con helper. Antes `Number('abc')` era NaN,
       OFFSET NaN tumbar la consulta con un 500. */
    /* `sinPaginacion` (exportación Excel "todo el inventario"): omite
       LIMIT/OFFSET y devuelve todas las filas. El endpoint paginado
       GET /reportes/inventario no cambia: sin el flag, `maximo: 100`. */
    const sinPaginacion = query.sinPaginacion === true
        || query.sinPaginacion === 'true'
        || query.sinPaginacion === '1';
    let page = 1;
    let pageSize = null;
    let limiteSql = '';
    if (!sinPaginacion) {
        const pag = paginacion(query, { porDefecto: 25, maximo: 100 });
        page = pag.page;
        pageSize = pag.pageSize;
        /* LIMIT/OFFSET se interpolan como enteros: son numeros calculados aqui,
           nunca entrada libre del usuario, y algunos motores ligeros de
           desarrollo (pg-mem) no parsean LIMIT ? con placeholders. */
        limiteSql = `LIMIT ${pag.limit} OFFSET ${pag.offset}`;
    }
    const [rows] = await conexion.query(
        `SELECT p.id, p.codigo, p.nombre, COALESCE(c.nombre, 'General') AS categoria,
                COALESCE(p.descripcion, '') AS descripcion,
                COALESCE(p.precio_compra, 0) AS precio_compra,
                COALESCE(p.precio, 0) AS precio,
                (COALESCE(p.precio, 0) - COALESCE(p.precio_compra, 0)) AS utilidad,
                p.stock, p.activo, p.fecha_creacion
         FROM productos_producto p LEFT JOIN categorias c ON c.id = p.categoria_id AND c.empresa_id = p.empresa_id
         WHERE p.empresa_id = ? ORDER BY p.nombre ${limiteSql}`,
        [empresaId]
    );
    const [countRows] = await conexion.query(
        'SELECT COUNT(*) AS total FROM productos_producto WHERE empresa_id = ?',
        [empresaId]
    );
    const total = Number(countRows[0].total || 0);
    return { rows, total, page, pageSize: sinPaginacion ? total : pageSize };
};

/* -------------------------------------------------------------------------
   TOTALES DE UN RANGO [desde, aqui)  -  helper compartido.
   Cuenta SOLO facturas EMITIDA (las ANULADA se piden aparte, informativas).
   `opHasta`: '<' (semiabierto, el dia completo) o '<=' (cuando el limite
   superior llega como `hasta_ts` exacto). Con alias `v` sirve para los
   joins con `venta_detalles`. */
const whereRango = (empresaId, desdeTs, hastaTs, opHasta = '<', alias = 'v') => {
    const a = alias ? `${alias}.` : '';
    return {
        where: `${a}empresa_id = ? AND ${a}estado = 'EMITIDA' AND ${a}fecha_creacion >= ? AND ${a}fecha_creacion ${opHasta} ?`,
        params: [empresaId, desdeTs, hastaTs]
    };
};

/* Utilidad REAL del rango: precio de compra SNAPSHOT al vender
   (`precio_compra_unitario`, migracion 0025) con fallback a `p.precio_compra`
   para ventas antiguas o esquemas sin la columna. */
const utilidadRango = async (empresaId, desdeTs, hastaTs, opHasta = '<') => {
    const { where, params } = whereRango(empresaId, desdeTs, hastaTs, opHasta);
    try {
        const [rows] = await conexion.query(
            `SELECT COALESCE(SUM(d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(d.precio_compra_unitario, p.precio_compra, 0))), 0) AS utilidad
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             LEFT JOIN productos_producto p ON p.id = d.producto_id
             WHERE ${where}`,
            params
        );
        return Number(rows[0]?.utilidad || 0);
    } catch {
        const [rows] = await conexion.query(
            `SELECT COALESCE(SUM(d.cantidad * (COALESCE(d.precio_unitario, 0) - COALESCE(p.precio_compra, 0))), 0) AS utilidad
             FROM venta_detalles d
             INNER JOIN ventas v ON v.id = d.venta_id
             LEFT JOIN productos_producto p ON p.id = d.producto_id
             WHERE ${where}`,
            params
        );
        return Number(rows[0]?.utilidad || 0);
    }
};

/* Totales del rango: facturas, ventas, IVA, ticket promedio y utilidad. */
const totalesRango = async (empresaId, desdeTs, hastaTs, opHasta = '<') => {
    const { where, params } = whereRango(empresaId, desdeTs, hastaTs, opHasta);
    const [totales] = await conexion.query(
        `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(iva), 0) AS iva
         FROM ventas v WHERE ${where}`,
        params
    );
    const count = Number(totales[0]?.count || 0);
    const total = Number(totales[0]?.total || 0);
    const utilidad = await utilidadRango(empresaId, desdeTs, hastaTs, opHasta);
    return {
        count,
        total,
        iva: Number(totales[0]?.iva || 0),
        ticket_promedio: count ? Math.round((total / count) * 100) / 100 : 0,
        utilidad: Math.round(utilidad * 100) / 100
    };
};

/* P1.2: RESUMEN DEL DÍA para el punto de venta, calculado EN EL SERVIDOR.
   El panel ya no suma 100 filas en el cliente (con >100 ventas del día el
   total salía recortado). Solo cuenta facturas EMITIDA.
   ENRIQUECIDO (dashboard "Hoy"): IVA, ticket promedio, utilidad, anuladas,
   devoluciones y el día ANTERIOR (para los deltas). Los campos viejos
   (`fecha`, `total`, `count`, `por_metodo`) no cambian. */
const resumenDia = async (empresaId, query = {}) => {
    let desdeTs, hastaTs, opHasta;
    /* Prioridad: jornada exacta (desde_ts) > dia explicito (fecha) > periodo
       abierto desde el ultimo cierre. Esto conserva el "resumen del dia"
       clasico (y sus tests) y a la vez permite el periodo del dashboard. */
    const esDiaExplicito = esFechaISO(query.fecha);
    const usaPeriodo = !query.desde_ts && !esDiaExplicito;
    if (query.desde_ts) {
        desdeTs = new Date(query.desde_ts).toISOString();
        hastaTs = query.hasta_ts ? new Date(query.hasta_ts).toISOString() : new Date().toISOString();
        opHasta = query.hasta_ts ? '<=' : '<';
    } else if (esDiaExplicito) {
        const dia = String(query.fecha);
        desdeTs = inicioDia(dia);
        hastaTs = finDia(dia);
        opHasta = '<';
    } else {
        const { desde, hasta } = await Cierre.periodoAbierto(empresaId);
        const inicio = desde ? new Date(desde) : new Date(hasta);
        desdeTs = inicio.toISOString();
        hastaTs = new Date(hasta).toISOString();
        opHasta = '<=';
    }

    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(query.fecha || ''))
        ? String(query.fecha)
        : hoyISO(); /* YYYY-MM-DD en la zona horaria del negocio (Intl). */
    /* Jornada: `desde_ts`/`hasta_ts` (timestamps exactos con offset) acotan a
       ventas POSTERIORES al ultimo cierre; sin ellos, dia completo.
       El corte por dia va con offset explicito y '<' (dia completo hasta el
       ultimo milisegundo)  -  ver utils/fecha.js. */
    const totales = await totalesRango(empresaId, desdeTs, hastaTs, opHasta);

    const { where, params } = whereRango(empresaId, desdeTs, hastaTs, opHasta, '');
    const [metodos] = await conexion.query(
        `SELECT metodo_pago, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
         FROM ventas
         WHERE ${where}
         GROUP BY metodo_pago ORDER BY total DESC`,
        params
    );
    /* ANULADAS del dia (informativas; NO suman al total). */
    const [anuladas] = await conexion.query(
        `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
         FROM ventas
         WHERE empresa_id = ? AND estado = 'ANULADA'
           AND fecha_creacion >= ? AND fecha_creacion ${opHasta} ?`,
        [empresaId, desdeTs, hastaTs]
    );
    /* DEVOLUCIONES aprobadas del dia (restan del efectivo esperado). */
    let devoluciones = { count: 0, total: 0 };
    try {
        const [dev] = await conexion.query(
            `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
             FROM devoluciones
             WHERE empresa_id = ? AND estado <> 'ANULADA'
               AND fecha_creacion >= ? AND fecha_creacion ${opHasta} ?`,
            [empresaId, desdeTs, hastaTs]
        );
        devoluciones = { count: Number(dev[0]?.count || 0), total: Number(dev[0]?.total || 0) };
    } catch { /* tabla devoluciones aun no existe */ }

    /* Comparativo: con el periodo abierto se compara contra el PERIODO
       ANTERIOR de igual duracion (el "dia anterior" no tiene sentido si el
       periodo abarca varios dias). Con un dia explicito se mantiene "vs ayer". */
    let ayerFecha = null;
    let comparacion = 'dia_anterior';
    let ayer;
    let anuladasAyerCount = 0;
    let anuladasAyerTotal = 0;
    if (usaPeriodo) {
        comparacion = 'periodo_anterior';
        const inicio = new Date(desdeTs).getTime();
        const fin = new Date(hastaTs).getTime();
        const duracion = Math.max(1, fin - inicio);
        const prevInicio = new Date(inicio - duracion).toISOString();
        const prevFin = new Date(inicio).toISOString();
        ayer = await totalesRango(empresaId, prevInicio, prevFin, '<=');
        const [anuladasAyer] = await conexion.query(
            `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
             FROM ventas
             WHERE empresa_id = ? AND estado = 'ANULADA'
               AND fecha_creacion >= ? AND fecha_creacion <= ?`,
            [empresaId, prevInicio, prevFin]
        );
        anuladasAyerCount = Number(anuladasAyer[0]?.count || 0);
        anuladasAyerTotal = Number(anuladasAyer[0]?.total || 0);
    } else {
        ayerFecha = sumarDiasISO(fecha, -1);
        ayer = await totalesRango(empresaId, inicioDia(ayerFecha), finDia(ayerFecha), '<');
        const [anuladasAyer] = await conexion.query(
            `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
             FROM ventas
             WHERE empresa_id = ? AND estado = 'ANULADA'
               AND fecha_creacion >= ? AND fecha_creacion < ?`,
            [empresaId, inicioDia(ayerFecha), finDia(ayerFecha)]
        );
        anuladasAyerCount = Number(anuladasAyer[0]?.count || 0);
        anuladasAyerTotal = Number(anuladasAyer[0]?.total || 0);
    }

    return {
        fecha,
        periodo: {
            desde: desdeTs,
            hasta: hastaTs,
            /* Dias en la zona del negocio (para etiquetas sin desfase UTC). */
            desde_dia: hoyISO(new Date(desdeTs)),
            hasta_dia: hoyISO(new Date(hastaTs))
        },
        comparacion,
        total: totales.total,
        count: totales.count,
        por_metodo: metodos.map((m) => ({
            metodo_pago: m.metodo_pago,
            count: Number(m.count),
            total: Number(m.total)
        })),
        iva: totales.iva,
        ticket_promedio: totales.ticket_promedio,
        utilidad: totales.utilidad,
        anuladas: {
            count: Number(anuladas[0]?.count || 0),
            total: Number(anuladas[0]?.total || 0)
        },
        devoluciones,
        ayer: {
            fecha: ayerFecha,
            total: ayer.total,
            count: ayer.count,
            iva: ayer.iva,
            ticket_promedio: ayer.ticket_promedio,
            utilidad: ayer.utilidad,
            anuladas: {
                count: anuladasAyerCount,
                total: anuladasAyerTotal
            }
        }
    };
};

module.exports = { dashboard, inventario, resumenDia, totalesRango };




