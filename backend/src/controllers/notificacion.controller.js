const Notificacion = require('../models/notificacion.model');

const empresaObjetivo = (req) => (req.usuario?.empresa_id || 0);

const listar = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no valida' });
    const soloNoLeidas = String(req.query?.soloNoLeidas || '') === 'true';
    /* Filtra: notificaciones de empresa + dirigidas al usuario autenticado. */
    const usuarioId = req.usuario?.id != null ? req.usuario.id : null;
    const data = await Notificacion.listar(empresaId, { soloNoLeidas, usuarioId });
    return res.json({ data });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudieron cargar las notificaciones' });
  }
};

const contar = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no valida' });
    const usuarioId = req.usuario?.id != null ? req.usuario.id : null;
    const total = await Notificacion.contarNoLeidas(empresaId, usuarioId);
    return res.json({ total });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo contar' });
  }
};

const marcarLeida = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    await Notificacion.marcarLeida(req.params.id, empresaId);
    return res.json({ mensaje: 'Notificacion marcada como leida' });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo actualizar' });
  }
};

const marcarTodas = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    await Notificacion.marcarTodasLeidas(empresaId);
    return res.json({ mensaje: 'Todas marcadas como leidas' });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo actualizar' });
  }
};

const eliminar = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no valida' });
    const eliminadas = await Notificacion.eliminar(req.params.id, empresaId);
    if (!eliminadas) return res.status(404).json({ mensaje: 'Notificacion no encontrada' });
    return res.json({ mensaje: 'Notificacion eliminada', eliminadas });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo eliminar la notificacion' });
  }
};

const eliminarTodas = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no valida' });
    const soloLeidas = String(req.query?.leidas || '') === '1';
    const eliminadas = await Notificacion.eliminarTodas(empresaId, { soloLeidas });
    return res.json({
      mensaje: soloLeidas ? 'Notificaciones leidas eliminadas' : 'Todas las notificaciones fueron eliminadas',
      eliminadas
    });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudieron eliminar las notificaciones' });
  }
};

const crear = async (req, res) => {
  try {
    const empresaId = empresaObjetivo(req);
    const { tipo, titulo, mensaje, usuario_id } = req.body || {};
    if (!titulo) return res.status(400).json({ mensaje: 'Titulo requerido' });
    const id = await Notificacion.crear(empresaId, { tipo: tipo || 'info', titulo, mensaje, usuario_id });
    return res.status(201).json({ mensaje: 'Notificacion creada', id });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo crear' });
  }
};

module.exports = { listar, contar, marcarLeida, marcarTodas, eliminar, eliminarTodas, crear };
