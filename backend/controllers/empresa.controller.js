const EmpresaService = require('../services/empresa.service');

const listar = async (req, res) => {
    try { return res.json(EmpresaService.listar ? await EmpresaService.listar() : []); }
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

        const rolAdmin = String(administrador.rol || 'ADMINISTRADOR').toUpperCase();
        const ROLES_VALIDOS = ['ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR', 'DESARROLLADOR'];
        if (!ROLES_VALIDOS.includes(rolAdmin)) {
            return res.status(400).json({ mensaje: 'El rol seleccionado no es válido' });
        }

        const creada = await EmpresaService.crearConAdministrador({
            empresa: { nombre: nombreEmpresa, nit: nitEmpresa },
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

const obtener = async (req, res) => {
    const empresa = await EmpresaService.obtenerPorId(req.params.id);
    return empresa ? res.json(empresa) : res.status(404).json({ mensaje: 'Empresa no encontrada' });
};

const actualizar = async (req, res) => {
    try {
        const { nombre, nit } = req.body || {};
        if (!nombre || !nit) return res.status(400).json({ mensaje: 'Nombre y NIT son obligatorios' });
        const ok = await EmpresaService.actualizar(req.params.id, { nombre, nit });
        if (!ok) return res.status(404).json({ mensaje: 'Empresa no encontrada' });
        return res.json({ mensaje: 'Empresa actualizada correctamente' });
    } catch (error) { return res.status(500).json({ mensaje: 'No se pudo actualizar la empresa' }); }
};

const cambiarEstado = async (req, res) => {
    try {
        const ok = await EmpresaService.cambiarEstado(req.params.id, Boolean(req.body?.activo));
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
        console.error('[empresas] No se pudo eliminar la empresa', req.params.id, error.code || error.message);
        return res.status(500).json({
            mensaje: 'No se pudo eliminar la empresa',
            detalle: error.code || error.message
        });
    }
};

module.exports = { listar, crear, obtener, actualizar, cambiarEstado, eliminar };
