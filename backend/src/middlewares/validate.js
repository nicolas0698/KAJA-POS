/* =========================================================================
   MIDDLEWARE DE VALIDACION CON ZOD
   Uso: router.post('/', validate({ body: Schema }), handler)
   ========================================================================= */
const { z } = require('zod');

const validate = (schemas = {}) => (req, res, next) => {
  try {
    if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
    if (schemas.query) req.query = schemas.query.parse(req.query ?? {});
    if (schemas.params) req.params = schemas.params.parse(req.params ?? {});
    next();
  } catch (error) {
    const detalles = (error?.issues || []).map((i) => ({
      campo: i.path.join('.'),
      mensaje: i.message
    }));
    return res.status(400).json({
      mensaje: 'Datos invalidos',
      codigo: 'VALIDACION_FALLIDA',
      detalles
    });
  }
};

module.exports = { validate, z };
