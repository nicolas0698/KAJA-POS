const UsuarioService = require('../services/usuario.service');
const PlanService = require('../services/plan.service');
const Auditoria = require('../services/auditoria.service');
const toBool = require('../utils/toBool');

const esDesarrollador = (req) =>
    ['DESARROLLADOR', 'DEVELOPER'].includes(String(req.usuario?.rol || '').toUpperCase());

/* DESARROLLADOR TOTAL (plataforma): puede operar usuarios de otra empresa
   indicando empresa_id (query/body). El resto queda acotado a su empresa. */
const empresaObjetivo = (req, fuente = {}) => {
    if (esDesarrollador(req)) {
        const raw = fuente.empresa_id ?? req.query?.empresa_id ?? req.body?.empresa_id;
        const id = Number(raw);
        if (Number.isFinite(id) && id > 0) return id;
    }
    return req.usuario.empresa_id;
};

/* Los roles de plataforma solo los asigna un desarrollador. Sin esta guarda,
   un administrador podria enviar rol=DESARROLLADOR y escalar privilegios. */
const ROLES_PLATAFORMA = new Set(['DESARROLLADOR', 'DEVELOPER']);
const esRolPlataforma = (rol) => ROLES_PLATAFORMA.has(String(rol || '').toUpperCase());

const rechazoRolPlataforma = (req, rol) => {
    if (!esDesarrollador(req) && esRolPlataforma(rol)) {
        return 'Solo el desarrollador puede asignar roles de plataforma';
    }
    return null;
};

const listar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await UsuarioService.listar(empresaId, req.query);
        return res.json({ data: result.rows, meta: { total: result.total, page: result.page, pageSize: result.pageSize, empresa_id: empresaId } });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudieron cargar los usuarios' }); }
};

/* LIMITE DE USUARIOS POR PLAN (fase 3): el alta se corta en el BACKEND
   con 403 LIMITE_USUARIOS. El desarrollador no tiene limite y puede crear
   usuarios (cajero/admin/inventario) en la empresa que indique. */
const crear = async (req, res) => {
    try {
        const esDev = esDesarrollador(req);
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar la empresa del usuario' });

        const rechazoRol = rechazoRolPlataforma(req, req.body?.rol);
        if (rechazoRol) return res.status(403).json({ mensaje: rechazoRol });

        if (!esDev) {
            const [plan, actuales] = await Promise.all([
                PlanService.obtenerPlan(empresaId),
                PlanService.contarUsuarios(empresaId)
            ]);
            const limite = plan?.limite_usuarios ?? 0;

            if (actuales >= limite) {
                return res.status(403).json({
                    codigo: 'LIMITE_USUARIOS',
                    mensaje: `Tu plan permite hasta ${limite} usuario(s) activos. Actualiza a PRO para agregar más.`,
                    limite,
                    actuales,
                    plan: plan?.plan || 'FREE'
                });
            }
        }

        const user = await UsuarioService.crear(empresaId, req.body || {});
        await Auditoria.registrar({
            empresaId,
            usuarioId: req.usuario?.id || null,
            accion: 'USUARIO_CREADO',
            detalle: `Usuario creado: ${user?.usuario || user?.id || 'desconocido'} (empresa ${empresaId}${esDev ? ', por desarrollador' : ''})`
        });
        return res.status(201).json({ mensaje: 'Usuario creado correctamente', data: user });
    } catch (error) {
        const status = /ya existe/i.test(error.message) ? 409 : 400;
        return res.status(status).json({ mensaje: error.message });
    }
};

const actualizar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        const actual = await UsuarioService.obtenerPorId(req.params.id, empresaId);
        if (!esDesarrollador(req) && actual && esRolPlataforma(actual.rol)) {
            return res.status(403).json({ mensaje: 'Solo el desarrollador puede modificar roles de plataforma' });
        }
        const rechazoRol = rechazoRolPlataforma(req, req.body?.rol);
        if (rechazoRol) return res.status(403).json({ mensaje: rechazoRol });

        const user = await UsuarioService.actualizar(empresaId, req.params.id, req.body || {});
        return res.json({ mensaje: 'Usuario actualizado correctamente', data: user });
    } catch (error) {
        const status = /ya existe/i.test(error.message) ? 409 : 400;
        return res.status(status).json({ mensaje: error.message });
    }
};

const cambiarEstado = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar la empresa del usuario' });

        const target = await UsuarioService.obtenerPorId(req.params.id, empresaId);
        if (!target) return res.status(404).json({ mensaje: 'Usuario no encontrado' });

        if (!esDesarrollador(req)) {
            if (Number(req.usuario?.id) === Number(req.params.id)) {
                return res.status(403).json({ mensaje: 'No puedes desactivarte a ti mismo' });
            }
            const rolTarget = String(target.rol || '').toUpperCase();
            if (rolTarget !== 'CAJERO') {
                return res.status(403).json({ mensaje: 'Solo puedes activar o desactivar cajeros de tu empresa' });
            }
        }

        await UsuarioService.cambiarEstado(req.params.id, empresaId, toBool(req.body?.activo));
        return res.json({ mensaje: 'Estado de usuario actualizado correctamente' });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudo actualizar el estado del usuario' }); }
};

const cambiarPassword = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        await UsuarioService.cambiarPassword(empresaId, req.params.id, req.body?.password);
        return res.json({ mensaje: 'Contraseña actualizada correctamente' });
    } catch (error) { return res.status(400).json({ mensaje: error.message }); }
};

const eliminar = async (req, res) => {
    try {
        if (!esDesarrollador(req)) {
            return res.status(403).json({ mensaje: 'Solo el desarrollador puede eliminar usuarios definitivamente' });
        }
        if (Number(req.usuario?.id) === Number(req.params.id)) {
            return res.status(400).json({ mensaje: 'No puedes eliminar tu propia sesión de desarrollador' });
        }
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar la empresa del usuario' });
        await UsuarioService.eliminar(empresaId, req.params.id);
        return res.json({ mensaje: 'Usuario eliminado definitivamente' });
    } catch (error) {
        if (error.notFound) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        if (error.inactiveRequired) return res.status(409).json({ mensaje: error.message });
        return res.status(500).json({ mensaje: 'No se pudo eliminar el usuario', detalle: error.message });
    }
};

module.exports = { listar, crear, actualizar, cambiarEstado, cambiarPassword, eliminar };
