const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');
const { ajustarInventario, ajustarInventarioMasivo } = require('../services/inventario.service');

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule('ajuste_inventario'));

/* DESARROLLADOR TOTAL: puede ajustar inventario de otra empresa indicando
   empresa_id (query/body). El resto queda acotado a su empresa. */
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

/* AJUSTE DE INVENTARIO: aumentar o descontar N unidades de un producto especifico.
   body: { producto_id, delta }  (delta entero != 0; positivo aumenta, negativo descuenta)
   o    { producto_id, cantidad, tipo: 'AUMENTAR'|'DESCONTAR' } + motivo opcional. */
router.post('/ajuste', requirePermission('INVENTARIO_AJUSTAR'), async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        const productoId = Number(req.body?.producto_id ?? req.body?.productoId);
        let delta = req.body?.delta;
        if (delta == null) {
            const cantidad = Math.abs(Math.trunc(Number(req.body?.cantidad || 0)));
            const tipo = String(req.body?.tipo || 'AUMENTAR').toUpperCase();
            delta = tipo.startsWith('DESC') || tipo.startsWith('REST') || tipo.startsWith('SALIDA') ? -cantidad : cantidad;
        }
        delta = Math.trunc(Number(delta));
        if (!Number.isInteger(productoId) || productoId <= 0) return res.status(400).json({ mensaje: 'producto_id inv?lido' });
        if (!Number.isInteger(delta) || delta === 0) return res.status(400).json({ mensaje: 'La cantidad de ajuste debe ser un entero distinto de 0' });

        const data = await ajustarInventario({
            empresaId, productoId, delta,
            motivo: req.body?.motivo || req.body?.notas || null,
            usuarioId: req.usuario?.id || null
        });
        return res.status(200).json({ mensaje: `Ajuste aplicado; stock ${data.stockAnterior} -> ${data.stockNuevo}`, data });
    } catch (error) {
        const status = /stock|producto|cantidad|inv[?a]lid|invalid/i.test(error.message) ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo ajustar el inventario' });
    }
});


/* AJUSTE MASIVO: varios productos en una sola transacci?n. */
router.post('/ajuste-masivo', requirePermission('INVENTARIO_AJUSTAR'), async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        if (!items.length) return res.status(400).json({ mensaje: 'Debes enviar al menos un producto para ajustar' });

        const normalizados = items.map((item) => {
            const productoId = Number(item?.producto_id ?? item?.productoId);
            let delta = item?.delta;
            if (delta == null) {
                const cantidad = Math.abs(Math.trunc(Number(item?.cantidad || 0)));
                const tipo = String(item?.tipo || 'AUMENTAR').toUpperCase();
                delta = tipo.startsWith('DESC') || tipo.startsWith('REST') || tipo.startsWith('SALIDA') ? -cantidad : cantidad;
            }
            delta = Math.trunc(Number(delta));
            if (!Number.isInteger(productoId) || productoId <= 0) throw new Error('Hay un producto inv?lido en la lista');
            if (!Number.isInteger(delta) || delta === 0) throw new Error('Cada ajuste debe tener una cantidad distinta de 0');
            return { producto_id: productoId, delta, motivo: item?.motivo ?? req.body?.motivo ?? null };
        });

        const data = await ajustarInventarioMasivo({
            empresaId,
            items: normalizados,
            motivo: req.body?.motivo || req.body?.notas || null,
            usuarioId: req.usuario?.id || null
        });
        return res.status(200).json({ mensaje: `Ajuste aplicado a ${data.aplicados} producto(s)`, data });
    } catch (error) {
        const status = /stock|producto|cantidad|inv[?a]lid|invalid|al menos/i.test(error.message) ? 400 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo ajustar el inventario' });
    }
});

module.exports = router;
