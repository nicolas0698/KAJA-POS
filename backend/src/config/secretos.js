/* =========================================================================
   SECRETOS DEL BACKEND
   -------------------------------------------------------------------------
   `config/env.js` ya valida las variables obligatorias y falla al arrancar
   en produccion si falta JWT_SECRET. Este modulo mantiene los nombres que
   usaba el backend legacy (`config/secretos.js`) para no tocar auth.service,
   authMiddleware ni el resto de archivos portados.
   ========================================================================= */
const env = require('./env');

module.exports = {
  JWT_SECRET: env.jwtSecret,
  JWT_EXPIRES_IN: env.jwtExpiresIn
};
