const express = require('express');
const multer = require('multer');
const {
    obtenerProductos,
    crearProducto,
    actualizarProducto,
    movimientos,
    eliminarProducto,
    eliminarMasivo,
    importarInventario,
    descargarPlantilla,
    scannerCodigo
} = require('../controllers/producto.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const requireModule = require('../middlewares/moduleMiddleware');

const storage = multer.memoryStorage();
const upload = multer({ storage: storage, limits: { fileSize: 10 * 1024 * 1024 } }); /* 10 MB */

const router = express.Router();

router.use(authMiddleware);

/* IMPORTACION Y PLANTILLA van ANTES de "/:id" para que Express no los
   interprete como un id de producto. Exigen permisos de edicion e empresa:
   antes quedaban al alcance de un CAJERO (escalada de privilegios) y sin
   company/empresa asociada (7). */
router.get('/plantilla', requireEmpresa, requireModule('inventario'), requirePermission('PRODUCTO_EDITAR'), descargarPlantilla);
router.post('/importar', requireEmpresa, requireModule('inventario'), requirePermission('PRODUCTO_EDITAR'), upload.single('archivo'), importarInventario);

router.get('/', requireEmpresa, requireModule(['inventario', 'ventas', 'mesas', 'compras']), requirePermission('PRODUCTO_VER'), obtenerProductos);
router.post('/', requireModule('inventario'), requirePermission('PRODUCTO_CREAR'), crearProducto);
/* Borrado masivo ANTES de "/:id" para que Express no lo confunda con un id. */
router.post('/eliminar-masivo', requireEmpresa, requireModule('inventario'), requirePermission('PRODUCTO_DESACTIVAR'), eliminarMasivo);
router.get('/:id/movimientos', requireEmpresa, requireModule('inventario'), requirePermission('PRODUCTO_VER'), movimientos);
router.put('/:id', requireModule('inventario'), requirePermission('PRODUCTO_EDITAR'), actualizarProducto);
router.delete('/:id', requireModule('inventario'), requirePermission('PRODUCTO_DESACTIVAR'), eliminarProducto);

/* LECTOR DE CODIGO DE BARRAS (usado por POS/ventas) */
router.post('/scanner', requireModule(['inventario', 'ventas', 'mesas']), requirePermission('PRODUCTO_VER'), scannerCodigo);

module.exports = router;
