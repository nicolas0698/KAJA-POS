const Cierre = require('../models/cierre.model');

const crear = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const resultado = await Cierre.crear({
            empresaId,
            usuarioId: req.usuario?.id,
            notas: req.body?.notas
        });
        return res.status(201).json({ mensaje: 'Cierre de caja registrado', data: resultado });
    } catch (error) {
        /* Errores de negocio (409: sin ventas, periodo ya cerrado) viajan con
           su status; el resto queda en 500. */
        const status = Number(error?.status) || 500;
        return res.status(status).json({ mensaje: error?.message || 'No se pudo registrar el cierre' });
    }
};

const listar = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        /* `?tipo=CIERRE` -> solo cierres (p.ej. el ultimo, para el badge del POS). */
        return res.json({ data: await Cierre.listar(empresaId, req.query?.limit, req.query?.tipo) });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudieron cargar los cierres' });
    }
};

const arqueoPreview = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        /* SIN `fecha` -> periodo ABIERTO (desde el ultimo cierre hasta ahora);
           CON `fecha` -> ese dia calendario (opcion "otro dia"). */
        const fecha = req.query?.fecha || req.query?.dia;
        const num = (v) => Number(v) || 0;
        const data = await Cierre.obtenerArqueo(empresaId, fecha, {
            baseInicial: num(req.query?.base_inicial),
            ingresosEfectivo: num(req.query?.ingresos_efectivo),
            egresosEfectivo: num(req.query?.egresos_efectivo)
        });
        return res.json({ data });
    } catch (error) {
        return res.status(Number(error?.status) || 500).json({ mensaje: 'No se pudo calcular el arqueo', detalle: error.message });
    }
};

const guardarArqueo = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const b = req.body || {};
        const data = await Cierre.guardarArqueo({
            empresaId,
            usuarioId: req.usuario?.id,
            usuarioNombre: req.usuario?.nombre || req.usuario?.usuario || null,
            fecha: b.fecha || b.dia,
            baseInicial: b.base_inicial ?? b.baseInicial ?? 0,
            efectivoContado: b.efectivo_contado ?? b.efectivoContado ?? null,
            ingresosEfectivo: b.ingresos_efectivo ?? b.ingresosEfectivo ?? 0,
            egresosEfectivo: b.egresos_efectivo ?? b.egresosEfectivo ?? 0,
            denominaciones: b.denominaciones ?? b.detalle_denominaciones ?? null,
            notas: b.notas ?? null
        });
        /* Sin `fecha` el arqueo cubre el periodo ABIERTO; con `fecha`, el dia. */
        const mensaje = b.fecha || b.dia ? 'Arqueo del día registrado' : 'Arqueo del periodo registrado';
        return res.status(201).json({ mensaje, data });
    } catch (error) {
        return res.status(Number(error?.status) || 500).json({ mensaje: 'No se pudo registrar el arqueo', detalle: error.message });
    }
};

const detalle = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const cierre = await Cierre.obtener(req.params.id, empresaId);
        if (!cierre) return res.status(404).json({ mensaje: 'Cierre no encontrado' });
        return res.json({ data: cierre });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudo cargar el cierre' });
    }
};

const detalleVentas = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const cierre = await Cierre.obtener(req.params.id, empresaId);
        if (!cierre) return res.status(404).json({ mensaje: 'Cierre no encontrado' });
        return res.json({ data: await Cierre.detalleVentas(req.params.id, empresaId) });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudieron cargar las ventas del cierre' });
    }
};

const detalleItems = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const data = await Cierre.detalleItemsVenta(req.params.id, empresaId, req.params.ventaId);
        if (!data) return res.status(404).json({ mensaje: 'Venta del cierre no encontrada' });
        return res.json({ data });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudo cargar el detalle de la venta' });
    }
};

/* ELIMINAR cierre (admin; CAJERO no llega aquí). Auditoría `CIERRE_ELIMINADO`. */
const eliminar = async (req, res) => {
    try {
        const empresaId = req.usuario?.empresa_id;
        if (!empresaId) return res.status(400).json({ mensaje: 'Empresa no válida' });
        const resultado = await Cierre.eliminar({
            cierreId: req.params.id,
            empresaId,
            usuarioId: req.usuario?.id ?? null,
            usuarioNombre: req.usuario?.nombre || req.usuario?.usuario || null,
            usuarioRol: req.usuario?.rol || null,
            motivo: req.body?.motivo ?? req.query?.motivo ?? null
        });
        if (!resultado.eliminado) return res.status(404).json({ mensaje: 'Cierre no encontrado' });
        return res.json({ mensaje: 'Cierre eliminado', data: resultado });
    } catch {
        return res.status(500).json({ mensaje: 'No se pudo eliminar el cierre' });
    }
};

module.exports = { crear, listar, arqueoPreview, guardarArqueo, detalle, detalleVentas, detalleItems, eliminar };
