const Reporte = require('../models/reporte.model');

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

const dashboard = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) {
            console.warn('[dashboard] usuario sin empresa_id:', req.usuario?.id, req.usuario?.rol);
            return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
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
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) {
            console.warn('[reporte-inventario] usuario sin empresa_id:', req.usuario?.id, req.usuario?.rol);
            return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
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

/* P1.2: resumen del día para el POS (total y conteo calculados en SQL). */
const resumenDia = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        return res.json(await Reporte.resumenDia(empresaId, req.query));
    } catch (error) {
        console.error('[reporte-resumen-dia] error:', error.message);
        return res.status(500).json({ mensaje: 'No se pudo generar el resumen del día' });
    }
};

module.exports = { dashboard, inventario, resumenDia };
