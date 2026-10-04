const express = require('express');
const {
    obtenerProductos,
    obtenerProductoPorId,
    crearProducto,
    actualizarProducto,
    eliminarProducto,
    importarInventario,
    descargarPlantilla
} = require('../controllers/producto.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');

const router = express.Router();

router.use(authMiddleware);

/* IMPORTACION Y PLANTILLA van ANTES de "/:id" para que Express no los
   interprete como un id de producto. */
router.get('/plantilla', requirePermission('PRODUCTO_VER'), descargarPlantilla);
router.post('/importar', requirePermission('PRODUCTO_CREAR'), importarInventario);

router.get('/', requirePermission('PRODUCTO_VER'), obtenerProductos);
router.get('/:id', requirePermission('PRODUCTO_VER'), obtenerProductoPorId);
router.post('/', requirePermission('PRODUCTO_CREAR'), crearProducto);
router.put('/:id', requirePermission('PRODUCTO_EDITAR'), actualizarProducto);
router.delete('/:id', requirePermission('PRODUCTO_DESACTIVAR'), eliminarProducto);

module.exports = router;
