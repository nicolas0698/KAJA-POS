const express = require('express');
const controller = require('../controllers/empresa.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');

const soloDesarrollador = requirePermission.soloDesarrollador;

const router = express.Router();
router.use(authMiddleware);

/* Ver empresas: lo puede consultar cualquier usuario con EMPRESA_VER.
   Crear, editar, activar/desactivar y eliminar: solo el desarrollador. */
router.get('/', requirePermission('EMPRESA_VER'), controller.listar);
router.post('/', soloDesarrollador, controller.crear);
router.get('/:id', requirePermission('EMPRESA_VER'), controller.obtener);
router.put('/:id', soloDesarrollador, controller.actualizar);
router.patch('/:id/estado', soloDesarrollador, controller.cambiarEstado);
router.delete('/:id', soloDesarrollador, controller.eliminar);

module.exports = router;
