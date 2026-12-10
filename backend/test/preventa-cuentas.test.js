/* =========================================================================
   TESTS: SUB-CUENTAS POR MESA, COBRO PARCIAL Y TRASLADO ENTRE MESAS.
   Corre contra pg-mem con migraciones reales.
   ========================================================================= */
process.env.USE_PG_MEM = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pool, ready } = require('../src/db/pool');
const Preventa = require('../src/models/preventa.model');

let empresaId;
let usuarioId;
let producto;
let mesa1Id;

const precio = () => Number(producto.precio);
const stockActual = async () => Number(
  (await pool.query('SELECT stock FROM productos_producto WHERE id=$1', [producto.id])).rows[0].stock
);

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

test('mesa nueva arranca sin IVA y con Cuenta 1', async () => {
  const mesa = await Preventa.abrirMesa({ empresaId, mesaNumero: 1, usuarioId });
  mesa1Id = mesa.id;
  assert.equal(Number(mesa.aplicar_iva), 0, 'IVA apagado por defecto');
  assert.equal(Number(mesa.iva), 0);
  assert.equal(Number(mesa.iva_tasa), 0);
  assert.equal(mesa.cuentas.length, 1);
  assert.equal(Number(mesa.cuentas[0].numero), 1);
  assert.equal(mesa.cuentas[0].estado, 'ABIERTA');
});

test('crear Cuenta 2 y guardar productos por cuenta', async () => {
  let mesa = await Preventa.crearCuenta({ id: mesa1Id, empresaId });
  assert.equal(mesa.cuentas.length, 2);

  const guardada = await Preventa.editar(mesa1Id, empresaId, {
    items: [
      { producto_id: producto.id, cantidad: 1, precio_unitario: precio(), cuenta: 1 },
      { producto_id: producto.id, cantidad: 2, precio_unitario: precio(), cuenta: 2 }
    ]
  });

  assert.equal(guardada.detalles.length, 2);
  assert.equal(guardada.detalles.filter((d) => Number(d.cuenta) === 1).length, 1);
  assert.equal(guardada.detalles.filter((d) => Number(d.cuenta) === 2).length, 1);
  assert.equal(Number(guardada.subtotal), precio() * 3);
  assert.equal(Number(guardada.iva), 0, 'sin IVA por defecto');
  assert.equal(Number(guardada.total), precio() * 3);
  assert.equal(await stockActual(), Number(producto.stock), 'editar preventa no toca stock');
});

test('cobrar Cuenta 1 descuenta solo sus productos y deja la mesa abierta', async () => {
  const stockAntes = await stockActual();
  const { preventa, venta } = await Preventa.cerrarCuenta({
    id: mesa1Id, empresaId, usuarioId, cuenta: 1, metodo_pago: 'EFECTIVO'
  });

  assert.equal(Number(venta.subtotal), precio());
  assert.equal(Number(venta.total), precio());
  assert.equal(await stockActual(), stockAntes - 1, 'solo descuenta la cantidad de la Cuenta 1');
  assert.equal(preventa.estado, 'ABIERTA', 'la mesa sigue abierta con la Cuenta 2');
  assert.equal(preventa.detalles.length, 1);
  assert.equal(Number(preventa.total), precio() * 2);
  const cuenta1 = preventa.cuentas.find((c) => Number(c.numero) === 1);
  assert.equal(cuenta1.estado, 'CERRADA');
  assert.equal(Number(cuenta1.venta_id), Number(venta.id));
});

test('trasladar Cuenta 2 de Mesa 1 a Mesa 2 no cobra ni mueve stock', async () => {
  const stockAntes = await stockActual();
  const r = await Preventa.trasladarCuenta({
    id: mesa1Id, empresaId, usuarioId, cuenta: 2, mesaDestino: 2
  });

  assert.equal(Number(r.cuenta_destino), 1);
  assert.equal(r.destino.detalles.length, 1);
  assert.equal(Number(r.destino.detalles[0].cantidad), 2);
  assert.equal(Number(r.destino.detalles[0].cuenta), 1);
  assert.equal(Number(r.destino.total), precio() * 2);
  assert.equal(Number(r.destino.cuentas[0].origen_mesa_numero), 1);
  assert.equal(r.origen.detalles.length, 0, 'Mesa 1 queda vacía');
  assert.equal(r.origen.estado, 'ABIERTA');
  assert.ok(r.origen.cuentas.some((c) => c.estado === 'ABIERTA'), 'Mesa 1 conserva una cuenta operable');
  assert.equal(await stockActual(), stockAntes, 'traslado no toca stock');
});

test('cobrar la cuenta trasladada cierra la mesa destino', async () => {
  const destino = (await pool.query(
    `SELECT p.id FROM preventas p INNER JOIN mesas m ON m.id = p.mesa_id
      WHERE p.estado = 'ABIERTA' AND p.empresa_id = $1 AND m.numero = 2 LIMIT 1`,
    [empresaId]
  )).rows[0];
  assert.ok(destino, 'Mesa 2 tiene preventa abierta con la cuenta trasladada');

  const stockAntes = await stockActual();
  const { preventa, venta } = await Preventa.cerrarCuenta({
    id: destino.id, empresaId, usuarioId, cuenta: 1, metodo_pago: 'EFECTIVO'
  });

  assert.equal(Number(venta.total), precio() * 2);
  assert.equal(await stockActual(), stockAntes - 2);
  assert.equal(preventa.estado, 'CERRADA');
});

test('renombrar mesa y validaciones de traslado', async () => {
  const mesa = await Preventa.renombrarMesa(empresaId, 3, '  Terraza  ');
  assert.equal(mesa.nombre, 'Terraza');

  const lista = await Preventa.listarMesas(empresaId);
  const mesa3 = lista.find((m) => Number(m.numero) === 3);
  assert.equal(mesa3.nombre, 'Terraza');

  const abierta = await Preventa.abrirMesa({ empresaId, mesaNumero: 4, usuarioId });
  await Preventa.editar(abierta.id, empresaId, {
    items: [{ producto_id: producto.id, cantidad: 1, precio_unitario: precio(), cuenta: 1 }]
  });

  await assert.rejects(
    () => Preventa.trasladarCuenta({ id: abierta.id, empresaId, usuarioId, cuenta: 1, mesaDestino: 4 }),
    /pertenece/i,
    'no se puede trasladar a la misma mesa'
  );
});
