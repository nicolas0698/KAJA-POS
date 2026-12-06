const express = require('express');
const rateLimit = require('express-rate-limit');
const { chat } = require('../controllers/chat.controller');

const router = express.Router();

router.post(
  '/',
  rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { mensaje: 'Demasiadas preguntas. Intenta de nuevo en un minuto.' } }),
  chat
);

module.exports = router;
