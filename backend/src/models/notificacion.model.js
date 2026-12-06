const conexion = require('../config/conexion');

const Notificacion = {
  /* `usuarioId` (opcional): si se pasa, se listan las notificaciones de
     empresa (usuario_id IS NULL) + las dirigidas a ESE usuario. Sin usuarioId
     se listan todas (comportamiento previo / admin). */
  async listar(empresaId, { soloNoLeidas = false, limit = 30, usuarioId = null } = {}) {
    const filtros = ['empresa_id = ?'];
    const params = [empresaId];
    if (usuarioId != null) {
      filtros.push('(usuario_id IS NULL OR usuario_id = ?)');
      params.push(usuarioId);
    }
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

  async contarNoLeidas(empresaId, usuarioId = null) {
    const filtros = ['empresa_id = ?', 'leida = 0'];
    const params = [empresaId];
    if (usuarioId != null) {
      filtros.push('(usuario_id IS NULL OR usuario_id = ?)');
      params.push(usuarioId);
    }
    const [rows] = await conexion.query(
      `SELECT COUNT(*) AS total FROM notificaciones WHERE ${filtros.join(' AND ')}`,
      params
    );
    return Number(rows[0]?.total || 0);
  },

  async crear(empresaId, { tipo, titulo, mensaje, usuario_id = null }) {
    const usuarioId = usuario_id != null && usuario_id !== '' ? Math.trunc(Number(usuario_id)) : null;
    const [result] = await conexion.query(
      `INSERT INTO notificaciones (empresa_id, usuario_id, tipo, titulo, mensaje)
       VALUES (?, ?, ?, ?, ?)`,
      [empresaId, usuarioId, tipo, titulo, mensaje || null]
    );
    require('../services/notificaciones-events.service').emit('cambios', {
      empresaId,
      usuarioId: usuarioId != null ? usuarioId : undefined
    });
    return result.insertId;
  },

  async marcarLeida(id, empresaId) {
    await conexion.query(
      'UPDATE notificaciones SET leida = 1 WHERE id = ? AND empresa_id = ?',
      [id, empresaId]
    );
    require('../services/notificaciones-events.service').emit('cambios', { empresaId });
  },

  async marcarTodasLeidas(empresaId) {
    await conexion.query(
      'UPDATE notificaciones SET leida = 1 WHERE empresa_id = ?',
      [empresaId]
    );
    require('../services/notificaciones-events.service').emit('cambios', { empresaId });
  },

  async eliminar(id, empresaId) {
    const [resultado] = await conexion.query(
      'DELETE FROM notificaciones WHERE id = ? AND empresa_id = ?',
      [id, empresaId]
    );
    require('../services/notificaciones-events.service').emit('cambios', { empresaId });
    return Number(resultado?.affectedRows || 0);
  },

  /* Sin `soloLeidas` borra todas las de la empresa. Con `soloLeidas=true`
     deja intactas las pendientes de leer. */
  async eliminarTodas(empresaId, { soloLeidas = false } = {}) {
    const [resultado] = soloLeidas
      ? await conexion.query('DELETE FROM notificaciones WHERE empresa_id = ? AND leida = 1', [empresaId])
      : await conexion.query('DELETE FROM notificaciones WHERE empresa_id = ?', [empresaId]);
    require('../services/notificaciones-events.service').emit('cambios', { empresaId });
    return Number(resultado?.affectedRows || 0);
  }
};

module.exports = Notificacion;
