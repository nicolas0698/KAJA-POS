const ProductoService = require('../services/producto.service');
const inventarioImportService = require('../services/inventario-import.service');
const PlanService = require('../services/plan.service');
const conexion = require('../config/conexion');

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

/* Gate del plan FREE sobre el limite de productos activos (12/7).
   Lo usan crearProducto e importarInventario: antes el importador se lo
   saltaba y un cliente FREE podia cargar 50.000 filas. */
const verificarLimitePlan = async (req, empresaId) => {
    if (esDesarrollador(req)) return;
    const plan = await PlanService.obtenerPlan(empresaId);
    if ((plan?.plan || 'FREE') !== 'FREE') return;
    const limiteProductos = Math.max(1, Number(process.env.PLAN_FREE_MAX_PRODUCTOS || 50));
    const [conteo] = await conexion.query(
        'SELECT COUNT(*) AS total FROM productos_producto WHERE empresa_id = ? AND activo = 1',
        [empresaId]
    );
    const actuales = Number(conteo[0]?.total || 0);
    if (actuales >= limiteProductos) {
        const error = new Error(
            `Tu plan FREE permite hasta ${limiteProductos} producto(s) activos. Actualiza a PRO para agregar más.`
        );
        error.status = 403;
        error.codigo = 'LIMITE_PRODUCTOS';
        error.limite = limiteProductos;
        error.actuales = actuales;
        error.plan = 'FREE';
        throw error;
    }
};

const obtenerProductos = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.query);
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const result = await ProductoService.obtenerTodos(empresaId, req.query);
        if (Array.isArray(result)) return res.status(200).json(result);
        return res.status(200).json({ data: result.rows, meta: { total: result.total, page: result.page, pageSize: result.pageSize } });
    } catch (error) {
        console.error('❌ Error al consultar los productos:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al consultar los productos' });
    }
};

const crearProducto = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await verificarLimitePlan(req, empresaId);

        const payload = req.body || {};
        const codigo = String(payload.codigo || '').trim();
        if (
            !payload.nombre ||
            !Number.isFinite(Number(payload.precio)) ||
            Number(payload.precio) < 0 ||
            !Number.isFinite(Number(payload.stock)) ||
            Number(payload.stock) < 0
        ) {
            return res.status(400).json({ mensaje: 'Nombre, precio y stock son obligatorios y válidos' });
        }
        const resultado = await ProductoService.crear({ ...payload, codigo }, empresaId);
        return res.status(201).json({ mensaje: 'Producto registrado correctamente', id: resultado.insertId, codigo: codigo || resultado.codigo || 'generado' });
    } catch (error) {
        const status = Number(error.status) || 500;
        const msg = String(error.message || '');
        const esDuplicado = error.code === '23505' || /duplicate|unique|ya existe|uk_productos_empresa_codigo/i.test(msg);
        if (esDuplicado) {
            return res.status(409).json({ mensaje: 'Ya existe un producto con ese codigo en esta empresa. Usa un codigo diferente.' });
        }
        if (status < 500) {
            return res.status(status).json({
                mensaje: error.message,
                ...(error.codigo ? { codigo: error.codigo } : {}),
                ...(error.limite !== undefined ? { limite: error.limite, actuales: error.actuales, plan: error.plan } : {})
            });
        }
        console.error('❌ Error al registrar el producto:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al registrar el producto' });
    }
};

const actualizarProducto = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        await ProductoService.actualizar(req.params.id, req.body || {}, empresaId);
        return res.status(200).json({ mensaje: 'Producto actualizado correctamente' });
    } catch (error) {
        const status = Number(error.status) || 500;
        const msg = String(error.message || '');
        const esDuplicado = error.code === '23505' || /duplicate|unique|ya existe|uk_productos_empresa_codigo/i.test(msg);
        if (esDuplicado) {
            return res.status(409).json({ mensaje: 'Ya existe un producto con ese codigo en esta empresa. Usa un codigo diferente.' });
        }
        if (status < 500) return res.status(status).json({ mensaje: error.message });
        console.error('Error al actualizar el producto:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al actualizar el producto' });
    }
};

const movimientos = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const data = await ProductoService.movimientos(req.params.id, empresaId);
        return res.json({ data });
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudo cargar el kardex' });
    }
};

const eliminarProducto = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        const forzar = String(req.query.forzar || req.body?.forzar || '') === '1' || req.body?.forzar === true;
        await ProductoService.eliminar(req.params.id, empresaId, forzar);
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
        const referencia = /ER_ROW_IS_REFERENCED|referenced/i.test(error.message || '');
        return res.status(500).json({
            mensaje: referencia
                ? 'No se puede eliminar: el producto tiene ventas asociadas. Desactívalo en su lugar.'
                : 'Error al eliminar el producto'
        });
    }
};

const ROLES_ADMIN = ['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'];
const esAdminRol = (req) => ROLES_ADMIN.includes(String(req.usuario?.rol || '').toUpperCase());

const eliminarMasivo = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });

        const definitivo = req.body?.definitivo === true || String(req.body?.definitivo || '') === '1';
        const todos = req.body?.todos === true || String(req.body?.todos || '') === '1';
        const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];

        /* Borrado definitivo y vaciado total son acciones de ADMIN/DESARROLLADOR. */
        if ((definitivo || todos) && !esAdminRol(req)) {
            return res.status(403).json({ mensaje: 'Solo un administrador puede eliminar definitivamente o vaciar el inventario' });
        }
        if (todos && String(req.body?.confirmar || '').trim().toUpperCase() !== 'ELIMINAR') {
            return res.status(400).json({ mensaje: 'Confirmación requerida: escribe ELIMINAR' });
        }
        if (!todos && !ids.length) {
            return res.status(400).json({ mensaje: 'No se recibieron productos a procesar' });
        }

        const resultado = await ProductoService.eliminarMasivo(empresaId, { ids, definitivo, todos });
        const verbo = definitivo ? 'eliminado(s) definitivamente' : 'desactivado(s)';
        return res.status(200).json({
            mensaje: todos
                ? `Inventario vaciado: ${resultado.procesados} producto(s) ${verbo}`
                : `${resultado.procesados} producto(s) ${verbo}`,
            ...resultado
        });
    } catch (error) {
        console.error('❌ Error al eliminar en masa:', error.message || error);
        return res.status(500).json({ mensaje: 'Error al eliminar en masa', detalle: error.message });
    }
};

const importarInventario = async (req, res) => {
    try {
        const empresaId = empresaObjetivo(req, req.body || {});
        if (!empresaId) return res.status(400).json({ mensaje: 'Debes indicar una empresa válida' });
        /* Mismo gate de plan que crearProducto: sin esto, el importador
           era el bypass del limite FREE. */
        await verificarLimitePlan(req, empresaId);
        let buffer = req.file ? req.file.buffer : null;
        if (!buffer && req.body && req.body.archivo) {
            const base64 = String(req.body.archivo);
            const b64 = base64.includes(',') ? base64.split(',')[1] : base64;
            buffer = Buffer.from(b64, 'base64');
        }
        if (!buffer || !buffer.length) {
            return res.status(400).json({ mensaje: 'No se recibio el archivo. Adjunta un .xlsx' });
        }
        const resumen = await inventarioImportService.importarInventario(empresaId, buffer);
        return res.status(200).json({
            mensaje: `Inventario cargado: ${resumen.creados} nuevo(s), ${resumen.actualizados} actualizado(s)`,
            ...resumen
        });
    } catch (error) {
        const status = Number(error.status) || 400;
        return res.status(status).json({
            mensaje: error.message || 'No se pudo importar el archivo',
            ...(error.codigo ? { codigo: error.codigo } : {})
        });
    }
};

const descargarPlantilla = async (req, res) => {
    try {
        const buffer = await inventarioImportService.plantilla();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="plantilla-inventario-kaja.xlsx"');
        return res.status(200).send(Buffer.from(buffer));
    } catch (error) {
        return res.status(500).json({ mensaje: 'No se pudo generar la plantilla' });
    }
};

const scannerCodigo = async (req, res) => {
    try {
        const { codigo } = req.body || {};
        if (!codigo || typeof codigo !== 'string') {
            return res.status(400).json({ mensaje: 'Código de barras requerido' });
        }
        /* El empresa_id del body SE IGNORA para roles no desarrollador (3):
           antes un CAJERO podia consultar el inventario de otra empresa
           mandando { "empresa_id": 7 }. Solo el DESARROLLADOR puede mirar
           otra empresa (via empresaObjetivo). */
        const empresaId = empresaObjetivo(req, req.body || {});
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

module.exports = { obtenerProductos, crearProducto, actualizarProducto, movimientos, eliminarProducto, eliminarMasivo, importarInventario, descargarPlantilla, scannerCodigo };
