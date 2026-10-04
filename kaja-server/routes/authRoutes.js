const express = require('express');
const { login, companyLogin, me, changePassword } = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');

const router = express.Router();

/* IMPORTANTE: NO existe registro publico.
   Las empresas las crea un DESARROLLADOR desde el panel interno, no desde el login.
   Ver rutas/empresa.routes.js (POST /api/empresas exige rol privilegiado). */

/* LOGIN DE USUARIO CON JWT */
router.post('/login', login);

/* VALIDACION DE EMPRESA POR NIT (paso previo opcional del login) */
router.post('/company-login', companyLogin);

/* SESION ACTIVA Y CAMBIO DE CONTRASENA PROPIA */
router.get('/me', authMiddleware, me);
router.patch('/password', authMiddleware, changePassword);

module.exports = router;
