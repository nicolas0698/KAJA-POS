const EmpresaService = require('../services/empresa.service');
const Auditoria = require('../services/auditoria.service');
const toBool = require('../utils/toBool');
const { normalizarModulos, MODULOS_DISPONIBLES } = require('../utils/modulos');

/* Aislamiento entre empresas (1.6): el desarrollador ve todas; cualquier
   otro rol solo ve la suya, aunque mande otro id en la ruta. */
const esDesarrollador = (req) =>
    ['DESARROLLADOR', 'DEVELOPER'].includes(String(req.usuario?.rol || '').toUpperCase());

const empresaVisible = (req) =>
    esDesarrollador(req) ? null : (req.usuario?.empresa_id || 0);

const listar = async (req, res) => {
    try {
        const filtro = empresaVisible(req);
        if (filtro === 0) return res.json([]);
        return res.json(await EmpresaService.listar(filtro));
    }
    catch (error) { return res.status(500).json({ mensaje: 'No se pudieron cargar las empresas' }); }
};

/* ALTA DE EMPRESAS: SOLO para el desarrollador.
   No hay registro publico en el login: el desarrollador crea la empresa
   y su usuario administrador desde aqui, y ambos quedan en MySQL. */
const crear = async (req, res) => {
    try {
        const rol = String(req.usuario?.rol || '').toUpperCase();
        const privilegiado = ['DESARROLLADOR', 'DEVELOPER'].includes(rol);
        if (!privilegiado) {
            return res.status(403).json({ mensaje: 'Solo el desarrollador puede crear empresas' });
        }

        const { empresa, administrador } = req.body || {};
        if (!empresa?.nombre || !empresa?.nit || !administrador?.nombre || !administrador?.usuario || !administrador?.password) {
            return res.status(400).json({ mensaje: 'Completa los datos de la empresa y del administrador' });
        }

        const nombreEmpresa = String(empresa.nombre).trim();
        const nitEmpresa = String(empresa.nit).trim();
        const nombreAdmin = String(administrador.nombre).trim();
        const usuarioAdmin = String(administrador.usuario).trim();
        const password = String(administrador.password);

        if (nombreEmpresa.length < 2 || nitEmpresa.length < 5) {
            return res.status(400).json({ mensaje: 'Nombre de empresa y NIT no son válidos' });
        }
        if (nombreAdmin.length < 2 || usuarioAdmin.length < 3) {
            return res.status(400).json({ mensaje: 'Nombre y usuario del administrador no son válidos' });
        }
        if (password.length < 8) {
            return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 8 caracteres' });
        }

        const rolAdmin = 'ADMINISTRADOR';
        let modulos = undefined;
        if (empresa.modulos !== undefined) {
            modulos = normalizarModulos(empresa.modulos);
            if (modulos && modulos.__invalid) {
                return res.status(400).json({ mensaje: 'Módulos inválidos', modulos_disponibles: MODULOS_DISPONIBLES });
            }
        }

        const creada = await EmpresaService.crearConAdministrador({
            empresa: {
                nombre: nombreEmpresa,
                nit: nitEmpresa,
                direccion: empresa.direccion ? String(empresa.direccion).trim() : null,
                telefono: empresa.telefono ? String(empresa.telefono).trim() : null,
                regimen: empresa.regimen ? String(empresa.regimen).trim() : null,
                resolucion: empresa.resolucion ? String(empresa.resolucion).trim() : null,
                prefijo: empresa.prefijo ? String(empresa.prefijo).trim() : null,
                modulos
            },
            administrador: {
                nombre: nombreAdmin,
                usuario: usuarioAdmin,
                rol: rolAdmin,
                password,
                email: administrador.email ? String(administrador.email).trim() : null,
                telefono: administrador.telefono ? String(administrador.telefono).trim() : null
            }
        });

        return res.status(201).json({
            mensaje: 'Empresa y administrador creados correctamente',
            empresa: creada.empresa,
            administrador: creada.administrador
        });
    } catch (error) {
        const status = /ya existe|duplicad|existe/i.test(error.message || '') ? 409 : 500;
        return res.status(status).json({ mensaje: error.message || 'No se pudo crear la empresa' });
    }
};

const actualizar = async (req, res) => {
    try {
        const { nombre, nit, direccion, telefono, regimen, resolucion, prefijo, plan, plan_vence, limite_usuarios, modulos } = req.body || {};
        if (!nombre || !nit) return res.status(400).json({ mensaje: 'Nombre y NIT son obligatorios' });

        const rol = String(req.usuario?.rol || '').toUpperCase();
        const esDev = ['DESARROLLADOR', 'DEVELOPER'].includes(rol);

        /* PLAN (fase 3): SOLO el desarrollador puede cambiarlo. Si un no-dev
           manda "plan" en el body se rechaza explicitamente (no se ignora
           silenciosamente). */
        if (plan !== undefined || plan_vence !== undefined || limite_usuarios !== undefined) {
            if (!esDev) {
                return res.status(403).json({ mensaje: 'Solo el desarrollador puede cambiar el plan o los limites de una empresa' });
            }
            if (plan !== undefined && !['FREE', 'PRO'].includes(String(plan).toUpperCase())) {
                return res.status(400).json({ mensaje: 'El plan debe ser FREE o PRO' });
            }
            if (limite_usuarios !== undefined && !(Number(limite_usuarios) >= 1)) {
                return res.status(400).json({ mensaje: 'El límite de usuarios debe ser al menos 1' });
            }
            await EmpresaService.actualizarPlan(req.params.id, { plan, plan_vence, limite_usuarios });
            await Auditoria.registrar({
                empresaId: req.params.id,
                usuarioId: req.usuario?.id || null,
                accion: 'PLAN_ACTUALIZADO',
                detalle: `Plan=${plan ?? 'sin cambio'}, vence=${plan_vence ?? 'sin cambio'}, limite=${limite_usuarios ?? 'sin cambio'}`
            });
            // Notificacion a la empresa
            try {
                const Notificacion = require('../models/notificacion.model');
                await Notificacion.crear(req.params.id, {
                    tipo: 'PLAN',
                    titulo: 'Plan actualizado',
                    mensaje: plan ? `Tu plan cambio a ${String(plan).toUpperCase()}.` : 'Los limites de tu plan fueron actualizados.'
                });
            } catch (e) { /* no bloquear */ }
        }

        let modulosNormalizados;
        if (modulos !== undefined) {
            if (!esDev) {
                return res.status(403).json({ mensaje: 'Solo el desarrollador puede cambiar los módulos de una empresa' });
            }
            modulosNormalizados = normalizarModulos(modulos);
            if (modulosNormalizados && modulosNormalizados.__invalid) {
                return res.status(400).json({ mensaje: 'Módulos inválidos', modulos_disponibles: MODULOS_DISPONIBLES });
            }
        }

        const ok = await EmpresaService.actualizar(req.params.id, {
            nombre,
            nit,
            ...(direccion !== undefined ? { direccion } : {}),
            ...(telefono !== undefined ? { telefono } : {}),
            ...(regimen !== undefined ? { regimen } : {}),
            ...(resolucion !== undefined ? { resolucion } : {}),
            ...(prefijo !== undefined ? { prefijo } : {}),
            ...(modulosNormalizados !== undefined ? { modulos: modulosNormalizados } : {})
        });
        if (!ok) return res.status(404).json({ mensaje: 'Empresa no encontrada' });
        return res.json({ mensaje: 'Empresa actualizada correctamente' });
    } catch (error) {
        console.error('[empresas] error al actualizar:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudo actualizar la empresa' });
    }
};

const cambiarEstado = async (req, res) => {
    try {
        const ok = await EmpresaService.cambiarEstado(req.params.id, toBool(req.body?.activo));
        if (!ok) return res.status(404).json({ mensaje: 'Empresa no encontrada' });
        return res.json({ mensaje: 'Estado de empresa actualizado correctamente' });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudo actualizar el estado de la empresa' }); }
};

/* BORRADO DEFINITIVO: solo el desarrollador (lo restringe la ruta). */
const eliminar = async (req, res) => {
    try {
        const ok = await EmpresaService.eliminar(req.params.id);
        if (!ok) return res.status(404).json({ mensaje: 'Empresa no encontrada' });
        return res.json({ mensaje: 'Empresa eliminada correctamente' });
    } catch (error) {
        /* Si MySQL sigue bloqueando el borrado se informa el motivo real en
           lugar del generico "No se pudo eliminar". */
        if (error.notFound) return res.status(404).json({ mensaje: 'Empresa no encontrada' });
        if (error.inactiveRequired) return res.status(409).json({ mensaje: error.message });
        if (/empresa matriz/i.test(error.message || '')) {
            return res.status(403).json({ mensaje: error.message });
        }
        console.error('[empresas] No se pudo eliminar la empresa', req.params.id, error.code || error.message);
        return res.status(500).json({
            mensaje: 'No se pudo eliminar la empresa',
            detalle: error.code || error.message
        });
    }
};

module.exports = { listar, crear, actualizar, cambiarEstado, eliminar };
