const conexion = require('../config/conexion');
const auditoriaService = require('../services/auditoria.service');
const { hoyISO: hoyISOLocal, esFechaISO, inicioDia, finDia } = require('../utils/fecha');

const hoyISO = () => hoyISOLocal(new Date());

const crear = async ({ empresaId, usuarioId, notas }) => {
  const fecha = hoyISO();
  /* Reutiliza el arqueo completo (TODAS las ventas del día, sin LIMIT; por
     método vía venta_pagos; anuladas informativas; devoluciones). Sin base
     inicial ni conteo en el "cierre diario" simple. */
  const previo = await obtenerArqueo(empresaId, fecha, { baseInicial: 0, ingresosEfectivo: 0, egresosEfectivo: 0 });
  const [result] = await conexion.query(
    `INSERT INTO cierres_caja (
       empresa_id, usuario_id, fecha, total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas,
       estado, notas, tipo, base_inicial, esperado_efectivo, diferencia, devoluciones,
       anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [empresaId, usuarioId || null, fecha,
      previo.total_efectivo, previo.total_nequi, previo.total_tarjeta, previo.total_otros, previo.total_general, previo.ventas,
      'CERRADA', notas ? String(notas).slice(0, 200) : null, 'CIERRE',
      0, previo.esperado_efectivo, null, previo.devoluciones,
      previo.anuladas_total, previo.anuladas_count, 0, 0]
  );
  const id = result.insertId;
  /* Snapshot discriminado de CADA venta del día (EMITIDA + ANULADA). */
  await registrarVentasCierre(id, empresaId, fecha);

  return {
    id, fecha,
    totalEfectivo: previo.total_efectivo, totalNequi: previo.total_nequi, totalTarjeta: previo.total_tarjeta,
    totalOtros: previo.total_otros, totalGeneral: previo.total_general, ventas: previo.ventas,
    anuladas_total: previo.anuladas_total, anuladas_count: previo.anuladas_count, devoluciones: previo.devoluciones
  };
};

const listar = async (empresaId, limit = 30) => {
  let rows;
  try {
    [rows] = await conexion.query(
      `SELECT id, fecha, total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas, estado,
              fecha_creacion, tipo, base_inicial, efectivo_contado, esperado_efectivo, diferencia, devoluciones,
              anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo, detalle_denominaciones,
              usuario_id, usuario_nombre
       FROM cierres_caja WHERE empresa_id = ? ORDER BY fecha_creacion DESC LIMIT ?`,
      [empresaId, Math.trunc(limit)]
    );
  } catch {
    /* Esquema antiguo sin columnas de arqueo: responder igual. */
    [rows] = await conexion.query(
      `SELECT id, fecha, total_efectivo, total_nequi, total_tarjeta, total_general, ventas, estado, fecha_creacion
       FROM cierres_caja WHERE empresa_id = ? ORDER BY fecha_creacion DESC LIMIT ?`,
      [empresaId, Math.trunc(limit)]
    );
  }
  return rows;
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
   a su método real). Si no hay fila en venta_pagos, usa ventas.metodo_pago. */
const desglosePagos = async (empresaId, rango) => {
  const filtro = `v.empresa_id = ? AND v.estado = 'EMITIDA' AND v.fecha_creacion >= ? AND v.fecha_creacion < ?`;
  try {
    const [rows] = await conexion.query(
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
    const [rows] = await conexion.query(
      `SELECT v.metodo_pago AS metodo, SUM(v.total) AS total FROM ventas v WHERE ${filtro} GROUP BY v.metodo_pago`,
      rango
    );
    return rows;
  }
};

/* Preview del arqueo del día. `fecha` formato YYYY-MM-DD. */
const obtenerArqueo = async (empresaId, fecha, { baseInicial = 0, ingresosEfectivo = 0, egresosEfectivo = 0 } = {}) => {
  const dia = esFechaISO(fecha) ? String(fecha) : hoyISO();
  /* Dia local con offset explicito + corte semiabierto `<` (ver utils/fecha.js). */
  const rango = [empresaId, inicioDia(dia), finDia(dia)];

  /* Ventas EMITIDA del día. */
  const [totales] = await conexion.query(
    `SELECT COUNT(*) AS ventas, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(iva), 0) AS iva
     FROM ventas WHERE empresa_id = ? AND estado = 'EMITIDA' AND fecha_creacion >= ? AND fecha_creacion < ?`,
    rango
  );
  const totalGeneral = r2(totales[0]?.total || 0);
  const ventas = Number(totales[0]?.ventas || 0);

  /* Anuladas del día (informativo, NO suman). */
  const [anuladas] = await conexion.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
     FROM ventas WHERE empresa_id = ? AND estado = 'ANULADA' AND fecha_creacion >= ? AND fecha_creacion < ?`,
    rango
  );

  /* Desglose por método. */
  const desgloseRows = await desglosePagos(empresaId, rango);
  const pagos = bucketsVacios();
  for (const row of desgloseRows) {
    const bucket = clasificarMetodo(row.metodo);
    pagos[bucket] += Number(row.total || 0);
  }
  // Redondear buckets.
  for (const k of Object.keys(pagos)) pagos[k] = r2(pagos[k]);

  /* Devoluciones aprobadas del día. */
  let devoluciones = 0;
  try {
    const [dev] = await conexion.query(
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
    fecha: dia,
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

/* Guardar arqueo. RECALCULA en el servidor; solo se confía en los datos de
   conteo del usuario (base, contado, ingresos/egresos, denominaciones, notas). */
const guardarArqueo = async ({ empresaId, usuarioId, usuarioNombre, fecha, baseInicial = 0, efectivoContado = null, ingresosEfectivo = 0, egresosEfectivo = 0, denominaciones = null, notas = null }) => {
  const dia = esFechaISO(fecha) ? String(fecha) : hoyISO();
  const base = r2(baseInicial);
  const ingresos = r2(ingresosEfectivo);
  const egresos = r2(egresosEfectivo);

  const previo = await obtenerArqueo(empresaId, dia, { baseInicial: base, ingresosEfectivo: ingresos, egresosEfectivo: egresos });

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
       empresa_id, usuario_id, fecha, total_efectivo, total_nequi, total_tarjeta, total_otros, total_general, ventas,
       estado, notas, tipo, base_inicial, efectivo_contado, esperado_efectivo, diferencia, devoluciones,
       anuladas_total, anuladas_count, ingresos_efectivo, egresos_efectivo, detalle_denominaciones, usuario_nombre
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [empresaId, usuarioId || null, dia,
      previo.total_efectivo, previo.total_nequi, previo.total_tarjeta, previo.total_otros, previo.total_general, previo.ventas,
      'ARQUEO', notas ? String(notas).slice(0, 200) : null, 'ARQUEO',
      base, contadoRaw, previo.esperado_efectivo, diferencia, previo.devoluciones,
      previo.anuladas_total, previo.anuladas_count, ingresos, egresos, detalleDenom,
      usuarioNombre ? String(usuarioNombre).slice(0, 120) : null]
  );

  /* Snapshot discriminado de CADA venta del día (EMITIDA + ANULADA). */
  await registrarVentasCierre(result.insertId, empresaId, dia);
  return { id: result.insertId, ...previo, efectivo_contado: contadoRaw, diferencia, detalle_denominaciones: detalleDenom, notas: notas || null };
};

/* Snapshot discriminado: inserta CADA venta del día (sin LIMIT; EMITIDA +
   ANULADA; sin estado se suma solo EMITIDA en totales pero se conserva aquí),
   con método, montos y `venta_pagos` (JSON texto). Append-only. */
const registrarVentasCierre = async (cierreId, empresaId, dia) => {
  const rango = [empresaId, inicioDia(dia), finDia(dia)];
  const [ventas] = await conexion.query(
    `SELECT v.id AS venta_id, v.numero_factura, v.fecha_creacion, v.usuario_id, v.caja,
            v.metodo_pago, v.subtotal, v.iva, v.total, v.estado
     FROM ventas v
     WHERE v.empresa_id = ? AND v.fecha_creacion >= ? AND v.fecha_creacion < ?
     ORDER BY v.fecha_creacion ASC, v.id ASC`,
    rango
  );
  for (const v of ventas) {
    let pagosDetalle = null;
    try {
      const [pagos] = await conexion.query(
        'SELECT metodo_pago, monto FROM venta_pagos WHERE venta_id = ? ORDER BY id ASC',
        [v.venta_id]
      );
      if (pagos.length) {
        pagosDetalle = JSON.stringify(pagos.map((p) => ({ metodo_pago: p.metodo_pago, monto: Number(p.monto) || 0 })));
      }
    } catch { pagosDetalle = null; }
    let usuarioNombre = null;
    if (v.usuario_id) {
      try {
        const [u] = await conexion.query('SELECT nombre, usuario FROM usuarios WHERE id = ?', [v.usuario_id]);
        usuarioNombre = u[0]?.nombre || u[0]?.usuario || null;
      } catch { usuarioNombre = null; }
    }
    await conexion.query(
      `INSERT INTO cierre_ventas (
         cierre_id, empresa_id, venta_id, numero_factura, fecha_creacion, usuario_id, usuario_nombre,
         caja, metodo_pago, subtotal, iva, total, estado, pagos_detalle
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [cierreId, empresaId, v.venta_id ?? null, v.numero_factura, v.fecha_creacion ?? null, v.usuario_id ?? null,
        usuarioNombre, v.caja ?? null, v.metodo_pago ?? null, r2(v.subtotal), r2(v.iva), r2(v.total),
        v.estado || 'EMITIDA', pagosDetalle]
    );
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

module.exports = { crear, listar, hoyISO, obtenerArqueo, guardarArqueo, registrarVentasCierre, detalleVentas, obtener, eliminar };
