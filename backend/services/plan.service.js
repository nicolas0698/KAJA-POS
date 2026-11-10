/* ==========================================================
   PLAN COMERCIAL DE LA EMPRESA (fase 3 — plan PRO)
   ----------------------------------------------------------
   Lee empresas.plan / plan_vence / limite_usuarios.
   El plan NO se guarda en el JWT (el token vive 8 h y no se
   podria revocar): se consulta por peticion desde el middleware.
   ========================================================== */
const conexion = require('../config/conexion');

/* Limite maximo del plan FREE configurable por entorno. */
const LIMITE_FREE = Math.max(1, Number(process.env.PLAN_FREE_MAX_USUARIOS || 3));

const esFechaPasada = (valor) => {
    if (!valor) return false;
    const fecha = new Date(`${String(valor).slice(0, 10)}T23:59:59`);
    return Number.isNaN(fecha.getTime()) ? false : fecha.getTime() < Date.now();
};

/* Devuelve el estado de plan de una empresa (null si no existe). */
const obtenerPlan = async (empresaId) => {
    if (!empresaId) return null;

    const [rows] = await conexion.query(
        `SELECT id, plan, plan_vence, limite_usuarios
         FROM empresas WHERE id = ? LIMIT 1`,
        [empresaId]
    );
    const empresa = rows[0];
    if (!empresa) return null;

    const nominal = String(empresa.plan || 'FREE').toUpperCase() === 'PRO' ? 'PRO' : 'FREE';
    const vencido = nominal === 'PRO' && esFechaPasada(empresa.plan_vence);
    const efectivo = vencido ? 'FREE' : nominal;

    const limiteConfigurado = Number(empresa.limite_usuarios) > 0
        ? Number(empresa.limite_usuarios)
        : LIMITE_FREE;

    return {
        empresa_id: empresa.id,
        plan: efectivo,
        plan_nominal: nominal,
        plan_vence: empresa.plan_vence || null,
        plan_vencido: vencido,
        /* En FREE nunca se supera el limite del entorno aunque la columna
           tenga un valor mayor configurado. */
        limite_usuarios: efectivo === 'PRO' ? limiteConfigurado : Math.min(limiteConfigurado, LIMITE_FREE)
    };
};

/* Usuarios que cuentan para el limite: activos de la empresa. */
const contarUsuarios = async (empresaId) => {
    const [rows] = await conexion.query(
        'SELECT COUNT(*) AS total FROM usuarios WHERE empresa_id = ? AND activo = 1',
        [empresaId]
    );
    return Number(rows[0]?.total || 0);
};

module.exports = { obtenerPlan, contarUsuarios, LIMITE_FREE };
