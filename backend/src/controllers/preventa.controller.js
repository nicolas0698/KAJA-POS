const Preventa = require('../models/preventa.model');
const Facturacion = require('../services/facturacion.service');

const empresaId = (req) => req.usuario?.empresa_id;
const usuarioId = (req) => req.usuario?.id || null;

const listarMesas = async (req, res) => {
    try {
        const data = await Preventa.listarMesas(empresaId(req));
        return res.json({ data, max_mesas: Preventa.MAX_MESAS });
    } catch (error) { return res.status(500).json({ mensaje: error.message || 'No se pudieron cargar las mesas' }); }
};

const obtener = async (req, res) => {
    try {
        const data = await Preventa.getById(req.params.id, empresaId(req));
        return data ? res.json(data) : res.status(404).json({ mensaje: 'Preventa no encontrada' });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudo cargar la preventa' }); }
};

const abrirMesa = async (req, res) => {
    try {
        const mesaNumero = req.body?.mesa_numero ?? req.body?.mesa ?? req.params?.mesa;
        const data = await Preventa.abrirMesa({ empresaId: empresaId(req), mesaNumero, usuarioId: usuarioId(req) });
        return res.status(201).json({ mensaje: 'Mesa abierta', data });
    } catch (error) { return res.status(400).json({ mensaje: error.message || 'No se pudo abrir la mesa' }); }
};

const editar = async (req, res) => {
    try {
        const data = await Preventa.editar(req.params.id, empresaId(req), {
            items: req.body?.items,
            notas: req.body?.notas,
            aplicar_iva: req.body?.aplicar_iva
        });
        return res.json({ mensaje: 'Preventa actualizada', data });
    } catch (error) { return res.status(400).json({ mensaje: error.message || 'No se pudo editar la preventa' }); }
};

const cancelar = async (req, res) => {
    try {
        const data = await Preventa.cancelar(req.params.id, empresaId(req));
        return res.json({ mensaje: 'Preventa cancelada', data });
    } catch (error) { return res.status(400).json({ mensaje: error.message || 'No se pudo cancelar la preventa' }); }
};

const cerrar = async (req, res) => {
    try {
        const result = await Preventa.cerrar({
            id: req.params.id,
            empresaId: empresaId(req),
            usuarioId: usuarioId(req),
            caja: req.body?.caja || 'Caja principal',
            metodo_pago: req.body?.metodo_pago || 'EFECTIVO',
            pagos: Array.isArray(req.body?.pagos) ? req.body.pagos : null,
            aplicar_iva: req.body?.aplicar_iva
        });

        /* Facturación electrónica igual que POST /ventas; no rompe el cierre. */
        let facturacion = { estado: 'LOCAL', cufe: null, qr_data: null, respuesta: null };
        try {
            facturacion = await Facturacion.emitir({ ...result.venta, empresa_id: empresaId(req) });
            await Facturacion.guardar(result.venta.id, empresaId(req), facturacion);
        } catch (error) {
            console.error('[facturacion] preventa no se pudo registrar el envio:', error.message);
            facturacion = { estado: 'ERROR', cufe: null, qr_data: null, respuesta: error.message };
        }

        return res.json({
            mensaje: `Preventa cerrada; venta ${result.venta.numero_factura} registrada`,
            data: result.preventa,
            venta: result.venta,
            facturacion
        });
    } catch (error) {
        const status = /stock|producto|preventa|válid|valid|vacía|vacia/i.test(error.message) ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo cerrar la preventa' });
    }
};

module.exports = { listarMesas, obtener, abrirMesa, editar, cancelar, cerrar };
