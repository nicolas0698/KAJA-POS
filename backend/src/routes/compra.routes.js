const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');
/* FACTURA DE COMPRA: SOLO ADMINISTRADOR.
   CAJERO no puede registrar ni VISUALIZAR facturas de compra (-> 403).
   `COMPRA_VER` a CAJERO (`0020`/`0023`) se revoca en `0028`. */
const soloAdminCompra = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (!['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'].includes(rol)) {
        return res.status(403).json({ mensaje: 'Solo un administrador puede ver/registrar facturas de compra' });
    }
    return next();
};
const FacturaCompra = require('../models/facturaCompra.model');

/* DESARROLLADOR TOTAL: puede operar facturas de compra de otra empresa
   indicando empresa_id (query/body). El resto queda acotado a su empresa. */
const esDesarrollador = (req) =>
    ['DESARROLLADOR', 'DEVELOPER'].includes(String(req.usuario?.rol || '').toUpperCase());

const empresaObjetivo = (req, fuente = {}) => {
    if (esDesarrollador(req)) {
        const raw = fuente.empresa_id ?? req.query?.empresa_id ?? req.body?.empresa_id;
        const id = Number(raw);
        if (Number.isFinite(id) && id > 0) return id;
    }
    return req.usuario?.empresa_id;
};

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule('compras'));

/* FACTURA DE COMPRA.
   SOLO UN ADMINISTRADOR puede generarla (CAJERO -> 403 para registrar).
   Aumenta inventario, actualiza precio_compra, registra ENTRADA y notifica.
   El aislamiento por empresa lo hace empresaObjetivo. */
router.post('/', soloAdminCompra, async (req, res) => {
    try {
        const data = await FacturaCompra.crear({
            empresaId: empresaObjetivo(req, req.body || {}),
            usuarioId: req.usuario?.id || null,
            proveedor: req.body?.proveedor || null,
            numeroFactura: req.body?.numero_factura || req.body?.numeroFactura || null,
            fechaCompra: req.body?.fecha_compra || req.body?.fechaCompra || null,
            notas: req.body?.notas || null,
            items: req.body?.items
        });
        return res.status(201).json({ mensaje: 'Factura de compra registrada; inventario aumentado', data });
    } catch (error) {
        const status = /producto|cantidad|precio|válid|valid/i.test(error.message) ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo registrar la factura de compra' });
    }
});

router.get('/', soloAdminCompra, async (req, res) => {
    try {
        const data = await FacturaCompra.listar(empresaObjetivo(req, req.query));
        return res.json({ data });
    } catch { return res.status(500).json({ mensaje: 'No se pudieron cargar las facturas de compra' }); }
});

router.get('/:id', soloAdminCompra, async (req, res) => {
    try {
        const data = await FacturaCompra.getById(req.params.id, empresaObjetivo(req, req.query));
        return data ? res.json(data) : res.status(404).json({ mensaje: 'Factura de compra no encontrada' });
    } catch { return res.status(500).json({ mensaje: 'No se pudo cargar la factura de compra' }); }
});

module.exports = router;
