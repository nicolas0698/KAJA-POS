const express = require('express');
const controller = require('../controllers/empresa.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');

const soloDesarrollador = requirePermission.soloDesarrollador;
const gestionarEmpresa = requirePermission.gestionarEmpresa;

const router = express.Router();
router.use(authMiddleware);

/* Ver empresas: lo puede consultar cualquier usuario con EMPRESA_VER.
   Crear empresas nuevas: solo el desarrollador.
   Editar, activar/desactivar y eliminar UNA empresa concreta:
   el desarrollador sobre cualquiera; un administrador solo sobre la suya. */
router.get('/', requirePermission('EMPRESA_VER'), controller.listar);
router.post('/', soloDesarrollador, controller.crear);
router.get('/:id', requirePermission('EMPRESA_VER'), controller.obtener);
router.put('/:id', gestionarEmpresa, controller.actualizar);
router.patch('/:id/estado', gestionarEmpresa, controller.cambiarEstado);
router.delete('/:id', gestionarEmpresa, controller.eliminar);

module.exports = router;