const ProductoService = require('../services/producto.service');
const InventarioImportService = require('../services/inventarioImportService');
const PlanService = require('../services/plan.service');
const conexion = require('../config/conexion');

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

const crearProducto = async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const rol = String(req.usuario?.rol || '').toUpperCase();
        const esDev = ['DESARROLLADOR', 'DEVELOPER'].includes(rol);

        /* 6.4: limite de productos para plan FREE. */
        if (empresaId && !esDev) {
            const plan = await PlanService.obtenerPlan(empresaId);
            if ((plan?.plan || 'FREE') === 'FREE') {
                const limiteProductos = Math.max(1, Number(process.env.PLAN_FREE_MAX_PRODUCTOS || 50));
                const [conteo] = await conexion.query(
                    'SELECT COUNT(*) AS total FROM productos_producto WHERE empresa_id = ? AND activo = 1',
                    [empresaId]
                );
                const actuales = Number(conteo[0]?.total || 0);
                if (actuales >= limiteProductos) {
                    return res.status(403).json({
                        codigo: 'LIMITE_PRODUCTOS',
                        mensaje: `Tu plan FREE permite hasta ${limiteProductos} producto(s) activos. Actualiza a PRO para agregar más.`,
                        limite: limiteProductos,
                        actuales,
                        plan: 'FREE'
                    });
                }
            }
        }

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
        /* DOS MODOS (2.2):
           - sin forzar  -> DESACTIVA el producto (conserva ventas e historial)
           - ?forzar=1   -> borrado FISICO definitivo (desasocia lo referenciado) */
        const forzar = String(req.query.forzar || req.body?.forzar || '') === '1' || req.body?.forzar === true;
        await ProductoService.eliminar(req.params.id, req.usuario.empresa_id, forzar);
        return res.status(200).json({
            mensaje: forzar
                ? 'Producto eliminado definitivamente'
                : 'Producto desactivado: ya no aparece en el catálogo y conserva su historial'
        });
    } catch (error) {
        console.error('❌ Error al eliminar el producto:', error.message || error);
        if (/no existe o no pertenece/i.test(error.message || '')) {
            return res.status(404).json({ mensaje: 'Producto no encontrado' });
        }
        /* El detalle SQL solo va al LOG del servidor: al cliente se le da un
           mensaje util sin exponer estructura de la base de datos (1.10). */
        const referencia = /ER_ROW_IS_REFERENCED|referenced/i.test(error.message || '');
        return res.status(500).json({
            mensaje: referencia
                ? 'No se puede eliminar: el producto tiene ventas asociadas. Desactívalo en su lugar.'
                : 'Error al eliminar el producto'
        });
    }
};

/* IMPORTACION DE INVENTARIO DESDE EXCEL.
 * El archivo viaja en base64 dentro del JSON (campo "archivo"),
 * asi no hace falta subir librerias de multipart al proyecto.
 * Respuesta: { creados, actualizados, omitidos, errores[] }. */
/* 5.6: Importacion Excel. Acepta archivo multipart (multer) O base64 en JSON
   (el frontend del panel envia { archivo: base64 } dentro del cuerpo JSON). */
const importarInventario = async (req, res) => {
    try {
        let buffer = req.file ? req.file.buffer : null;
        if (!buffer && req.body && req.body.archivo) {
            const base64 = String(req.body.archivo);
            const b64 = base64.includes(',') ? base64.split(',')[1] : base64;
            buffer = Buffer.from(b64, 'base64');
        }
        if (!buffer || !buffer.length) {
            return res.status(400).json({ mensaje: 'No se recibio el archivo. Adjunta un .xlsx o .xls' });
        }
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

/* LEIDOR DE CÓDIGO DE BARRAS */
const scannerCodigo = async (req, res) => {
    try {
        const { codigo, empresa_id } = req.body || {};
        if (!codigo || typeof codigo !== 'string') {
            return res.status(400).json({ mensaje: 'Código de barras requerido' });
        }
        const empresaId = empresa_id || req.usuario?.empresa_id;
        if (!empresaId) {
            return res.status(400).json({ mensaje: 'Empresa no definida' });
        }
        const result = await ProductoService.scannerCodigo(empresaId, codigo.trim());
        return res.json(result);
    } catch (error) {
        console.error('❌ Error al procesar código de barras:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al procesar código de barras' });
    }
};

module.exports = { obtenerProductos, crearProducto, actualizarProducto, eliminarProducto, importarInventario, descargarPlantilla, scannerCodigo };
