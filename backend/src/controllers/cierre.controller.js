const Cierre = require('../models/cierre.model');

const crear = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const resultado = await Cierre.crear({
            empresaId,
            usuarioId: req.usuario?.id,
            notas: req.body?.notas
        });
        return res.status(201).json({ mensaje: 'Cierre de caja registrado', data: resultado });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudo registrar el cierre' });
    }
};

const listar = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        return res.json({ data: await Cierre.listar(empresaId, req.query?.limit) });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los cierres' });
    }
};

module.exports = { crear, listar };
