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

const storage = multer.memoryStorage();
const upload = multer({ storage: storage, limits: { fileSize: 10 * 1024 * 1024 } }); /* 10 MB */

const router = express.Router();

router.use(authMiddleware);

/* IMPORTACION Y PLANTILLA van ANTES de "/:id" para que Express no los
   interprete como un id de producto. Exigen permisos de edicion e empresa:
   antes quedaban al alcance de un CAJERO (escalada de privilegios) y sin
   company/empresa asociada (7). */
router.get('/plantilla', requireEmpresa, requirePermission('PRODUCTO_EDITAR'), descargarPlantilla);
router.post('/importar', requireEmpresa, requirePermission('PRODUCTO_EDITAR'), upload.single('archivo'), importarInventario);

router.get('/', requireEmpresa, requirePermission('PRODUCTO_VER'), obtenerProductos);
router.post('/', requirePermission('PRODUCTO_CREAR'), crearProducto);
/* Borrado masivo ANTES de "/:id" para que Express no lo confunda con un id. */
router.post('/eliminar-masivo', requireEmpresa, requirePermission('PRODUCTO_DESACTIVAR'), eliminarMasivo);
router.get('/:id/movimientos', requireEmpresa, requirePermission('PRODUCTO_VER'), movimientos);
router.put('/:id', requirePermission('PRODUCTO_EDITAR'), actualizarProducto);
router.delete('/:id', requirePermission('PRODUCTO_DESACTIVAR'), eliminarProducto);

/* LEIDOR DE CÓDIGO DE BARRAS */
router.post('/scanner', requirePermission('PRODUCTO_VER'), scannerCodigo);

module.exports = router;
