const authService = require('../services/auth.service');
const PlanService = require('../services/plan.service');

const login = async (req, res) => {
    try {
        const { usuario, password, mfa_code } = req.body || {};
        if (!usuario || !password) {
            return res.status(400).json({ mensaje: 'Usuario y contraseña son obligatorios' });
        }

        const session = await authService.login(String(usuario).trim(), String(password), mfa_code);
        return res.status(200).json({ mensaje: 'Login exitoso', ...session });
    } catch (error) {
        const message = error?.message || 'Credenciales inválidas';
        const status = Number(error.status) || 401;
        return res.status(status).json({
            mensaje: message,
            ...(error.codigo ? { codigo: error.codigo } : {})
        });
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
        if (/desactivada/i.test(error.message || '')) {
            return res.status(403).json({ mensaje: error.message });
        }
        return res.status(401).json({ mensaje: error.message || 'Credenciales de empresa incorrectas.' });
    }
};

/* NOTA: no existe "register" publico a proposito.
   El alta de empresas la hace un DESARROLLADOR desde POST /api/empresas,
   que guarda la empresa Y su administrador en la base de datos (services/empresa.service.js). */

/* Devuelve el payload del token + el PLAN ACTUAL de la empresa.
   El plan no viaja en el JWT (vive 8 h y no se podria revocar): se lee aqui. */
const me = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        const plan = empresaId ? await PlanService.obtenerPlan(empresaId) : null;
        let modulos = null;
        if (empresaId) {
            try {
                const conexion = require('../config/conexion');
                const [rows] = await conexion.query('SELECT modulos FROM empresas WHERE id = ? LIMIT 1', [empresaId]);
                modulos = rows[0]?.modulos ?? null;
            } catch (_e) { /* compat */ }
        }
        return res.status(200).json({ usuario: req.usuario, plan, modulos });
    } catch (error) {
        console.error('[auth/me] no se pudo leer el plan:', error.message || error);
        return res.status(200).json({ usuario: req.usuario, plan: null, modulos: null });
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
/* Envio de correo opcional: cualquier proveedor HTTP que acepte
   `{from,to,subject,text}` con Bearer (Resend, etc.). Sin EMAIL_API_URL el
   token queda solo en el log de desarrollo, nunca en la respuesta HTTP. */
const enviarCorreoReset = async (destino, token) => {
  const url = process.env.EMAIL_API_URL;
  if (!url || !destino) return false;
  const base = String(process.env.FRONTEND_URL || '').replace(/\/+$/, '');
  const enlace = `${base}/panel/?reset_token=${token}`;
  const respuesta = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.EMAIL_API_KEY ? { authorization: `Bearer ${process.env.EMAIL_API_KEY}` } : {})
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || 'KAJA <no-reply@kaja-app.com>',
      to: destino,
      subject: 'Restablece tu contraseña KAJA',
      text: `Usa este enlace para restablecer tu contraseña (vigencia 1 hora): ${enlace}\n\nSi no solicitaste este cambio, ignora este correo.`
    })
  });
  if (!respuesta.ok) throw new Error(`proveedor de correo respondio ${respuesta.status}`);
  return true;
};

const forgotPassword = async (req, res) => {
  try {
    const { usuario } = req.body || {};
    if (!usuario) return res.status(400).json({ mensaje: 'Usuario requerido' });
    const conexion = require('../config/conexion');
    /* P1.5: limpieza de tokens vencidos en cada peticion (barata; el job
       dedicado queda para P2). */
    await conexion.query('DELETE FROM password_resets WHERE expira_en < now()').catch(() => {});
    const [rows] = await conexion.query(
      'SELECT id, empresa_id, email FROM usuarios WHERE usuario = ? LIMIT 1',
      [String(usuario).trim()]
    );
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
    /* El token NUNCA viaja en la respuesta HTTP. Si hay proveedor de correo
       configurado se envia; si no, queda en el log de desarrollo. */
    try {
      const enviado = await enviarCorreoReset(user.email, token);
      if (!enviado && process.env.NODE_ENV !== 'production') {
        console.log(`[forgot-password] token para ${String(usuario).trim()}: ${token}`);
      }
    } catch (error) {
      console.error('[forgot-password] no se pudo enviar el correo:', error.message);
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

const mfaSetup = async (req, res) => {
    try {
        const data = await authService.mfaSetup(req.usuario.id);
        return res.json({ mensaje: 'Escanea el código y verifica para activar', ...data });
    } catch (error) {
        return res.status(500).json({ mensaje: error.message || 'No se pudo iniciar MFA' });
    }
};

const mfaVerify = async (req, res) => {
    try {
        const { code } = req.body || {};
        const data = await authService.mfaVerify(req.usuario.id, code);
        return res.json({ mensaje: 'MFA activado. Guarda los códigos de recuperación.', ...data });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'Código inválido' });
    }
};

const mfaDisable = async (req, res) => {
    try {
        const { code } = req.body || {};
        await authService.mfaDisable(req.usuario.id, code);
        return res.json({ mensaje: 'MFA desactivado' });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'Código inválido' });
    }
};

const mfaStatus = async (req, res) => {
    try {
        return res.json(await authService.mfaStatus(req.usuario.id));
    } catch (error) {
        return res.status(500).json({ mensaje: error.message || 'No se pudo consultar MFA' });
    }
};

module.exports = { login, companyLogin, me, changePassword, forgotPassword, resetPassword, mfaSetup, mfaVerify, mfaDisable, mfaStatus };
