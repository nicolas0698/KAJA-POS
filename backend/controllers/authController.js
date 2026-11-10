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
        const { password } = req.body || {};
        if (!password || String(password).length < 8) {
            return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 8 caracteres' });
        }

        const changed = await authService.changePassword(req.usuario.id, String(password));
        if (!changed) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        return res.status(200).json({ mensaje: 'Contraseña actualizada correctamente' });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudo actualizar la contraseña' });
    }
};

module.exports = { login, companyLogin, me, changePassword };
