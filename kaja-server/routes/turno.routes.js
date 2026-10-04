const express = require('express');
const controller = require('../controllers/turno.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');

const router = express.Router();
router.use(authMiddleware, requireEmpresa);
router.get('/', requirePermission('TURNO_GESTIONAR'), controller.listar);
router.post('/', requirePermission('TURNO_GESTIONAR'), controller.crear);
router.patch('/:id/estado', requirePermission('TURNO_GESTIONAR'), controller.cambiarEstado);
router.delete('/:id', requirePermission('TURNO_GESTIONAR'), controller.eliminar);

module.exports = router;