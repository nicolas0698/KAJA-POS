const conexion = require('../config/conexion');

const hoyISO = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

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
  const [rows] = await conexion.query(
    `SELECT id, fecha, total_efectivo, total_nequi, total_tarjeta, total_general, ventas, estado, fecha_creacion
     FROM cierres_caja WHERE empresa_id = ? ORDER BY fecha_creacion DESC LIMIT ?`,
    [empresaId, Math.trunc(limit)]
  );
  return rows;
};

module.exports = { crear, listar, hoyISO };
