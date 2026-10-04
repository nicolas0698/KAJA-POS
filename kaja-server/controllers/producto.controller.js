const ProductoService = require('../services/producto.service');
const InventarioImportService = require('../services/inventarioImportService');

const obtenerProductos = async (req, res) => {
    try {
        const result = await ProductoService.obtenerTodos(req.usuario.empresa_id, req.query);
        if (Array.isArray(result)) return res.status(200).json(result);
        return res.status(200).json({ data: result.rows, meta: { total: result.total, page: result.page, pageSize: result.pageSize } });
    } catch (error) {
        console.error('❌ Error al consultar los productos:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al consultar los productos' });
    }
};

const obtenerProductoPorId = async (req, res) => {
    try {
        const result = await ProductoService.obtenerPorId(req.params.id, req.usuario.empresa_id);
        return result ? res.status(200).json(result) : res.status(404).json({ mensaje: 'Producto no encontrado' });
    } catch (error) {
        console.error('❌ Error al consultar el producto:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al consultar el producto' });
    }
};

const crearProducto = async (req, res) => {
    try {
        const payload = req.body || {};
        const codigo = String(payload.codigo || '').trim();
        if (!payload.nombre || Number(payload.precio) < 0 || Number(payload.stock) < 0) {
            return res.status(400).json({ mensaje: 'Nombre, precio y stock son obligatorios y válidos' });
        }
        const resultado = await ProductoService.crear({ ...payload, codigo }, req.usuario.empresa_id);
        return res.status(201).json({ mensaje: 'Producto registrado correctamente', id: resultado.insertId, codigo: codigo || resultado.codigo || 'generado' });
    } catch (error) {
        console.error('❌ Error al registrar el producto:', error.message || error);
        /* SI LA COLUMNA precio_compra NO EXISTE, EL MENSAJE EXACTO QUEDA EN LOS LOGS */
        return res.status(500).json({ mensaje: 'Error al registrar el producto' });
    }
};

const actualizarProducto = async (req, res) => {
    try {
        await ProductoService.actualizar(req.params.id, req.body || {}, req.usuario.empresa_id);
        return res.status(200).json({ mensaje: 'Producto actualizado correctamente' });
    } catch (error) {
        console.error('❌ Error al actualizar el producto:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al actualizar el producto' });
    }
};

const eliminarProducto = async (req, res) => {
    try {
        /* forzar=true (query ?forzar=1 o body.forzar) BORRA DEFINITIVO AUNQUE TENGA VENTAS */
        const forzar = String(req.query.forzar || req.body?.forzar || '') === '1' || req.body?.forzar === true;
        await ProductoService.eliminar(req.params.id, req.usuario.empresa_id, forzar);
        return res.status(200).json({ mensaje: forzar ? 'Producto eliminado definitivamente' : 'Producto eliminado correctamente' });
    } catch (error) {
        console.error('❌ Error al eliminar el producto:', error.message || error);
        /* SE DEVUELVE EL MOTIVO REAL PARA PODER DIAGNOSTICAR (FK, columnas, permisos). */
        return res.status(500).json({
            mensaje: 'Error al eliminar el producto',
            detalle: error.message || String(error),
            codigo_sql: error.code || error.sqlState || null
        });
    }
};

/* IMPORTACION DE INVENTARIO DESDE EXCEL.
 * El archivo viaja en base64 dentro del JSON (campo "archivo"),
 * asi no hace falta subir librerias de multipart al proyecto.
 * Respuesta: { creados, actualizados, omitidos, errores[] }. */
const importarInventario = async (req, res) => {
    try {
        const base64 = String(req.body?.archivo || '').replace(/^data:.*;base64,/, '');
        if (!base64) {
            return res.status(400).json({ mensaje: 'No se recibio el archivo. Adjunta un .xlsx o .xls' });
        }

        const buffer = Buffer.from(base64, 'base64');
        const resumen = await InventarioImportService.importarInventario(req.usuario.empresa_id, buffer);
        return res.status(200).json({
            mensaje: `Inventario cargado: ${resumen.creados} nuevo(s), ${resumen.actualizados} actualizado(s)`,
            ...resumen
        });
    } catch (error) {
        return res.status(400).json({ mensaje: error.message || 'No se pudo importar el archivo' });
    }
};

/* PLANTILLA VACIA para que el usuario sepa que columnas usar */
const descargarPlantilla = async (req, res) => {
    try {
        const buffer = await InventarioImportService.plantilla();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="plantilla-inventario-kaja.xlsx"');
        return res.status(200).send(Buffer.from(buffer));
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudo generar la plantilla' });
    }
};

module.exports = { obtenerProductos, obtenerProductoPorId, crearProducto, actualizarProducto, eliminarProducto, importarInventario, descargarPlantilla };
