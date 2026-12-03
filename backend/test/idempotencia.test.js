/* =========================================================================
   TEST DE IDEMPOTENCIA DE VENTAS (cola offline)
   -------------------------------------------------------------------------
   Simula el caso real del POS sin internet: el navegador encola la venta con
   un client_uuid y la reenvia (una o varias veces) cuando vuelve la red.
   El backend DEBE devolver la factura existente en vez de crear otra.

   Corre contra pg-mem (base en memoria) con las migraciones reales, asi que
   tambien valida que la migracion 0016 (client_uuid + indice unico) aplica.
   ========================================================================= */
process.env.USE_PG_MEM = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pool, ready } = require('../src/db/pool');
const Venta = require('../src/models/venta.model');

test('idempotencia: reenviar el mismo client_uuid no duplica la venta', async (t) => {
  await ready;

  const empresas = await pool.query("SELECT id FROM empresas WHERE es_casa = 1 LIMIT 1");
  const empresaId = empresas.rows[0].id;
  const usuarios = await pool.query('SELECT id FROM usuarios WHERE empresa_id = $1 LIMIT 1', [empresaId]);
  const usuarioId = usuarios.rows[0]?.id || null;
  const productos = await pool.query(
    'SELECT id, stock FROM productos_producto WHERE empresa_id = $1 AND activo = 1 ORDER BY id LIMIT 1',
    [empresaId]
  );
  const producto = productos.rows[0];
  assert.ok(producto, 'el seed debe crear al menos un producto');
  const stockInicial = Number(producto.stock);

  const clientUuid = `test-offline-${Date.now()}`;
  const payload = {
    empresaId,
    usuarioId,
    caja: 'Caja principal',
    items: [{ producto_id: producto.id, cantidad: 2 }],
    metodo_pago: 'EFECTIVO',
    clientUuid
  };

  await t.test('primer envio crea la factura', async () => {
    const venta = await Venta.crear(payload);
    assert.ok(venta.id, 'debe devolver el id de la venta');
    assert.ok(!venta.duplicada, 'la primera vez no es duplicada');
    assert.equal(venta.total > 0, true);

    const stock = await pool.query('SELECT stock FROM productos_producto WHERE id = $1', [producto.id]);
    assert.equal(Number(stock.rows[0].stock), stockInicial - 2, 'el stock se descuenta una vez');
  });

  await t.test('reenvio (respuesta perdida) devuelve la MISMA factura', async () => {
    const venta = await Venta.crear(payload);
    assert.equal(venta.duplicada, true, 'debe marcar duplicada');
    assert.ok(venta.id, 'debe devolver la venta existente');

    const stock = await pool.query('SELECT stock FROM productos_producto WHERE id = $1', [producto.id]);
    assert.equal(
      Number(stock.rows[0].stock),
      stockInicial - 2,
      'el stock NO debe descontarse dos veces'
    );
  });

  await t.test('tercer reenvio sigue devolviendo la misma factura', async () => {
    const primera = await Venta.crear(payload);
    const tercera = await Venta.crear(payload);
    assert.equal(tercera.duplicada, true);
    assert.equal(tercera.id, primera.id, 'siempre la misma factura');
  });

  await t.test('ventas sin client_uuid siguen funcionando (compatibilidad)', async () => {
    const sinUuid = { ...payload, clientUuid: undefined };
    const a = await Venta.crear(sinUuid);
    const b = await Venta.crear(sinUuid);
    assert.ok(!a.duplicada);
    assert.ok(!b.duplicada);
    assert.notEqual(a.id, b.id, 'sin client_uuid cada venta es nueva (como antes)');
  });

  await t.test('findByClientUuid localiza la venta registrada', async () => {
    const encontrada = await Venta.findByClientUuid(empresaId, clientUuid);
    assert.ok(encontrada, 'debe encontrar la venta por client_uuid');
    assert.ok(encontrada.numero_factura);
  });
});
