const Categoria = require('../models/categoria.model');
const toBool = require('../utils/toBool');

const esDesarrollador = (req) =>
    ['DESARROLLADOR', 'DEVELOPER'].includes(String(req.usuario?.rol || '').toUpperCase());

const empresaObjetivo = (req, fuente = {}) => {
    if (esDesarrollador(req)) {
        const raw = fuente.empresa_id ?? req.query?.empresa_id ?? req.body?.empresa_id;
        const id = Number(raw);
        if (Number.isFinite(id) && id > 0) return id;
    }
    return req.usuario.empresa_id;
};

const listar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        return res.json(await Categoria.listar(empresaId, req.query.activo ?? ''));
    } catch (error) {
        console.error('❌ Error al cargar las categorías:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudieron cargar las categorías' });
    }
};

const crear = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const nombre = String(req.body?.nombre || '').trim();
        const icono = String(req.body?.icono || '').trim();
        if (!nombre) return res.status(400).json({ mensaje: 'El nombre de la categoría es obligatorio' });
        if (await Categoria.existe(nombre, empresaId)) return res.status(409).json({ mensaje: 'La categoría ya existe' });
        const id = await Categoria.crear(empresaId, nombre, icono);
        return res.status(201).json({ mensaje: 'Categoría creada correctamente', data: await Categoria.obtenerPorId(id, empresaId) });
    } catch (error) {
        console.error('❌ Error al crear la categoría:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudo crear la categoría' });
    }
};

const actualizar = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const nombre = String(req.body?.nombre || '').trim();
        const icono = String(req.body?.icono || '').trim();
        if (!nombre) return res.status(400).json({ mensaje: 'El nombre de la categoría es obligatorio' });
        if (await Categoria.existe(nombre, empresaId, req.params.id)) return res.status(409).json({ mensaje: 'La categoría ya existe' });
        await Categoria.actualizar(req.params.id, empresaId, nombre, icono);
        return res.json({ mensaje: 'Categoría actualizada correctamente' });
    } catch (error) {
        console.error('❌ Error al actualizar la categoría:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudo actualizar la categoría' });
    }
};

const cambiarEstado = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await Categoria.cambiarEstado(req.params.id, empresaId, toBool(req.body?.activo));
        return res.json({ mensaje: 'Estado de categoría actualizado correctamente' });
    } catch (error) {
        console.error('❌ Error al cambiar el estado de la categoría:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudo actualizar la categoría' });
    }
};

module.exports = { listar, crear, actualizar, cambiarEstado };
