/* =========================================================================
   REQUEST ID  -  trazabilidad por peticion.
   Se asigna en el middleware y se propaga en el header de respuesta y en
   los logs estructurados.
   ========================================================================= */
const { randomUUID } = require('node:crypto');

const requestId = (req, res, next) => {
  const id = req.headers['x-request-id'] || randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};

module.exports = { requestId };
