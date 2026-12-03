const Devolucion = require('../models/devolucion.model');

const crear = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const resultado = await Devolucion.crear({
            empresaId,
            usuarioId: req.usuario?.id,
            ventaId: req.params.id,
            items: req.body?.items,
            motivo: req.body?.motivo
        });
        return res.status(201).json({ mensaje: 'Nota crédito generada', data: resultado });
    } catch (error) {
        const status = Number(error.status) || 500;
        if (status < 500) return res.status(status).json({ mensaje: error.message });
        return res.status(500).json({ mensaje: 'No se pudo registrar la devolución' });
    }
};

const listar = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        return res.json({ data: await Devolucion.listar(empresaId, req.params.id) });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudieron cargar las devoluciones' });
    }
};

module.exports = { crear, listar };
