const express = require('express');
const { login, companyLogin, me, changePassword, forgotPassword, resetPassword } = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');
const { validate, z } = require('../middlewares/validate');

const router = express.Router();

const loginSchema = z.object({
  usuario: z.string().min(1).max(80),
  password: z.string().min(1).max(200)
});

const companyLoginSchema = z.object({
  nit: z.string().min(5).max(40),
  password: z.string().min(1).max(200)
});

const changePasswordSchema = z.object({
  password: z.string().min(8).max(200)
});

const forgotSchema = z.object({ usuario: z.string().min(1).max(80) });
const resetSchema = z.object({ token: z.string().min(10), password: z.string().min(8).max(200) });

/* IMPORTANTE: NO existe registro publico. */

/* LOGIN DE USUARIO CON JWT */
router.post('/login', validate({ body: loginSchema }), login);

/* VALIDACION DE EMPRESA POR NIT */
router.post('/company-login', validate({ body: companyLoginSchema }), companyLogin);

/* RECUPERACION DE CONTRASENA */
router.post('/forgot-password', validate({ body: forgotSchema }), forgotPassword);
router.post('/reset-password', validate({ body: resetSchema }), resetPassword);

/* SESION ACTIVA Y CAMBIO DE CONTRASENA PROPIA */
router.get('/me', authMiddleware, me);
router.patch('/password', authMiddleware, validate({ body: changePasswordSchema }), changePassword);

module.exports = router;