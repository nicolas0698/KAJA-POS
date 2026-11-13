const Turno = require('../models/turno.model');

const esDesarrollador = (req) =>
    ['DESARROLLADOR', 'DEVELOPER'].includes(String(req.usuario?.rol || '').toUpperCase());

const empresaObjetivo = (req, fuente = {}) => {
    if (esDesarrollador(req)) {
        const raw = fuente.empresa_id ?? req.query?.empresa_id ?? req.body?.empresa_id;
        const id = Number(raw);
        if (Number.isFinite(id) && id > 0) return id;
    }
    return req.usuario.empresa_id;
};

const listar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        return res.json({ data: await Turno.listar(empresaId, req.query) });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los turnos' });
    }
};

const crear = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const resultado = await Turno.crear({
            empresaId,
            nombre: req.body?.nombre,
            fecha: req.body?.fecha,
            hora_inicio: req.body?.hora_inicio,
            hora_fin: req.body?.hora_fin,
            usuario_id: req.body?.usuario_id || null,
            notas: req.body?.notas
        });
        return res.status(201).json({ mensaje: 'Turno programado correctamente', id: resultado.insertId });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo programar el turno' });
    }
};

const actualizar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await Turno.actualizar(req.params.id, empresaId, req.body || {});
        return res.json({ mensaje: 'Turno actualizado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo actualizar el turno' });
    }
};

const cambiarEstado = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await Turno.actualizarEstado(req.params.id, empresaId, req.body?.estado);
        return res.json({ mensaje: 'Turno actualizado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo actualizar el turno' });
    }
};

const eliminar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await Turno.eliminar(req.params.id, empresaId);
        return res.json({ mensaje: 'Turno eliminado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo eliminar el turno' });
    }
};

const asignar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const resumen = await Turno.asignar(empresaId, req.body || {});
        return res.json({ mensaje: 'Turnos actualizados', ...resumen });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo guardar los turnos' });
    }
};

const listarEmpleados = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        return res.json({ data: await Turno.empleados(empresaId) });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los empleados' });
    }
};

module.exports = { listar, crear, actualizar, cambiarEstado, eliminar, asignar, listarEmpleados };
