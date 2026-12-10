/* =========================================================================
   TESTS: FACTURA DE PREVENTA POR MESA + FACTURA DE COMPRA + AJUSTE STOCK
   Corre contra pg-mem con migraciones reales.
   ========================================================================= */
process.env.USE_PG_MEM = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pool, ready } = require('../src/db/pool');
const Preventa = require('../src/models/preventa.model');
const FacturaCompra = require('../src/models/facturaCompra.model');
const Venta = require('../src/models/venta.model');
const { ajustarInventario } = require('../src/services/inventario.service');

let empresaId;
let usuarioId;
let producto;

test('setup', async () => {
  await ready;
  const empresas = await pool.query('SELECT id FROM empresas WHERE es_casa = 1 LIMIT 1');
  empresaId = empresas.rows[0].id;
  const usuarios = await pool.query('SELECT id FROM usuarios WHERE empresa_id = $1 LIMIT 1', [empresaId]);
  usuarioId = usuarios.rows[0]?.id || null;
  const productos = await pool.query(
    'SELECT id, stock, precio FROM productos_producto WHERE empresa_id = $1 AND activo = 1 ORDER BY id LIMIT 1',
    [empresaId]
  );
  producto = productos.rows[0];
  assert.ok(producto, 'seed crea un producto');
});

test('mesas: 12 por empresa', async () => {
  const mesas = await Preventa.listarMesas(empresaId);
  assert.equal(mesas.length, 12);
  assert.equal(Number(mesas[0].numero), 1);
  assert.equal(Number(mesas[11].numero), 12);
});

test('preventa editable NO toca stock; al cerrar descuenta UNA vez', async () => {
  const stockInicial = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);

  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 1, usuarioId });
  assert.equal(mesa.estado, 'ABIERTA');

  // reabrir la misma mesa devuelve la MISMA preventa (una por mesa)
  const reabierta = await Preventa.abrirMesa({ empresaId, mesaNumero: 1, usuarioId });
  assert.equal(reabierta.id, mesa.id);

  // editar items + precio: NO toca stock
  const editada = await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: Number(producto.precio) }]
  });
  assert.equal(editada.detalles.length, 1);
  const stockTrasEditar = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);
  assert.equal(stockTrasEditar, stockInicial, 'editar preventa no descuenta stock');

  // IVA APAGADO POR DEFECTO: mesa nueva sin IVA -> total = subtotal
  const subtotal = Number(producto.precio) * 2;
  assert.equal(Number(mesa.aplicar_iva), 0, 'mesa nueva sin IVA por defecto');
  assert.ok(Math.abs(Number(editada.total) - subtotal) < 0.02, 'total == subtotal sin IVA');
  assert.equal(Number(editada.iva), 0);
  assert.equal(Number(editada.iva_tasa), 0);

  // activar IVA con un clic (aplicar_iva=true): total = subtotal + IVA 19
  const conIva = await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: Number(producto.precio) }],
    aplicar_iva: true
  });
  assert.equal(Number(conIva.aplicar_iva), 1);
  assert.ok(Math.abs(Number(conIva.total) - round(subtotal * 1.19)) < 0.02);
  assert.equal(Number(conIva.iva_tasa), 19);

  // desactivar IVA: total = subtotal
  const sinIva = await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: Number(producto.precio) }],
    aplicar_iva: false
  });
  assert.equal(Number(sinIva.aplicar_iva), 0);
  assert.ok(Math.abs(Number(sinIva.total) - subtotal) < 0.02, 'sin IVA total == subtotal');
  assert.equal(Number(sinIva.iva), 0);
  assert.equal(Number(sinIva.iva_tasa), 0);

  // cerrar crea venta EMITIDA y descuenta UNA vez
  const { preventa, venta } = await Preventa.cerrar({ id: mesa.id, empresaId, usuarioId, metodo_pago: 'EFECTIVO' });
  assert.equal(preventa.estado, 'CERRADA');
  assert.equal(venta.estado, 'EMITIDA');
  assert.equal(Number(preventa.venta_id), Number(venta.id));
  const stockTrasCerrar = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);
  assert.equal(stockTrasCerrar, stockInicial - 2, 'al cerrar descuenta 2 una sola vez');

  // kardex VENTA
  const mov = await pool.query(
    "SELECT COUNT(*)::int AS n FROM movimientos_inventario WHERE producto_id=$1 AND tipo='VENTA' AND referencia=$2",
    [producto.id, venta.numero_factura]
  );
  assert.equal(mov.rows[0].n, 1);

  // no se puede re-cerrar
  await assert.rejects(() => Preventa.cerrar({ id: mesa.id, empresaId, usuarioId }), /ABIERTA/);
});

test('preventa cancelar no toca stock', async () => {
  const stockInicial = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 3, usuarioId });
  await Preventa.editar(mesa.id, empresaId, { items: [{ producto_id: producto.id, cantidad: 1 }] });
  const cancelada = await Preventa.cancelar(mesa.id, empresaId);
  assert.equal(cancelada.estado, 'CANCELADA');
  const stock = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);
  assert.equal(stock, stockInicial);
});

test('factura de compra: aumenta stock, actualiza precio_compra, movimiento ENTRADA', async () => {
  const antes = await pool.query('SELECT stock, precio_compra FROM productos_producto WHERE id=$1', [producto.id]);
  const stockAntes = Number(antes.rows[0].stock);

  const r = await FacturaCompra.crear({
    empresaId, usuarioId, proveedor: 'Prov', numeroFactura: 'FC-TEST',
    items: [{ producto_id: producto.id, cantidad: 5, precio: 1234 }]
  });
  assert.equal(r.items, 1);
  assert.equal(r.unidades, 5, 'devuelve unidades totales');
  assert.equal(r.detalles.length, 1, 'devuelve el detalle de la factura');
  assert.equal(r.impacto.length, 1, 'devuelve el impacto en inventario');
  assert.equal(Number(r.impacto[0].stock_antes), stockAntes);
  assert.equal(Number(r.impacto[0].stock_despues), stockAntes + 5);
  assert.equal(Number(r.impacto[0].costo_despues), 1234);

  const listado = await FacturaCompra.listar(empresaId);
  const fila = listado.find((f) => Number(f.id) === Number(r.id));
  assert.ok(fila, 'la factura aparece en el historial');
  assert.equal(Number(fila.unidades), 5, 'el historial trae unidades');
  assert.equal(Number(fila.lineas), 1, 'el historial trae lineas');

  const despues = await pool.query('SELECT stock, precio_compra FROM productos_producto WHERE id=$1', [producto.id]);
  assert.equal(Number(despues.rows[0].stock), stockAntes + 5, 'aumenta stock');
  assert.ok(Math.abs(Number(despues.rows[0].precio_compra) - 1234) < 0.02, 'actualiza precio_compra');

  const mov = await pool.query(
    "SELECT COUNT(*)::int AS n FROM movimientos_inventario WHERE producto_id=$1 AND tipo='ENTRADA'",
    [producto.id]
  );
  assert.ok(mov.rows[0].n >= 1);
});

test('ajuste de inventario +/- no permite negativo; registra AJUSTE', async () => {
  const stock0 = Number((await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock);

  const up = await ajustarInventario({ empresaId, productoId: producto.id, delta: 4, motivo: 'conteo', usuarioId });
  assert.equal(up.stockNuevo, stock0 + 4);

  const down = await ajustarInventario({ empresaId, productoId: producto.id, delta: -2, usuarioId });
  assert.equal(down.stockNuevo, stock0 + 2);

  await assert.rejects(() => ajustarInventario({ empresaId, productoId: producto.id, delta: -99999, usuarioId }), /[Ss]tock/);
  await assert.rejects(() => ajustarInventario({ empresaId, productoId: producto.id, delta: 0, usuarioId }), /distinto de 0/);

  const mov = await pool.query(
    "SELECT COUNT(*)::int AS n FROM movimientos_inventario WHERE producto_id=$1 AND tipo='AJUSTE'",
    [producto.id]
  );
  assert.ok(mov.rows[0].n >= 2);
});

test('dos cierres consecutivos aparecen como ventas distintas', async () => {
  const mesa4 = await Preventa.abrirMesa({ empresaId, mesaNumero: 4, usuarioId });
  await Preventa.editar(mesa4.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 1, precio_unitario: Number(producto.precio) }],
    aplicar_iva: false
  });
  const cierre4 = await Preventa.cerrar({
    id: mesa4.id,
    empresaId,
    usuarioId,
    metodo_pago: 'EFECTIVO',
    aplicar_iva: false
  });

  const mesa5 = await Preventa.abrirMesa({ empresaId, mesaNumero: 5, usuarioId });
  await Preventa.editar(mesa5.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 1, precio_unitario: Number(producto.precio) }],
    aplicar_iva: false
  });
  const cierre5 = await Preventa.cerrar({
    id: mesa5.id,
    empresaId,
    usuarioId,
    metodo_pago: 'EFECTIVO',
    aplicar_iva: false
  });

  assert.notEqual(cierre4.venta.id, cierre5.venta.id);
  assert.equal(cierre4.venta.estado, 'EMITIDA');
  assert.equal(cierre5.venta.estado, 'EMITIDA');

  const listado = await Venta.listar(empresaId, { page: 1, pageSize: 100 });
  const ids = new Set(listado.rows.map((venta) => Number(venta.id)));
  assert.equal(ids.has(Number(cierre4.venta.id)), true);
  assert.equal(ids.has(Number(cierre5.venta.id)), true);

  await pool.query(
    "UPDATE preventas SET venta_id=NULL WHERE id=$1 OR id=$2",
    [mesa4.id, mesa5.id]
  );

  await pool.query(
    `UPDATE preventas
        SET venta_id = (SELECT id FROM ventas WHERE empresa_id=$1 AND client_uuid=$2 LIMIT 1)
      WHERE id=$3`,
    [empresaId, `preventa-${mesa4.id}`, mesa4.id]
  );
  await pool.query(
    `UPDATE preventas
        SET venta_id = (SELECT id FROM ventas WHERE empresa_id=$1 AND client_uuid=$2 LIMIT 1)
      WHERE id=$3`,
    [empresaId, `preventa-${mesa5.id}`, mesa5.id]
  );

  const conciliadas = await pool.query(
    'SELECT venta_id FROM preventas WHERE id=$1 OR id=$2',
    [mesa4.id, mesa5.id]
  );
  assert.equal(conciliadas.rows.length, 2);
  assert.ok(conciliadas.rows.every((fila) => fila.venta_id != null));

  const duplicados = await pool.query(
    "SELECT COUNT(*)::int AS n FROM ventas WHERE empresa_id=$1 AND client_uuid IN ($2, $3)",
    [empresaId, `preventa-${mesa4.id}`, `preventa-${mesa5.id}`]
  );
  assert.equal(duplicados.rows[0].n, 2);
});

test('pago mixto con residual de decimales (2 decimales): ajusta automatico, suma==total', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 6, usuarioId });
  await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 1, precio_unitario: Number(producto.precio) }],
    aplicar_iva: false
  });
  const total = round(Number((await pool.query('SELECT total FROM preventas WHERE id=$1', [mesa.id])).rows[0].total));

  /* Pagos mixtos con 2 decimales y residual de +0.01 en el ultimo. */
  const pagos = [
    { metodo_pago: 'EFECTIVO', monto: round(total / 2) },
    { metodo_pago: 'NEQUI', monto: round(total - round(total / 2) + 0.01) }
  ];

  const cierre = await Preventa.cerrar({ id: mesa.id, empresaId, usuarioId, metodo_pago: 'MIXTO', pagos, aplicar_iva: false });
  const vid = cierre.venta.id;

  const sumaPagos = await pool.query('SELECT COALESCE(SUM(monto),0)::float AS s FROM venta_pagos WHERE venta_id=$1', [vid]);
  const ventaTotal = await pool.query('SELECT total::float AS t FROM ventas WHERE id=$1', [vid]);
  assert.ok(Math.abs(Number(sumaPagos.rows[0].s) - Number(ventaTotal.rows[0].t)) < 0.001, 'suma(venta_pagos)==ventas.total');
  assert.ok(Math.abs(Number(sumaPagos.rows[0].s) - total) < 0.001, 'suma==total de la mesa');
});

function round(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
