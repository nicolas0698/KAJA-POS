const express = require('express');
const rateLimit = require('express-rate-limit');
const { login, companyLogin, me, changePassword, forgotPassword, resetPassword, mfaSetup, mfaVerify, mfaDisable, mfaStatus } = require('../controllers/auth.controller');
const authMiddleware = require('../middlewares/authMiddleware');
const { validate, z } = require('../middlewares/validate');

const router = express.Router();

/* Fuerza bruta SOLO sobre los endpoints publicos de credenciales.
   Antes el cubo cubria TODO /api/auth y bloqueaba a usuarios legitimos
   autenticados (/me, /password) tras compartir IP en una oficina. */
const limitadorCredenciales = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { mensaje: 'Demasiados intentos. Intenta de nuevo en unos minutos.' }
});

const loginSchema = z.object({
  usuario: z.string().min(1).max(80),
  password: z.string().min(1).max(200),
  mfa_code: z.string().min(6).max(20).optional()
});

const mfaCodeSchema = z.object({
  code: z.string().min(6).max(20)
});

const companyLoginSchema = z.object({
  nit: z.string().min(5).max(40),
  password: z.string().min(1).max(200)
});

const changePasswordSchema = z.object({
  password: z.string().min(8).max(200),
  password_actual: z.string().min(1).max(200)
});

const forgotSchema = z.object({ usuario: z.string().min(1).max(80) });
const resetSchema = z.object({ token: z.string().min(10), password: z.string().min(8).max(200) });

/* IMPORTANTE: NO existe registro publico. */

/* LOGIN DE USUARIO CON JWT */
router.post('/login', limitadorCredenciales, validate({ body: loginSchema }), login);

/* VALIDACION DE EMPRESA POR NIT */
router.post('/company-login', limitadorCredenciales, validate({ body: companyLoginSchema }), companyLogin);

/* RECUPERACION DE CONTRASENA */
router.post('/forgot-password', limitadorCredenciales, validate({ body: forgotSchema }), forgotPassword);
router.post('/reset-password', limitadorCredenciales, validate({ body: resetSchema }), resetPassword);

/* SESION ACTIVA Y CAMBIO DE CONTRASENA PROPIA */
router.get('/me', authMiddleware, me);
router.patch('/password', authMiddleware, validate({ body: changePasswordSchema }), changePassword);

/* MFA TOTP */
router.get('/mfa/status', authMiddleware, mfaStatus);
router.post('/mfa/setup', authMiddleware, mfaSetup);
router.post('/mfa/verify', authMiddleware, validate({ body: mfaCodeSchema }), mfaVerify);
router.post('/mfa/disable', authMiddleware, validate({ body: mfaCodeSchema }), mfaDisable);

module.exports = router;