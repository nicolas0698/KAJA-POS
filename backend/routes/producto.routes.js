const express = require('express');
const multer = require('multer');
const {
    obtenerProductos,
    crearProducto,
    actualizarProducto,
    eliminarProducto,
    importarInventario,
    descargarPlantilla,
    scannerCodigo
} = require('../controllers/producto.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');

const storage = multer.memoryStorage();
const upload = multer({ storage: storage, limits: { fileSize: 10 * 1024 * 1024 } }); /* 10 MB */

/* 5.6: router.use(upload.single('archivo')); */ /* Descomentar para activar multer */ 

const router = express.Router();

router.use(authMiddleware);

/* IMPORTACION Y PLANTILLA van ANTES de "/:id" para que Express no los
   interprete como un id de producto. Accesibles a cualquier usuario autenticado
   del panel (la ruta ya esta protegida por authMiddleware). */
router.get('/plantilla', descargarPlantilla);
router.post('/importar', upload.single('archivo'), importarInventario);

router.get('/', requirePermission('PRODUCTO_VER'), obtenerProductos);
router.post('/', requirePermission('PRODUCTO_CREAR'), crearProducto);
router.put('/:id', requirePermission('PRODUCTO_EDITAR'), actualizarProducto);
router.delete('/:id', requirePermission('PRODUCTO_DESACTIVAR'), eliminarProducto);

/* LEIDOR DE CÓDIGO DE BARRAS */
router.post('/scanner', requirePermission('PRODUCTO_VER'), scannerCodigo);

module.exports = router;
