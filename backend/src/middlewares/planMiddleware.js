/* ==========================================================
   requirePlan('PRO')  -  CONTROL DE ACCESO POR PLAN (fase 3)
   ----------------------------------------------------------
   Se aplica ADEMÁS de authMiddleware + requirePermission:
   el permiso dice si el rol puede usar la función, el plan dice
   si la empresa la tiene contratada.

   Respuesta 403 con codigo para que el frontend pueda distinguir
   "no tienes permiso" de "tu plan no incluye esto".
   ========================================================== */
const PlanService = require('../services/plan.service');

const ROLES_CON_ACCESO_TOTAL = ['DESARROLLADOR', 'DEVELOPER'];

const requirePlan = (planRequerido = 'PRO') => {
    return async (req, res, next) => {
        const rol = String(req.usuario?.rol || '').toUpperCase();
        /* El desarrollador siempre puede verlo (y probarlo). */
        if (ROLES_CON_ACCESO_TOTAL.includes(rol)) return next();

        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) {
            return res.status(403).json({
                codigo: 'EMPRESA_REQUERIDA',
                mensaje: 'Tu usuario no tiene una empresa asociada'
            });
        }

        try {
            const plan = await PlanService.obtenerPlan(empresaId);
            if (!plan) {
                return res.status(403).json({
                    codigo: 'EMPRESA_NO_ENCONTRADA',
                    mensaje: 'No se pudo leer el plan de tu empresa'
                });
            }

            if (plan.plan !== String(planRequerido).toUpperCase()) {
                return res.status(403).json({
                    codigo: 'PLAN_REQUIERE_PRO',
                    mensaje: 'Esta funcion esta disponible solo en el plan PRO',
                    plan: plan.plan,
                    plan_vencido: plan.plan_vencido
                });
            }

            req.planEmpresa = plan;
            return next();
        } catch (error) {
            console.error('[plan] no se pudo verificar el plan:', error.message || error);
            return res.status(500).json({ codigo: 'PLAN_NO_VERIFICADO', mensaje: 'No se pudo verificar el plan de la empresa' });
        }
    };
};

module.exports = requirePlan;
