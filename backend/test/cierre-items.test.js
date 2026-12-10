/* CIERRE DE CAJA: snapshot de ITEMS por venta (migracion 0031).
 *
 * 1) Al cerrar se guarda `detalle_items` con productos/cantidades/montos.
 * 2) `detalleItemsVenta` lo devuelve para pintar el detalle en el panel.
 * 3) Cierres antiguos (sin snapshot) caen a `venta_detalles`.
 * 4) El detalle queda acotado a la empresa del cierre.
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Cierre = require('../src/models/cierre.model');

let empresaId;
let usuarioId;
let ventaId;
let cierreId;
let cierreVentaId;

test('setup: empresa con una venta y su detalle de productos', async () => {
  await ready;
  empresaId = (await pool.query(
    "INSERT INTO empresas (nombre, nit) VALUES ('Cierre Items','NIT-CIERRE-ITEMS') RETURNING id"
  )).rows[0].id;
  usuarioId = (await pool.query(
    "INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero Items',$1) RETURNING id",
    [empresaId]
  )).rows[0].id;
  const producto = (await pool.query(
    `INSERT INTO productos_producto (empresa_id, codigo, nombre, precio, precio_compra, stock, activo)
     VALUES ($1,'P-ITEMS','Producto Items',1000,400,10,1) RETURNING id`,
    [empresaId]
  )).rows[0];
  const venta = await pool.query(
    `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
     VALUES ($1,$2,'F-ITEMS','Caja principal','EFECTIVO',2000,0,2000,'EMITIDA',now()) RETURNING id`,
    [empresaId, usuarioId]
  );
  ventaId = venta.rows[0].id;
  await pool.query(
    `INSERT INTO venta_detalles (venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal)
     VALUES ($1,$2,'P-ITEMS','Producto Items',2,1000,2000)`,
    [ventaId, producto.id]
  );
});

test('al cerrar guarda detalle_items con los productos de cada venta', async () => {
  const cierre = await Cierre.crear({ empresaId, usuarioId });
  cierreId = cierre.id;

  const cv = await pool.query(
    'SELECT id, detalle_items FROM cierre_ventas WHERE cierre_id = $1',
    [cierreId]
  );
  assert.equal(cv.rows.length, 1);
  cierreVentaId = cv.rows[0].id;
  assert.ok(cv.rows[0].detalle_items, 'snapshot de items guardado');

  const items = JSON.parse(cv.rows[0].detalle_items);
  assert.equal(items.length, 1);
  assert.equal(items[0].nombre_producto, 'Producto Items');
  assert.equal(Number(items[0].cantidad), 2);
  assert.equal(Number(items[0].subtotal), 2000);

  const detalle = await Cierre.detalleItemsVenta(cierreId, empresaId, cierreVentaId);
  assert.equal(detalle.items.length, 1);
  assert.equal(detalle.items[0].cantidad, 2);
  assert.equal(detalle.items[0].precio_unitario, 1000);
  assert.equal(detalle.items[0].subtotal, 2000);
});

test('cierres antiguos sin snapshot caen a venta_detalles', async () => {
  await pool.query('UPDATE cierre_ventas SET detalle_items = NULL WHERE cierre_id = $1', [cierreId]);
  const detalle = await Cierre.detalleItemsVenta(cierreId, empresaId, cierreVentaId);
  assert.equal(detalle.items.length, 1);
  assert.equal(detalle.items[0].nombre_producto, 'Producto Items');
  assert.equal(detalle.items[0].cantidad, 2);
});

test('el detalle queda acotado a la empresa del cierre', async () => {
  const otro = await Cierre.detalleItemsVenta(cierreId, 999999, cierreVentaId);
  assert.equal(otro, null);
});
