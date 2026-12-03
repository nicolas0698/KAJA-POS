const conexion = require('../config/conexion');
const { hoyISO: hoyISOLocal, esFechaISO } = require('../utils/fecha');

const hoyISO = () => hoyISOLocal(new Date());

const crear = async ({ empresaId, usuarioId, notas }) => {
  const fecha = hoyISO();
  const [totales] = await conexion.query(
    `SELECT metodo_pago, COUNT(*) AS ventas, COALESCE(SUM(total), 0) AS total
     FROM ventas WHERE empresa_id = ? AND estado = 'EMITIDA' AND fecha_creacion >= ? AND fecha_creacion <= ?
     GROUP BY metodo_pago`,
    [empresaId, `${fecha} 00:00:00`, `${fecha} 23:59:59`]
  );
  let totalGeneral = 0, totalEfectivo = 0, totalNequi = 0, totalTarjeta = 0, ventas = 0;
  for (const row of totales) {
    const t = Number(row.total || 0);
    totalGeneral += t;
    ventas += Number(row.ventas || 0);
    const metodo = String(row.metodo_pago || '').toUpperCase();
    if (metodo === 'EFECTIVO') totalEfectivo += t;
    else if (metodo === 'NEQUI' || metodo === 'DAVIPLATA') totalNequi += t;
    else if (metodo === 'TARJETA') totalTarjeta += t;
  }
  const [result] = await conexion.query(
    `INSERT INTO cierres_caja (empresa_id, usuario_id, fecha, total_efectivo, total_nequi, total_tarjeta, total_general, ventas, notas)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [empresaId, usuarioId || null, fecha,
      Math.round(totalEfectivo * 100) / 100,
      Math.round(totalNequi * 100) / 100,
      Math.round(totalTarjeta * 100) / 100,
      Math.round(totalGeneral * 100) / 100,
      ventas, notas || null]
  );
  return { id: result.insertId, fecha, totalEfectivo, totalNequi, totalTarjeta, totalGeneral, ventas };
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
  const filtro = `v.empresa_id = ? AND v.estado = 'EMITIDA' AND v.fecha_creacion >= ? AND v.fecha_creacion <= ?`;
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
  const rango = [empresaId, `${dia} 00:00:00`, `${dia} 23:59:59`];

  /* Ventas EMITIDA del día. */
  const [totales] = await conexion.query(
    `SELECT COUNT(*) AS ventas, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(iva), 0) AS iva
     FROM ventas WHERE empresa_id = ? AND estado = 'EMITIDA' AND fecha_creacion >= ? AND fecha_creacion <= ?`,
    rango
  );
  const totalGeneral = r2(totales[0]?.total || 0);
  const ventas = Number(totales[0]?.ventas || 0);

  /* Anuladas del día (informativo, NO suman). */
  const [anuladas] = await conexion.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
     FROM ventas WHERE empresa_id = ? AND estado = 'ANULADA' AND fecha_creacion >= ? AND fecha_creacion <= ?`,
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
       WHERE empresa_id = ? AND estado <> 'ANULADA' AND fecha_creacion >= ? AND fecha_creacion <= ?`,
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

  return { id: result.insertId, ...previo, efectivo_contado: contadoRaw, diferencia, detalle_denominaciones: detalleDenom, notas: notas || null };
};

module.exports = { crear, listar, hoyISO, obtenerArqueo, guardarArqueo };
