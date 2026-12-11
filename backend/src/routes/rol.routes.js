const express = require('express');
const controller = require('../controllers/rol.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');
const { soloDesarrollador } = require('../middlewares/permisoMiddleware');

const router = express.Router();
router.use(authMiddleware, requireModule('roles'));
/* Los roles son tablas GLOBALES (compartidas por todas las empresas):
   si un administrador pudiera reescribirlos, cambiaria permisos de TODOS
   los clientes. Solo el desarrollador los edita (1.7). */
router.get('/', requirePermission('USUARIO_VER'), controller.listar);
router.put('/:id', requirePermission('USUARIO_EDITAR'), soloDesarrollador, controller.actualizar);

module.exports = router;
