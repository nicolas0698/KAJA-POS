const Venta = require('../models/venta.model');
const Facturacion = require('../services/facturacion.service');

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
        /* Cola offline: el navegador genera el client_uuid al encolar la venta
           y lo reenvia al volver la red. Si ya existe, Venta.crear devuelve la
           factura previa con duplicada=true (sin crear otra ni descontar stock
           dos veces) y sin reemitir facturacion. */
        const clientUuid = req.body?.client_uuid ? String(req.body.client_uuid).trim().slice(0, 64) : null;
        const result = await Venta.crear({
            empresaId,
            usuarioId: req.usuario.id,
            caja: req.body?.caja,
            items: req.body?.items,
            metodo_pago: req.body?.metodo_pago,
            pagos: req.body?.pagos,
            /* IVA seleccionable / no automatico: undefined = no aplicar. */
            aplicar_iva: req.body?.aplicar_iva,
            iva_tasa: req.body?.iva_tasa,
            clientUuid
        });
        if (result.duplicada) {
            return res.json({
                mensaje: 'Esta venta ya estaba registrada',
                data: result,
                duplicada: true
            });
        }
        let facturacion = { estado: 'LOCAL', cufe: null, qr_data: null, respuesta: null };
        try {
            facturacion = await Facturacion.emitir({ ...result, empresa_id: empresaId });
            await Facturacion.guardar(result.id, empresaId, facturacion);
        } catch (error) {
            console.error('[facturacion] no se pudo registrar el envío:', error.message);
            facturacion = { estado: 'ERROR', cufe: null, qr_data: null, respuesta: error.message };
        }
        return res.status(201).json({
            mensaje: 'Venta registrada correctamente',
            data: result,
            facturacion
        });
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
        return res.json({
            data: result.rows,
            meta: {
                total: result.total,
                emitidas: result.emitidas,
                anuladas: result.anuladas,
                page: result.page,
                pageSize: result.pageSize
            }
        });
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

const purgar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await Venta.purgar(req.params.id, empresaId, req.usuario.id);
        return res.json({ mensaje: `Factura ${result.numero_factura} borrada definitivamente`, data: result });
    } catch (error) {
        const status = /no existe|ANULADA/.test(error.message || '') ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo borrar la factura' });
    }
};

module.exports = { crear, listar, obtener, anular, eliminar, purgar };
