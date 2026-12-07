const ExcelJS = require('exceljs');
const conexion = require('../config/conexion');
const Reporte = require('../models/reporte.model');
const { inicioDia, finDia } = require('../utils/fecha');
const {
    COLUMNAS_INVENTARIO,
    HOJA_INVENTARIO,
    aplicarEstiloHojaInventario
} = require('./inventario-import.service');

const applyHeaderStyle = (worksheet) => {
    const header = worksheet.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    header.alignment = { vertical: 'middle' };
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    worksheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + Math.min(worksheet.columnCount, 26))}1` };
};

const createWorkbook = (name, columns, rows) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'KAJA';
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet(name);
    worksheet.columns = columns;
    worksheet.addRows(rows);
    applyHeaderStyle(worksheet);
    worksheet.columns.forEach((column) => {
        let max = String(column.header || '').length;
        column.eachCell({ includeEmpty: false }, (cell) => { max = Math.max(max, String(cell.value ?? '').length); });
        column.width = Math.min(Math.max(max + 2, 12), 42);
    });
    return workbook;
};

const ventas = async (empresaId, query = {}) => {
    const filters = ['v.empresa_id = ?'];
    const params = [empresaId];
    /* Mismo corte de dia que el reporte en pantalla (offset explicito). */
    if (query.desde) { filters.push('v.fecha_creacion >= ?'); params.push(inicioDia(query.desde)); }
    if (query.hasta) { filters.push('v.fecha_creacion < ?'); params.push(finDia(query.hasta)); }
    if (query.estado) { filters.push('v.estado = ?'); params.push(query.estado); }
    let rows = [];
    try {
        [rows] = await conexion.query(
            `SELECT v.numero_factura, v.fecha_creacion, v.caja, COALESCE(v.metodo_pago, 'EFECTIVO') AS metodo_pago,
                    u.usuario AS usuario, v.estado, v.subtotal, v.iva, v.total
             FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE ${filters.join(' AND ')} ORDER BY v.fecha_creacion DESC`,
            params
        );
    } catch (e) {
        [rows] = await conexion.query(
            `SELECT v.numero_factura, v.fecha_creacion, v.caja, 'EFECTIVO' AS metodo_pago,
                    u.usuario AS usuario, v.estado, v.subtotal, v.iva, v.total
             FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
             WHERE ${filters.join(' AND ')} ORDER BY v.fecha_creacion DESC`,
            params
        );
    }
    return createWorkbook('Ventas', [
        { header: 'Factura', key: 'numero_factura' },
        { header: 'Fecha', key: 'fecha_creacion' },
        { header: 'Caja', key: 'caja' },
        { header: 'Método de Pago', key: 'metodo_pago' },
        { header: 'Usuario', key: 'usuario' },
        { header: 'Estado', key: 'estado' },
        { header: 'Subtotal', key: 'subtotal' },
        { header: 'IVA', key: 'iva' },
        { header: 'Total', key: 'total' }
    ], rows);
};

const inventario = async (empresaId) => {
    /* TODO el inventario (no solo la primera página): `sinPaginacion`. */
    const { rows } = await Reporte.inventario(empresaId, { sinPaginacion: true });
    /* Formato IDÉNTICO a la plantilla de importación (`plantilla-inventario-kaja.xlsx`):
       hoja `Inventario`, 8 columnas en el mismo orden, mismos estilos; incluye
       `precio_compra` (precio de compra) y `precio` (precio de venta).
       Sin fila EJEMPLO. Re-importable con `importarInventario`. */
    const libro = new ExcelJS.Workbook();
    libro.creator = 'KAJA';
    libro.created = new Date();
    const hoja = libro.addWorksheet(HOJA_INVENTARIO);
    hoja.columns = COLUMNAS_INVENTARIO.map((columna) => ({ ...columna }));
    hoja.addRows(rows.map((row) => ({
        codigo: row.codigo ?? '',
        nombre: row.nombre ?? '',
        categoria: row.categoria || 'General',
        precio_compra: Number(row.precio_compra) || 0,
        precio: Number(row.precio) || 0,
        stock: Number(row.stock) || 0,
        descripcion: row.descripcion ?? '',
        activo: Number(row.activo) === 1 ? 1 : 0
    })));
    aplicarEstiloHojaInventario(hoja);
    return libro;
};

const usuarios = async (empresaId) => {
    const [rows] = await conexion.query(
        `SELECT u.nombre, u.usuario, u.email, u.telefono, u.rol, u.activo, u.fecha_creacion
         FROM usuarios u WHERE u.empresa_id = ? ORDER BY u.nombre`,
        [empresaId]
    );
    return createWorkbook('Usuarios', [
        { header: 'Nombre', key: 'nombre' },
        { header: 'Usuario', key: 'usuario' },
        { header: 'Email', key: 'email' },
        { header: 'Teléfono', key: 'telefono' },
        { header: 'Rol', key: 'rol' },
        { header: 'Estado', key: 'activo' },
        { header: 'Creado', key: 'fecha_creacion' }
    ], rows.map((row) => ({ ...row, activo: Number(row.activo) === 1 ? 'Activo' : 'Inactivo' })));
};

module.exports = { ventas, inventario, usuarios };
