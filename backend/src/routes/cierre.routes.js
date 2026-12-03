const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const controller = require('../controllers/cierre.controller');

const router = express.Router();
router.use(authMiddleware, requireEmpresa);

router.get('/', requirePermission('VENTA_VER'), controller.listar);
router.get('/arqueo', requirePermission('VENTA_VER'), controller.arqueoPreview);
router.post('/arqueo', requirePermission('VENTA_VER'), controller.guardarArqueo);
router.post('/', requirePermission('VENTA_VER'), controller.crear);

module.exports = router;
