const conexion = require('../config/conexion');

const Notificacion = {
  async listar(empresaId, { soloNoLeidas = false, limit = 30 } = {}) {
    const filtros = ['empresa_id = ?'];
    const params = [empresaId];
    if (soloNoLeidas) filtros.push('leida = 0');
    const [rows] = await conexion.query(
      `SELECT id, tipo, titulo, mensaje, leida, fecha_creacion
       FROM notificaciones
       WHERE ${filtros.join(' AND ')}
       ORDER BY fecha_creacion DESC
       LIMIT ${Math.trunc(limit)}`,
      params
    );
    return rows;
  },

  async contarNoLeidas(empresaId) {
    const [rows] = await conexion.query(
      'SELECT COUNT(*) AS total FROM notificaciones WHERE empresa_id = ? AND leida = 0',
      [empresaId]
    );
    return Number(rows[0]?.total || 0);
  },

  async crear(empresaId, { tipo, titulo, mensaje }) {
    const [result] = await conexion.query(
      `INSERT INTO notificaciones (empresa_id, tipo, titulo, mensaje)
       VALUES (?, ?, ?, ?)`,
      [empresaId, tipo, titulo, mensaje || null]
    );
    require('../services/notificacionesEvents').emit('cambios', { empresaId });
    return result.insertId;
  },

  async marcarLeida(id, empresaId) {
    await conexion.query(
      'UPDATE notificaciones SET leida = 1 WHERE id = ? AND empresa_id = ?',
      [id, empresaId]
    );
    require('../services/notificacionesEvents').emit('cambios', { empresaId });
  },

  async marcarTodasLeidas(empresaId) {
    await conexion.query(
      'UPDATE notificaciones SET leida = 1 WHERE empresa_id = ?',
      [empresaId]
    );
    require('../services/notificacionesEvents').emit('cambios', { empresaId });
  },

  async eliminar(id, empresaId) {
    const [resultado] = await conexion.query(
      'DELETE FROM notificaciones WHERE id = ? AND empresa_id = ?',
      [id, empresaId]
    );
    require('../services/notificacionesEvents').emit('cambios', { empresaId });
    return Number(resultado?.affectedRows || 0);
  },

  /* Sin `soloLeidas` borra todas las de la empresa. Con `soloLeidas=true`
     deja intactas las pendientes de leer. */
  async eliminarTodas(empresaId, { soloLeidas = false } = {}) {
    const [resultado] = soloLeidas
      ? await conexion.query('DELETE FROM notificaciones WHERE empresa_id = ? AND leida = 1', [empresaId])
      : await conexion.query('DELETE FROM notificaciones WHERE empresa_id = ?', [empresaId]);
    require('../services/notificacionesEvents').emit('cambios', { empresaId });
    return Number(resultado?.affectedRows || 0);
  }
};

module.exports = Notificacion;
