const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');
const controller = require('../controllers/cierre.controller');

/* CIERRE DE CAJA DIARIO + ARQUEO.
   - CIERRE DIARIO (`POST /`, tipo='CIERRE'): CAJERO + ADMINISTRADOR (+ dev).
   - ARQUEO (`POST /arqueo`, tipo='ARQUEO'): SOLO ADMINISTRADOR (+ dev).
   - ELIMINAR cierre/arqueo (`DELETE /:id`): SOLO ADMINISTRADOR (+ dev); CAJERO -> 403.
     No borra `ventas`; `cierre_ventas` CASCADE; AUDITORÍA `CIERRE_ELIMINADO`.
   - VER (`GET`): VENTA_VER (CAJERO puede ver ventas y cierres).
   Nada se borra desde el cajero; se registra en cierres_caja sin tocar ventas/inventario. */
const ROLES_ADMIN = ['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'];

const soloAdmin = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (!ROLES_ADMIN.includes(rol)) {
        return res.status(403).json({ mensaje: 'Solo un administrador puede hacer esta acción' });
    }
    return next();
};

/* Cajero + admin pueden hacer el cierre diario; no arqueo, no borrado. */
const puedeCerrarCaja = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (![...ROLES_ADMIN, 'CAJERO'].includes(rol)) {
        return res.status(403).json({ mensaje: 'No tienes permiso para hacer el cierre diario' });
    }
    return next();
};

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule('cierres_caja'));

router.get('/', requirePermission('VENTA_VER'), controller.listar);
router.get('/arqueo', requirePermission('VENTA_VER'), controller.arqueoPreview);
router.post('/arqueo', soloAdmin, controller.guardarArqueo);
router.post('/', puedeCerrarCaja, controller.crear);
/* Historial: detalle de un cierre + ventas discriminadas (después de /arqueo). */
router.get('/:id/ventas/:ventaId/items', requirePermission('VENTA_VER'), controller.detalleItems);
router.get('/:id/ventas', requirePermission('VENTA_VER'), controller.detalleVentas);
router.get('/:id', requirePermission('VENTA_VER'), controller.detalle);
/* ELIMINAR (admin): cierre diario o arqueo; NO cajero; auditoría. */
router.delete('/:id', soloAdmin, requirePermission('VENTA_VER'), controller.eliminar);

module.exports = router;
/* Exportados para tests y reutilización. */
module.exports.soloAdmin = soloAdmin;
module.exports.puedeCerrarCaja = puedeCerrarCaja;
