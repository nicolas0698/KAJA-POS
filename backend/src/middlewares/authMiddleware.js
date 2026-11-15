const jwt = require('jsonwebtoken');
const conexion = require('../config/conexion');

/* El secreto se valida una sola vez en config/secretos.js (falla al arrancar
   en produccion si sigue con el valor de ejemplo). */
const { JWT_SECRET } = require('../config/secretos');

/* Revalida el estado del usuario y de su empresa contra la BD en cada request.
   Sin esto, desactivar un usuario/empresa o suspender la cuenta no surte
   efecto hasta que expire el JWT (8 h): el claim sigue siendo valido. */
const verificarEstadoSesion = async (payload) => {
    const id = Number(payload?.id);
    if (!Number.isFinite(id) || id <= 0) return false;
    const [rows] = await conexion.query(
        `SELECT u.activo AS usuario_activo, e.activo AS empresa_activa
         FROM usuarios u
         LEFT JOIN empresas e ON e.id = u.empresa_id
         WHERE u.id = ? LIMIT 1`,
        [id]
    );
    if (!rows.length) return false;
    if (Number(rows[0].usuario_activo) !== 1) return false;
    /* Los usuarios sin empresa (desarrollador de plataforma) no se afectan
       por el estado de ninguna empresa. */
    if (payload.empresa_id && Number(rows[0].empresa_activa) === 0) return false;
    return true;
};

const authMiddleware = async (req, res, next) => {
    const authHeader = String(req.headers.authorization || '');
    const parts = authHeader.trim().split(' ');
    const scheme = parts[0];
    const token = parts.slice(1).join(' ');

    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ mensaje: 'Token requerido' });
    }

    let payload;
    try {
        payload = jwt.verify(token, JWT_SECRET);
    } catch (error) {
        return res.status(401).json({ mensaje: 'Token inválido o expirado' });
    }

    try {
        const sesionValida = await verificarEstadoSesion(payload);
        if (!sesionValida) {
            return res.status(401).json({ mensaje: 'Sesión no válida' });
        }
    } catch (error) {
        /* Si la BD no responde no se desloguea a nadie: se informa de
           indisponibilidad (fallo temporal), no de credenciales invalidas. */
        return res.status(503).json({ mensaje: 'Servicio temporalmente no disponible' });
    }

    req.usuario = payload;
    next();
};

module.exports = authMiddleware;
