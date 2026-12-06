const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const controller = require('../controllers/cierre.controller');

/* CIERRE DE CAJA DIARIO + ARQUEO.
   SOLO UN ADMINISTRADOR puede contar/cerrar el dia (CAJERO -> 403).
   Reusa el patron `soloAdminCompra`; ADMINISTRADOR + DESARROLLADOR/DEVELOPER.
   NO se borra nada; se registra en cierres_caja sin tocar ventas/inventario. */
const soloAdminCierre = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (!['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'].includes(rol)) {
        return res.status(403).json({ mensaje: 'Solo un administrador puede hacer el arqueo/cierre de caja' });
    }
    return next();
};

const router = express.Router();
router.use(authMiddleware, requireEmpresa);

router.get('/', requirePermission('VENTA_VER'), controller.listar);
router.get('/arqueo', requirePermission('VENTA_VER'), controller.arqueoPreview);
router.post('/arqueo', soloAdminCierre, controller.guardarArqueo);
router.post('/', soloAdminCierre, controller.crear);
/* Historial: detalle de un cierre + ventas discriminadas (después de /arqueo). */
router.get('/:id/ventas', requirePermission('VENTA_VER'), controller.detalleVentas);
router.get('/:id', requirePermission('VENTA_VER'), controller.detalle);

module.exports = router;
