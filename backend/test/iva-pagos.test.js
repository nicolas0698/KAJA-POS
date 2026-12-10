/* =========================================================================
   TESTS: IVA SELECCIONABLE + METODO BANCOLOMBIA + PAGO MIXTO + TOTALES
   Los valores del total deben coincidir: total == subtotal + iva == suma pagos.
   Corre contra pg-mem con migraciones reales.
   ========================================================================= */
process.env.USE_PG_MEM = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pool, ready } = require('../src/db/pool');
const Venta = require('../src/models/venta.model');
const Preventa = require('../src/models/preventa.model');

let empresaId;
let usuarioId;
let producto;

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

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

const precio = () => Number(producto.precio);

async function sumaPagos(ventaId) {
  const r = await pool.query('SELECT COALESCE(SUM(monto),0)::numeric AS s FROM venta_pagos WHERE venta_id=$1', [ventaId]);
  return round2(Number(r.rows[0].s));
}

test('IVA no automatico: aplicar_iva=false => iva=0, total=subtotal, iva_tasa=0', async () => {
  const v = await Venta.crear({
    empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }],
    metodo_pago: 'EFECTIVO', aplicar_iva: false
  });
  assert.equal(round2(v.iva), 0);
  assert.equal(round2(v.total), round2(v.subtotal));
  assert.equal(round2(v.total), precio());
  assert.equal(Number(v.iva_tasa), 0);
  assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02, 'pago suma total');
});

test('IVA no automatico: aplicar_iva omitido => sin IVA', async () => {
  const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], metodo_pago: 'EFECTIVO' });
  assert.equal(round2(v.iva), 0);
  assert.equal(Number(v.iva_tasa), 0);
  assert.equal(round2(v.total), round2(v.subtotal));
  assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02);
});

test('IVA seleccionable: aplicar_iva=true => aplica IVA empresa', async () => {
  const tasa = Number((await pool.query('SELECT iva_tasa FROM empresas WHERE id=$1', [empresaId])).rows[0].iva_tasa);
  const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], metodo_pago: 'EFECTIVO', aplicar_iva: true });
  const subtotal = round2(v.subtotal);
  assert.equal(round2(v.iva), round2(subtotal * tasa / 100));
  assert.equal(round2(v.total), round2(subtotal + round2(subtotal * tasa / 100)));
  assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02);
});

test('aplicar_iva=true respeta tasa de empresa distinta de 19', async () => {
  await pool.query('UPDATE empresas SET iva_tasa=5 WHERE id=$1', [empresaId]);
  try {
    const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], aplicar_iva: true });
    assert.equal(Number(v.iva_tasa), 5);
    assert.equal(round2(v.iva), round2(round2(v.subtotal) * 0.05));
    assert.equal(round2(v.total), round2(round2(v.subtotal) + round2(v.iva)));
    assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02);
  } finally {
    await pool.query('UPDATE empresas SET iva_tasa=19 WHERE id=$1', [empresaId]);
  }
});

test('metodo BANCOLOMBIA aceptado', async () => {
  const v = await Venta.crear({ empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], metodo_pago: 'BANCOLOMBIA', aplicar_iva: false });
  assert.equal(v.metodo_pago, 'BANCOLOMBIA');
  const pagos = await pool.query('SELECT metodo_pago FROM venta_pagos WHERE venta_id=$1', [v.id]);
  assert.equal(pagos.rows[0].metodo_pago, 'BANCOLOMBIA');
  assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02);
});

test('pago mixto con BANCOLOMBIA: suma==total, metodo MIXTO', async () => {
  const v = await Venta.crear({
    empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], aplicar_iva: false,
    metodo_pago: 'MIXTO',
    pagos: [
      { metodo_pago: 'EFECTIVO', monto: round2(precio() / 2) },
      { metodo_pago: 'BANCOLOMBIA', monto: round2(precio() - round2(precio() / 2)) }
    ]
  });
  assert.equal(v.metodo_pago, 'MIXTO');
  assert.equal(round2(v.total), precio());
  assert.ok(Math.abs((await sumaPagos(v.id)) - round2(v.total)) < 0.02);
  const metodos = (await pool.query('SELECT metodo_pago FROM venta_pagos WHERE venta_id=$1', [v.id])).rows.map((r) => r.metodo_pago).sort();
  assert.deepEqual(metodos, ['BANCOLOMBIA', 'EFECTIVO']);
});

test('pago mixto exacto en COP entero: 5750 + 4960 = 10710', async () => {
  const v = await Venta.crear({
    empresaId,
    usuarioId,
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: 5355 }],
    aplicar_iva: false,
    metodo_pago: 'MIXTO',
    pagos: [
      { metodo_pago: 'EFECTIVO', monto: 5750 },
      { metodo_pago: 'BANCOLOMBIA', monto: 4960 }
    ]
  });

  assert.equal(round2(v.total), 10710);
  assert.equal(v.metodo_pago, 'MIXTO');
  assert.ok(Math.abs((await sumaPagos(v.id)) - 10710) < 0.02);

  await assert.rejects(
    () => Venta.crear({
      empresaId,
      usuarioId,
      items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: 5355 }],
      aplicar_iva: false,
      metodo_pago: 'MIXTO',
      pagos: [
        { metodo_pago: 'EFECTIVO', monto: 5750 },
        { metodo_pago: 'BANCOLOMBIA', monto: 5000 }
      ]
    }),
    /suma=10750, total=10710/
  );
});

test('pago mixto con suma != total rechazado', async () => {
  await assert.rejects(
    () => Venta.crear({
      empresaId, usuarioId, items: [{ producto_id: producto.id, cantidad: 1 }], aplicar_iva: false,
      pagos: [{ metodo_pago: 'EFECTIVO', monto: precio() / 2 }]
    }),
    /pagos/i
  );
});

test('mesa sin IVA + pago mixto: preventa.total == venta.total == suma pagos', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 11, usuarioId });
  assert.equal(Number(mesa.aplicar_iva), 0); // mesa nueva arranca SIN IVA

  await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: precio() }],
    aplicar_iva: false
  });
  const totalMesa = round2(precio() * 2); // sin IVA

  const { preventa, venta } = await Preventa.cerrar({
    id: mesa.id, empresaId, usuarioId, metodo_pago: 'MIXTO', aplicar_iva: false,
    pagos: [
      { metodo_pago: 'EFECTIVO', monto: totalMesa / 2 },
      { metodo_pago: 'BANCOLOMBIA', monto: totalMesa - totalMesa / 2 }
    ]
  });

  assert.equal(preventa.estado, 'CERRADA');
  assert.equal(venta.metodo_pago, 'MIXTO');
  assert.equal(round2(Number(preventa.total)), totalMesa, 'preventa.total sin IVA');
  assert.equal(round2(Number(venta.total)), totalMesa, 'venta.total == preventa.total');
  assert.equal(round2(Number(venta.total)), totalMesa, 'suma pagos == total');
  assert.ok(Math.abs((await sumaPagos(venta.id)) - totalMesa) < 0.02);
  assert.equal(round2(Number(venta.iva)), 0);
});

test('mesa pago mixto con suma != total rechazado', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 12, usuarioId });
  await Preventa.editar(mesa.id, empresaId, { items: [{ producto_id: producto.id, cantidad: 1 }], aplicar_iva: false });
  await assert.rejects(
    () => Preventa.cerrar({
      id: mesa.id, empresaId, usuarioId, metodo_pago: 'MIXTO', aplicar_iva: false,
      pagos: [{ metodo_pago: 'EFECTIVO', monto: 1 }]
    }),
    /pagos/i
  );
});

test('mesa con IVA activado + pago mixto: total con IVA == suma pagos', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 12, usuarioId });
  const guardada = await Preventa.editar(mesa.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 2, precio_unitario: precio() }],
    aplicar_iva: true
  });
  const subtotal = round2(precio() * 2);
  const totalMesa = round2(subtotal + Math.round(subtotal * 0.19)); // COP entero + IVA 19
  assert.equal(round2(Number(guardada.total)), totalMesa, 'preventa.total con IVA == total');
  assert.equal(Number(guardada.aplicar_iva), 1);
  const resto = totalMesa - Math.floor(totalMesa / 2);

  const { preventa, venta } = await Preventa.cerrar({
    id: mesa.id, empresaId, usuarioId, metodo_pago: 'MIXTO', aplicar_iva: true,
    pagos: [
      { metodo_pago: 'EFECTIVO', monto: Math.floor(totalMesa / 2) },
      { metodo_pago: 'BANCOLOMBIA', monto: resto }
    ]
  });

  assert.equal(venta.metodo_pago, 'MIXTO');
  assert.equal(round2(Number(venta.total)), totalMesa, 'venta.total con IVA == total');
  assert.equal(round2(Number(preventa.total)), totalMesa);
  assert.ok(Math.abs((await sumaPagos(venta.id)) - totalMesa) < 0.02, 'suma pagos == total con IVA');
  assert.ok(round2(Number(venta.iva)) > 0, 'IVA aplicado');
});

test('mesa: monto que redondea a 0 no cuenta como pago', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 11, usuarioId });
  await Preventa.editar(mesa.id, empresaId, { items: [{ producto_id: producto.id, cantidad: 1 }], aplicar_iva: false });
  // suma cuadra con una fila que redondea a 0... pero monto<=0 rechaza
  await assert.rejects(
    () => Preventa.cerrar({
      id: mesa.id, empresaId, usuarioId, metodo_pago: 'MIXTO', aplicar_iva: false,
      pagos: [
        { metodo_pago: 'EFECTIVO', monto: Math.round(precio()) },
        { metodo_pago: 'BANCOLOMBIA', monto: 0 }
      ]
    }),
    /pagos/i
  );
});
