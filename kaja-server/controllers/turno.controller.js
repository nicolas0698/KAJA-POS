const Turno = require('../models/turno.model');

const listar = async (req, res) => {
    try {
        return res.json({ data: await Turno.listar(req.usuario.empresa_id, req.query) });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los turnos' });
    }
};

const crear = async (req, res) => {
    try {
        const resultado = await Turno.crear({
            empresaId: req.usuario.empresa_id,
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

const cambiarEstado = async (req, res) => {
    try {
        await Turno.actualizarEstado(req.params.id, req.usuario.empresa_id, req.body?.estado);
        return res.json({ mensaje: 'Turno actualizado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo actualizar el turno' });
    }
};

const eliminar = async (req, res) => {
    try {
        await Turno.eliminar(req.params.id, req.usuario.empresa_id);
        return res.json({ mensaje: 'Turno eliminado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo eliminar el turno' });
    }
};

/* GUARDADO MASIVO desde la rejilla (arrastrar y soltar estilo Excel) */
const asignar = async (req, res) => {
    try {
        const resumen = await Turno.asignar(req.usuario.empresa_id, req.body || {});
        return res.json({ mensaje: 'Turnos actualizados', ...resumen });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudieron guardar los turnos' });
    }
};

/* Empleados activos: son las filas de la rejilla */
const listarEmpleados = async (req, res) => {
    try {
        return res.json({ data: await Turno.empleados(req.usuario.empresa_id) });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los empleados' });
    }
};

module.exports = { listar, crear, cambiarEstado, eliminar, asignar, listarEmpleados };