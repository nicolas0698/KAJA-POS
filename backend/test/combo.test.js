/* COMBO: vender combo descuenta inventario de los COMPONENTES. */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Producto = require('../src/models/producto.model');
const Venta = require('../src/models/venta.model');

let empresaId, usuarioId, categoriaId;
const stock = async (id) => Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [id])).rows[0].stock);
const mk = async (nombre, precio, stockIni, extra = {}) => {
  const r = await pool.query(
    `INSERT INTO productos_producto (empresa_id, categoria_id, codigo, nombre, precio, stock, activo, es_combo)
     VALUES ($1,$2,$3,$4,$5,$6,1,$7) RETURNING id`,
    [empresaId, categoriaId, nombre, nombre, precio, stockIni, extra.es_combo ? 1 : 0]
  );
  return r.rows[0].id;
};

test('setup', async () => {
  await ready;
  const e = await pool.query('SELECT id FROM empresas WHERE es_casa = 1 LIMIT 1');
  empresaId = e.rows[0].id;
  usuarioId = (await pool.query('SELECT id FROM usuarios WHERE empresa_id=$1 LIMIT 1', [empresaId])).rows[0]?.id || null;
  categoriaId = (await pool.query('SELECT id FROM categorias WHERE empresa_id=$1 LIMIT 1', [empresaId])).rows[0].id;
});

test('crear combo con componentes (Producto.crear)', async () => {
  const a = await mk('CompA', 1000, 100);
  const b = await mk('CompB', 2000, 100);
  const res = await Producto.crear({ nombre: 'Combo AB', precio: 2500, stock: 0, es_combo: 1, combo_items: [{ producto_id: a, cantidad: 1 }, { producto_id: b, cantidad: 2 }] }, empresaId);
  const comboId = res.insertId;
  const items = (await pool.query('SELECT producto_id, cantidad FROM combo_items WHERE combo_id=$1', [comboId])).rows;
  assert.equal(items.length, 2);
  assert.equal(Number(items.find((i) => Number(i.producto_id) === a).cantidad), 1);
  assert.equal(Number(items.find((i) => Number(i.producto_id) === b).cantidad), 2);
});

test('vender combo N descuenta N*componente + N del producto principal (combo)', async () => {
  const a = await mk('C1', 1000, 50);
  const b = await mk('C2', 500, 50);
  const comboRes = await Producto.crear({ nombre: 'Combo X', precio: 2200, stock: 10, es_combo: 1, combo_items: [{ producto_id: a, cantidad: 1 }, { producto_id: b, cantidad: 3 }] }, empresaId);
  const comboId = comboRes.insertId;
  const comboStockAntes = await stock(comboId);

  const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: comboId, cantidad: 2 }], metodo_pago: 'EFECTIVO', aplicar_iva: false });
  // precio combo cobrado: 2 * 2200 = 4400
  assert.equal(Number(v.total), 4400);
  // componentes: A -2*1, B -2*3
  assert.equal(await stock(a), 48);
  assert.equal(await stock(b), 44);
  // producto principal (combo): -N (antes no se tocaba)
  assert.equal(await stock(comboId), comboStockAntes - 2, 'producto principal se descuenta N');
  // kardex VENTA sobre componentes + producto principal
  const movs = (await pool.query("SELECT producto_id, cantidad FROM movimientos_inventario WHERE referencia=$1 AND tipo='VENTA'", [v.numero_factura])).rows;
  assert.equal(movs.length, 3);
  assert.ok(movs.some((m) => Number(m.producto_id) === a && Number(m.cantidad) === 2));
  assert.ok(movs.some((m) => Number(m.producto_id) === b && Number(m.cantidad) === 6));
  assert.ok(movs.some((m) => Number(m.producto_id) === comboId && Number(m.cantidad) === 2));
  // venta_detalles: linea combo
  const det = (await pool.query('SELECT producto_id, cantidad FROM venta_detalles WHERE venta_id=$1', [v.id])).rows;
  assert.equal(det.length, 1);
  assert.equal(Number(det[0].producto_id), comboId);
  assert.equal(Number(det[0].cantidad), 2);
});

test('stock insuficiente de componente rechaza (atomico)', async () => {
  const a = await mk('C3', 1000, 1);
  const comboRes = await Producto.crear({ nombre: 'Combo Y', precio: 1000, stock: 0, es_combo: 1, combo_items: [{ producto_id: a, cantidad: 2 }] }, empresaId);
  await assert.rejects(() => Venta.crear({ empresaId, usuarioId, items: [{ producto_id: comboRes.insertId, cantidad: 1 }], aplicar_iva: false }), /[Ss]tock/);
  assert.equal(await stock(a), 1);
});

test('anular combo restaura stock de componentes + producto principal', async () => {
  const a = await mk('C4', 1000, 10);
  const comboRes = await Producto.crear({ nombre: 'Combo Z', precio: 1000, stock: 10, es_combo: 1, combo_items: [{ producto_id: a, cantidad: 2 }] }, empresaId);
  const comboId = comboRes.insertId;
  const comboAntes = await stock(comboId);
  const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: comboId, cantidad: 1 }], aplicar_iva: false });
  assert.equal(await stock(a), 8);
  assert.equal(await stock(comboId), comboAntes - 1);
  await Venta.anular(v.id, empresaId, usuarioId);
  assert.equal(await stock(a), 10, 'anular restaura componente');
  assert.equal(await stock(comboId), comboAntes, 'anular restaura producto principal');
});

test('no se permite combo anidado ni auto-inclusion', async () => {
  const a = await mk('C5', 1000, 10);
  const comboRes = await Producto.crear({ nombre: 'Combo W', precio: 1000, stock: 0, es_combo: 1, combo_items: [{ producto_id: a, cantidad: 1 }] }, empresaId);
  await assert.rejects(() => Producto.crear({ nombre: 'ComboAnidado', precio: 1, stock: 0, es_combo: 1, combo_items: [{ producto_id: comboRes.insertId, cantidad: 1 }] }, empresaId), /anidado/);
});
