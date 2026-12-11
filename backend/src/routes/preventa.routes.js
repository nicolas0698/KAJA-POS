const express = require('express');
const controller = require('../controllers/preventa.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule('mesas'));

/* Facturas de preventa por mesa (hasta 12 mesas por empresa). */
router.get('/mesas', requirePermission('PREVENTA_VER'), controller.listarMesas);
router.post('/mesas/:mesa/abrir', requirePermission('PREVENTA_CREAR'), controller.abrirMesa);
/* Renombrar mesa (mismo permiso que abrir/editar). */
router.patch('/mesas/:mesa', requirePermission('PREVENTA_CREAR'), controller.renombrarMesa);
router.get('/:id', requirePermission('PREVENTA_VER'), controller.obtener);
/* Abrir por body (mesa_numero) tambien soportado. */
router.post('/', requirePermission('PREVENTA_CREAR'), controller.abrirMesa);
/* Editar items/notas de una preventa ABIERTA (no toca stock). */
router.put('/:id', requirePermission('PREVENTA_CREAR'), controller.editar);
router.patch('/:id', requirePermission('PREVENTA_CREAR'), controller.editar);
/* Sub-cuentas por mesa: crear, eliminar vacía, cobrar y trasladar. */
router.post('/:id/cuentas', requirePermission('PREVENTA_CREAR'), controller.crearCuenta);
router.delete('/:id/cuentas/:cuenta', requirePermission('PREVENTA_CREAR'), controller.eliminarCuenta);
router.post('/:id/cuentas/:cuenta/cerrar', requirePermission('PREVENTA_CERRAR'), controller.cerrarCuenta);
router.post('/:id/cuentas/:cuenta/trasladar', requirePermission('PREVENTA_CREAR'), controller.trasladarCuenta);
/* Cerrar/cobrar: crea venta EMITIDA + descuenta stock una vez. */
router.post('/:id/cerrar', requirePermission('PREVENTA_CERRAR'), controller.cerrar);
/* Cancelar preventa sin tocar stock. */
router.post('/:id/cancelar', requirePermission('PREVENTA_CREAR'), controller.cancelar);

module.exports = router;
