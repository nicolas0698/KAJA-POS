const Venta = require('../models/venta.model');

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

const crear = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.crear({
            empresaId,
            usuarioId: req.usuario.id,
            caja: req.body?.caja,
            items: req.body?.items,
            metodo_pago: req.body?.metodo_pago
        });
        return res.status(201).json({ mensaje: 'Venta registrada correctamente', data: result });
    } catch (error) {
        const status = /stock|producto|venta|válidos|validos/i.test(error.message) ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo registrar la venta' });
    }
};

const listar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.listar(empresaId, req.query);
        return res.json({ data: result.rows, meta: { total: result.total, page: result.page, pageSize: result.pageSize } });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudieron cargar las ventas' }); }
};

const obtener = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.getById(req.params.id, empresaId);
        return result ? res.json(result) : res.status(404).json({ mensaje: 'Venta no encontrada' });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudo cargar la venta' }); }
};

const anular = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.anular(req.params.id, empresaId, req.usuario.id);
        return res.json({ mensaje: 'Venta anulada correctamente', data: result });
    } catch (error) { return res.status(400).json({ mensaje: error.message || 'No se pudo anular la venta' }); }
};

const eliminar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.eliminar(req.params.id, empresaId, req.usuario.id);
        /* P1.1: ya no es borrado fisico: la factura queda ANULADA y el
           stock vuelve al inventario con movimiento compensatorio. */
        return res.json({ mensaje: `Factura ${result.numero_factura} anulada (borrado logico); el stock fue devuelto`, data: result });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo eliminar la venta' });
    }
};

module.exports = { crear, listar, obtener, anular, eliminar };
