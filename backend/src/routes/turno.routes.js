const express = require('express');
const controller = require('../controllers/turno.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requirePlan = require('../middlewares/planMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');

/* Rutas de turnos.
   GET    /api/turnos                 Lista por rango de fechas
   POST   /api/turnos                 Crea un turno puntual
   PUT    /api/turnos/:id             Edita hora_inicio, hora_fin y notas
   PATCH  /api/turnos/:id/estado      Cambia el estado (PROGRAMADO/EN_CURSO/CERRADO)
   DELETE /api/turnos/:id             Elimina un turno
   POST   /api/turnos/asignar         Guarda la rejilla completa (estilo Excel)
   GET    /api/turnos/empleados       Empleados activos que se pueden asignar
   El permiso TURNO_GESTIONAR lo tienen ADMINISTRADOR, DESARROLLADOR, EDITOR y CAJERO.
   ADEMÁS, TODO el módulo exige plan PRO de la empresa (fase 3): el permiso
   decide si el rol puede, el plan decide si la empresa lo tiene contratado. */
const router = express.Router();
router.use(authMiddleware, requireEmpresa, requirePlan('PRO'), requireModule('turnos'));
router.get('/', requirePermission('TURNO_GESTIONAR'), controller.listar);
router.post('/', requirePermission('TURNO_GESTIONAR'), controller.crear);
router.put('/:id', requirePermission('TURNO_GESTIONAR'), controller.actualizar);
router.patch('/:id/estado', requirePermission('TURNO_GESTIONAR'), controller.cambiarEstado);
router.delete('/:id', requirePermission('TURNO_GESTIONAR'), controller.eliminar);
router.post('/asignar', requirePermission('TURNO_GESTIONAR'), controller.asignar);
router.get('/empleados', requirePermission('TURNO_GESTIONAR'), controller.listarEmpleados);

module.exports = router;