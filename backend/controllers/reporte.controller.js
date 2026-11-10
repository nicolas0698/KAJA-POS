const Reporte = require('../models/reporte.model');

const dashboard = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) {
            /* Solo se loguea el id y el rol: el payload completo del token no
               debe terminar en los logs. */
            console.warn('[dashboard] usuario sin empresa_id:', req.usuario?.id, req.usuario?.rol);
            return res.status(403).json({ mensaje: 'El usuario no tiene una empresa asociada' });
        }

        const datos = await Reporte.dashboard(empresaId, req.query);
        return res.json(datos);
    } catch (error) {
        console.error('[dashboard] error:', error.message);
        return res.status(500).json({
            mensaje: 'No se pudo cargar el dashboard',
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

const inventario = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) {
            console.warn('[reporte-inventario] usuario sin empresa_id:', req.usuario?.id, req.usuario?.rol);
            return res.status(403).json({ mensaje: 'El usuario no tiene una empresa asociada' });
        }

        const datos = await Reporte.inventario(empresaId, req.query);
        return res.json(datos);
    } catch (error) {
        console.error('[reporte-inventario] error:', error.message);
        return res.status(500).json({
            mensaje: 'No se pudo cargar el reporte de inventario',
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

module.exports = { dashboard, inventario };
