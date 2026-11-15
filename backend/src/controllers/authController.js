const authService = require('../services/authService');
const PlanService = require('../services/plan.service');

const login = async (req, res) => {
    try {
        const { usuario, password } = req.body || {};
        if (!usuario || !password) {
            return res.status(400).json({ mensaje: 'Usuario y contraseña son obligatorios' });
        }

        const session = await authService.login(String(usuario).trim(), String(password));
        return res.status(200).json({ mensaje: 'Login exitoso', ...session });
    } catch (error) {
        const message = error?.message || 'Credenciales inválidas';
        const status = message === 'El usuario está desactivado' || message === 'La empresa está desactivada' ? 403 : 401;
        return res.status(status).json({ mensaje: message });
    }
};

const companyLogin = async (req, res) => {
    try {
        const { nit, password } = req.body || {};
        if (!nit || !password) {
            return res.status(400).json({ mensaje: 'NIT y contraseña son obligatorios' });
        }

        const empresa = await authService.validateCompany(String(nit).trim(), String(password));
        return res.status(200).json({ mensaje: 'Empresa autenticada', empresa });
    } catch (error) {
        return res.status(401).json({ mensaje: error.message || 'Credenciales de empresa incorrectas' });
    }
};

/* NOTA: no existe "register" publico a proposito.
   El alta de empresas la hace un DESARROLLADOR desde POST /api/empresas,
   que guarda la empresa Y su administrador en la base de datos (services/empresa.service.js). */

/* Devuelve el payload del token + el PLAN ACTUAL de la empresa.
   El plan no viaja en el JWT (vive 8 h y no se podria revocar): se lee aqui. */
const me = async (req, res) => {
    try {
        const plan = req.usuario?.empresa_id
            ? await PlanService.obtenerPlan(req.usuario.empresa_id)
            : null;
        return res.status(200).json({ usuario: req.usuario, plan });
    } catch (error) {
        console.error('[auth/me] no se pudo leer el plan:', error.message || error);
        return res.status(200).json({ usuario: req.usuario, plan: null });
    }
};

const changePassword = async (req, res) => {
    try {
        const { password, password_actual } = req.body || {};
        if (!password || String(password).length < 8) {
            return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 8 caracteres' });
        }
        if (!password_actual) {
            return res.status(400).json({ mensaje: 'Debes indicar tu contraseña actual' });
        }

        const resultado = await authService.changePassword(
            req.usuario.id,
            String(password),
            String(password_actual)
        );
        if (!resultado.ok) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        return res.status(200).json({ mensaje: 'Contraseña actualizada correctamente' });
    } catch (error) {
        const status = Number(error.status) || 500;
        if (status < 500) return res.status(status).json({ mensaje: error.message });
        return res.status(500).json({ mensaje: 'No se pudo actualizar la contraseña' });
    }
};

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

/* OLVIDE MI CONTRASENA: genera un token de un solo uso (1 h) y lo
   devuelve en desarrollo; en produccion se enviaria por correo. */
const forgotPassword = async (req, res) => {
  try {
    const { usuario } = req.body || {};
    if (!usuario) return res.status(400).json({ mensaje: 'Usuario requerido' });
    const conexion = require('../config/conexion');
    /* P1.5: limpieza de tokens vencidos en cada peticion (barata; el job
       dedicado queda para P2). */
    await conexion.query('DELETE FROM password_resets WHERE expira_en < now()').catch(() => {});
    const [rows] = await conexion.query('SELECT id, empresa_id FROM usuarios WHERE usuario = ? LIMIT 1', [String(usuario).trim()]);
    // Respuesta generica para no filtrar existencia de usuarios
    if (!rows.length) return res.json({ mensaje: 'Si el usuario existe, recibira instrucciones.' });
    const user = rows[0];
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const expira = new Date(Date.now() + 60 * 60 * 1000);
    await conexion.query(
      `INSERT INTO password_resets (usuario_id, empresa_id, token_hash, expira_en) VALUES (?, ?, ?, ?)`,
      [user.id, user.empresa_id, hash, expira.toISOString()]
    );
    /* P1.5: el token NUNCA viaja en la respuesta HTTP (ni en desarrollo):
       exponerlo en la respuesta permitia resetear la clave de cualquiera
       que pudiera llamar al endpoint. Queda solo en el log del servidor
       para pruebas manuales; el envio por correo real es item P2. */
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[forgot-password] token para ${String(usuario).trim()}: ${token}`);
    } else {
      console.warn('[forgot-password] entrega por correo no implementada (P2): el token no se puede enviar al usuario');
    }
    return res.json({ mensaje: 'Si el usuario existe, recibira instrucciones.' });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo procesar la solicitud' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password || String(password).length < 8) {
      return res.status(400).json({ mensaje: 'Token y contrasena (min 8) requeridos' });
    }
    const conexion = require('../config/conexion');
    const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const [rows] = await conexion.query(
      `SELECT id, usuario_id FROM password_resets
       WHERE token_hash = ? AND usado = 0 AND expira_en > now() LIMIT 1`,
      [hash]
    );
    if (!rows.length) return res.status(400).json({ mensaje: 'Token invalido o expirado' });
    const reset = rows[0];
    const passwordHash = await bcrypt.hash(String(password), 12);
    await conexion.query('UPDATE usuarios SET password = ? WHERE id = ?', [passwordHash, reset.usuario_id]);
    await conexion.query('UPDATE password_resets SET usado = 1 WHERE id = ?', [reset.id]);
    return res.json({ mensaje: 'Contrasena actualizada correctamente' });
  } catch (error) {
    return res.status(500).json({ mensaje: 'No se pudo restablecer la contrasena' });
  }
};

module.exports = { login, companyLogin, me, changePassword, forgotPassword, resetPassword };
