const express = require('express');
const controller = require('../controllers/venta.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const { soloAdministrador } = require('../middlewares/permisoMiddleware');
const devolucionController = require('../controllers/devolucion.controller');

const router = express.Router();
router.use(authMiddleware, requireEmpresa);
router.post('/', requirePermission('VENTA_CREAR'), controller.crear);
router.get('/', requirePermission('VENTA_VER'), controller.listar);
router.get('/:id', requirePermission('VENTA_VER'), controller.obtener);
router.patch('/:id/anular', requirePermission('VENTA_ANULAR'), controller.anular);
router.get('/:id/devoluciones', requirePermission('VENTA_VER'), devolucionController.listar);
router.post('/:id/devolucion', requirePermission('VENTA_ANULAR'), devolucionController.crear);
/* P1.1: eliminar una factura es una accion administrativa (el CAJERO solo
   puede anular) y ya NO borra fisicamente: pasa a estado ANULADA con el
   stock devuelto y registro en auditoria. */
router.delete('/:id', soloAdministrador, controller.eliminar);
/* Borrado FISICO irreversible: SOLO facturas ya ANULADAS y solo admin.
   Distinto de DELETE /:id (anulacion logica). */
router.delete('/:id/purgar', soloAdministrador, controller.purgar);

module.exports = router;
