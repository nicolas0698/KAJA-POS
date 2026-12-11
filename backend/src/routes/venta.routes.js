const express = require('express');
const controller = require('../controllers/venta.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const { soloAdministrador } = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');
const devolucionController = require('../controllers/devolucion.controller');

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule(['ventas', 'reporte_facturas']));
router.post('/', requirePermission('VENTA_CREAR'), controller.crear);
router.get('/', requirePermission('VENTA_VER'), controller.listar);
router.get('/:id', requirePermission('VENTA_VER'), controller.obtener);
/* ANULAR FACTURAS: accion administrativa (P1.1 ampliado). El CAJERO ya no
   tiene `VENTA_ANULAR` (migracion 0029) y el rol se exige aqui mismo, sin
   depender de los permisos cacheados 8 h en el JWT. */
router.patch('/:id/anular', soloAdministrador, controller.anular);
router.get('/:id/devoluciones', requirePermission('VENTA_VER'), devolucionController.listar);
/* DEVOLUCION / NOTA CREDITO: sigue siendo del mostrador; el cajero la
   atiende con `VENTA_DEVOLUCION` (0029). `VENTA_ANULAR` se acepta como
   alternativa para sesiones/roles antiguos. */
router.post('/:id/devolucion', requirePermission('VENTA_DEVOLUCION', 'VENTA_ANULAR'), devolucionController.crear);
/* P1.1: eliminar una factura es una accion administrativa (solo
   ADMINISTRADOR + desarrollador) y ya NO borra fisicamente: pasa a estado
   ANULADA con el stock devuelto y registro en auditoria. */
router.delete('/:id', soloAdministrador, controller.eliminar);
/* Borrado FISICO irreversible: SOLO facturas ya ANULADAS y solo admin.
   Distinto de DELETE /:id (anulacion logica). */
router.delete('/:id/purgar', soloAdministrador, controller.purgar);

module.exports = router;
