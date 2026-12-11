const conexion = require('../config/conexion');
const { moduloHabilitado } = require('../utils/modulos');

const ROLES_CON_ACCESO_TOTAL = ['DESARROLLADOR', 'DEVELOPER'];

const requireModule = (modulo) => {
  const claves = Array.isArray(modulo) ? modulo : [modulo];
  return async (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (ROLES_CON_ACCESO_TOTAL.includes(rol)) return next();

    const empresaId = req.usuario?.empresa_id;
    if (!empresaId) return next(); // sin empresa, otros middlewares decidiran

    try {
      const [rows] = await conexion.query(
        'SELECT modulos FROM empresas WHERE id = ? LIMIT 1',
        [empresaId]
      );
      const modulos = rows[0]?.modulos ?? null;
      const habilitado = claves.some((clave) => moduloHabilitado(modulos, clave));
      if (habilitado) {
        req.modulosEmpresa = modulos;
        return next();
      }
      return res.status(403).json({
        codigo: 'MODULO_NO_HABILITADO',
        modulo: claves[0],
        mensaje: 'Este modulo no esta habilitado para tu empresa. Contacta al desarrollador.'
      });
    } catch (error) {
      const msg = String(error.message || '');
      // Compatibilidad si la migracion de modulos aun no se ejecuto.
      if (/modulos/i.test(msg) && /column|columna|does not exist/i.test(msg)) {
        return next();
      }
      console.error('[modulos] no se pudo verificar modulo:', error.message || error);
      return res.status(500).json({ codigo: 'MODULO_NO_VERIFICADO', mensaje: 'No se pudo verificar el acceso al modulo' });
    }
  };
};

module.exports = requireModule;
