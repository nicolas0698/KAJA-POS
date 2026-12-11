const express = require('express');
const controller = require('../controllers/reporte.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');

const router = express.Router();
router.use(authMiddleware, requireEmpresa, requireModule('dashboard'), requirePermission('REPORTE_VER'));
router.get('/dashboard', controller.dashboard);
router.get('/inventario', controller.inventario);
router.get('/resumen-dia', controller.resumenDia);

module.exports = router;
