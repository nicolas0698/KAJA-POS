/* EXPORTAR INVENTARIO (Excel):
 * - TODO el inventario, no solo la primera página (antes LIMIT 25).
 * - Formato IDÉNTICO a la plantilla: hoja `Inventario`, 8 columnas en orden,
 *   incluye `precio_compra` (precio de compra) y `precio` (precio de venta).
 * - Re-importable con `importarInventario` (round-trip). */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { pool, ready } = require('../src/db/pool');
const exportService = require('../src/services/export.service');
const inventarioImportService = require('../src/services/inventario-import.service');
const Reporte = require('../src/models/reporte.model');

const N = 30; /* > pageSize por defecto (25) y > primera página (20) */
let empresaId;
let categoriaId;

const headerDe = (hoja) => hoja.getRow(1).values.slice(1).map((v) => String(v));

/* Row.getCell acepta número/letra de columna, NO la `key`. */
const COLS = { codigo: 1, nombre: 2, categoria: 3, precio_compra: 4, precio: 5, stock: 6, descripcion: 7, activo: 8 };
const cell = (row, key) => row.getCell(COLS[key]).value;

test('setup', async () => {
    await ready;
    const e = await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Export Test','NIT-EXPORT-TEST') RETURNING id");
    empresaId = e.rows[0].id;
    const c = await pool.query("INSERT INTO categorias (empresa_id, nombre) VALUES ($1,'Bebidas') RETURNING id", [empresaId]);
    categoriaId = c.rows[0].id;
    for (let i = 1; i <= N; i += 1) {
        await pool.query(
            `INSERT INTO productos_producto
               (empresa_id, categoria_id, codigo, nombre, descripcion, precio_compra, precio, stock, activo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
                empresaId,
                i % 3 === 0 ? null : categoriaId,                 /* sin categoría -> 'General' */
                `PRD-${String(i).padStart(5, '0')}`,
                `Producto ${String(i).padStart(3, '0')}`,
                i % 5 === 0 ? null : `Detalle del producto ${i}`, /* descripción NULL a veces */
                1000 + i,                                         /* precio_compra */
                2000 + i * 10,                                    /* precio */
                i,                                                /* stock */
                i % 7 === 0 ? 0 : 1                               /* inactivo a veces */
            ]
        );
    }
});

async function exportarBuffer() {
    const libro = await exportService.inventario(empresaId);
    const buffer = await libro.xlsx.writeBuffer();
    const check = new ExcelJS.Workbook();
    await check.xlsx.load(buffer);
    return { libro, check, buffer };
}

test('exporta TODO el inventario, no solo la primera página', async () => {
    const { check } = await exportarBuffer();
    const hoja = check.worksheets[0];
    assert.equal(hoja.name, 'Inventario');
    assert.equal(hoja.rowCount - 1, N, 'filas de datos == total de productos');
    /* los de la "página 2" están (antes del fix se recortaba a 25) */
    const nombres = [];
    hoja.eachRow((row, n) => { if (n > 1) nombres.push(String(cell(row, 'nombre'))); });
    assert.ok(nombres.includes(`Producto ${String(N).padStart(3, '0')}`));
    assert.equal(nombres.length, N);
});

test('encabezados y orden idénticos a la plantilla; incluye precio_compra y precio', async () => {
    const { check } = await exportarBuffer();
    const hoja = check.worksheets[0];
    const headers = headerDe(hoja);
    assert.deepEqual(headers, [
        'codigo', 'nombre', 'categoria', 'precio_compra', 'precio', 'stock', 'descripcion', 'activo'
    ]);
    /* paridad con la plantilla descargable */
    const plBuf = await inventarioImportService.plantilla();
    const plWb = new ExcelJS.Workbook();
    await plWb.xlsx.load(plBuf);
    const plHoja = plWb.worksheets[0];
    assert.equal(plHoja.name, hoja.name);
    assert.deepEqual(headers, headerDe(plHoja));
    /* sin columnas extra de la exportación antigua */
    assert.ok(!headers.includes('ID'));
    assert.ok(!headers.includes('Creado'));
    assert.ok(!headers.includes('Producto'));
    /* numFmt de precios como la plantilla */
    assert.equal(hoja.getColumn('D').numFmt, '#,##0.00');
    assert.equal(hoja.getColumn('E').numFmt, '#,##0.00');
    /* estilos */
    assert.ok(hoja.views?.[0]?.state === 'frozen');
    /* tras recargar, ExcelJS normaliza autoFilter al rango "A1:H1" */
    assert.equal(String(hoja.autoFilter), 'A1:H1');
    /* sin fila EJEMPLO */
    assert.ok(!nombresIncludes(hoja, 'EJEMPLO'));
});

function nombresIncludes(hoja, texto) {
    let found = false;
    hoja.eachRow((row, n) => { if (n > 1 && String(cell(row, 'nombre')).includes(texto)) found = true; });
    return found;
}

test('precio_compra y precio son números correctos; activo 1/0; categoria General', async () => {
    const { check } = await exportarBuffer();
    const hoja = check.worksheets[0];
    /* orden ORDER BY p.nombre; producto 001 es i=1 */
    const primera = hoja.getRow(2);
    assert.equal(cell(primera, 'codigo'), 'PRD-00001');
    assert.equal(cell(primera, 'nombre'), 'Producto 001');
    assert.equal(cell(primera, 'categoria'), 'Bebidas');
    assert.equal(typeof cell(primera, 'precio_compra'), 'number');
    assert.equal(cell(primera, 'precio_compra'), 1001);
    assert.equal(typeof cell(primera, 'precio'), 'number');
    assert.equal(cell(primera, 'precio'), 2010);
    assert.equal(cell(primera, 'stock'), 1);
    assert.equal(cell(primera, 'activo'), 1);
    /* producto inactivo (i=7) -> activo 0 */
    let fila7 = null;
    hoja.eachRow((row, n) => { if (n > 1 && cell(row, 'codigo') === 'PRD-00007') fila7 = row; });
    assert.ok(fila7);
    assert.equal(cell(fila7, 'activo'), 0);
    /* sin categoría (i=3) -> 'General' */
    let fila3 = null;
    hoja.eachRow((row, n) => { if (n > 1 && cell(row, 'codigo') === 'PRD-00003') fila3 = row; });
    assert.equal(cell(fila3, 'categoria'), 'General');
    /* descripcion NULL -> '' */
    let fila5 = null;
    hoja.eachRow((row, n) => { if (n > 1 && cell(row, 'codigo') === 'PRD-00005') fila5 = row; });
    assert.equal(cell(fila5, 'descripcion'), '');
});

test('round-trip: el export se re-importa sin perder precio_compra/precio', async () => {
    const { buffer } = await exportarBuffer();
    const resumen = await inventarioImportService.importarInventario(empresaId, Buffer.from(buffer));
    assert.equal(resumen.omitidos, 0);
    assert.equal(resumen.creados, 0);
    assert.equal(resumen.actualizados, N);
    const fila = (await pool.query(
        "SELECT precio_compra, precio, activo FROM productos_producto WHERE empresa_id=$1 AND codigo='PRD-00001'",
        [empresaId]
    )).rows[0];
    assert.equal(Number(fila.precio_compra), 1001);
    assert.equal(Number(fila.precio), 2010);
    assert.equal(Number(fila.activo), 1);
});

test('sinPaginacion NO rompe el endpoint paginado: sin flag sigue LIMIT/OFFSET', async () => {
    const pag = await Reporte.inventario(empresaId);                 /* default 25 */
    assert.ok(pag.rows.length <= 25);
    assert.equal(pag.total, N);
    assert.equal(pag.pageSize, 25);
    const p100 = await Reporte.inventario(empresaId, { pageSize: 999 });
    assert.ok(p100.rows.length <= 100);                              /* maximo: 100 */
    const todo = await Reporte.inventario(empresaId, { sinPaginacion: true });
    assert.equal(todo.rows.length, N);
    assert.equal(todo.pageSize, N);
    /* el campo descripcion ahora viene en ambos modos */
    assert.ok('descripcion' in (todo.rows[0] || {}));
});
