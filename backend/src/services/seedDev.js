/* =========================================================================
   SEED DE DESARROLLO (compartido)
   -------------------------------------------------------------------------
   Crea el usuario desarrollador y su empresa casa matriz "KAJA". Lo usan:
   - `pnpm -C backend seed:dev` (script) contra PostgreSQL real o pg-mem.
   - El arranque con pg-mem (USE_PG_MEM=true), que re-seedea en cada
     reinicio porque la base vive en memoria.

   KAJA queda marcada con es_casa = 1: es la empresa interna de la
   plataforma (el dev la prueba y la edita todo), pero NO se lista como
   cliente en la seccion Empresas y no se puede eliminar ni desactivar.
   ========================================================================= */
const bcrypt = require('bcryptjs');
const env = require('../config/env');

const PRODUCTOS_DEMO = [
  { codigo: 'KJ-001', nombre: 'Audifonos KAJA Basic', precio_compra: 25000, precio: 45000, stock: 24 },
  { codigo: 'KJ-002', nombre: 'Cargador USB-C 20W', precio_compra: 18000, precio: 35000, stock: 40 },
  { codigo: 'KJ-003', nombre: 'Mouse inalambrico compacto', precio_compra: 22000, precio: 42000, stock: 18 },
  { codigo: 'KJ-004', nombre: 'Teclado mecanico 60%', precio_compra: 90000, precio: 155000, stock: 8 },
  { codigo: 'KJ-005', nombre: 'Cable HDMI 2m', precio_compra: 12000, precio: 25000, stock: 35 },
  { codigo: 'KJ-006', nombre: 'Power bank 10.000 mAh', precio_compra: 48000, precio: 89000, stock: 12 },
  { codigo: 'KJ-007', nombre: 'Soporte para celular', precio_compra: 6000, precio: 15000, stock: 50 },
  { codigo: 'KJ-008', nombre: 'Parlante Bluetooth mini', precio_compra: 38000, precio: 72000, stock: 15 }
];

const NIT_CASA = '900000001-1';

const validarCredenciales = () => {
  const usuario = (env.devUser || '').trim();
  const password = env.devPassword;
  if (!usuario || !password) {
    throw new Error('Define DEV_USER y DEV_PASSWORD en backend/.env');
  }
  if (password.length < 8) {
    throw new Error('DEV_PASSWORD debe tener al menos 8 caracteres');
  }
  return { usuario, password };
};

async function crearEmpresaCasa(pool) {
  const existente = await pool.query('SELECT id FROM empresas WHERE es_casa = 1 LIMIT 1');
  if (existente.rows?.length) {
    const row = existente.rows[0];
    console.log(`[seed:dev] Empresa matriz KAJA ya existe (id ${row.id})`);
    return row.id;
  }

  const hash = await bcrypt.hash(env.devPassword, 10);
  const result = await pool.query(
    `INSERT INTO empresas (nombre, nit, activo, password_hash, plan, limite_usuarios, es_casa)
     VALUES ('KAJA', $1, 1, $2, 'PRO', 100, 1)
     ON CONFLICT (nit) DO UPDATE SET es_casa = 1
     RETURNING id`,
    [NIT_CASA, hash]
  );
  const empresaId = result.rows?.[0]?.id ?? result.insertId;
  console.log(`[seed:dev] Empresa matriz KAJA creada (id ${empresaId}, NIT ${NIT_CASA}, clave de empresa = DEV_PASSWORD)`);

  /* Categoria General + productos demo solo en la primera creacion. */
  const cat = await pool.query(
    `INSERT INTO categorias (empresa_id, nombre, icono)
     VALUES ($1, 'General', 'fa-boxes-stacked')
     RETURNING id`,
    [empresaId]
  );
  const categoriaId = cat.rows?.[0]?.id ?? cat.insertId;
  for (const p of PRODUCTOS_DEMO) {
    await pool.query(
      `INSERT INTO productos_producto
        (empresa_id, codigo, nombre, categoria_id, precio_compra, precio, stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (empresa_id, codigo) DO NOTHING`,
      [empresaId, p.codigo, p.nombre, categoriaId, p.precio_compra, p.precio, p.stock]
    );
  }
  console.log(`[seed:dev] Categoria General + ${PRODUCTOS_DEMO.length} productos demo`);
  return empresaId;
}

const IVA_RATE = 0.19;

/* Ventas de demostracion para que el dashboard abra con datos reales
   (KPIs, graficos y actividad reciente) en cuanto entra el desarrollador.
   Solo se crean si la empresa no tiene ninguna venta aun. Se reparten en
   los ultimos 7 dias, con una anulada para ver tambien ese estado. */
async function crearVentasDemo(pool, empresaId, usuarioId) {
  const existentes = await pool.query('SELECT COUNT(*) AS total FROM ventas WHERE empresa_id = $1', [empresaId]);
  const total = Number(existentes.rows?.[0]?.total ?? existentes[0]?.total ?? 0);
  if (total > 0) return 0;

  const prods = await pool.query(
    'SELECT id, codigo, nombre, precio, stock FROM productos_producto WHERE empresa_id = $1 ORDER BY id',
    [empresaId]
  );
  const productos = prods.rows?.length ? prods.rows : prods;
  if (!productos.length) return 0;

  const METODOS = ['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'TARJETA'];
  /* 10 ventas: dia (0..6 dias atras), cantidad de items por venta. */
  const plan = [0, 0, 1, 1, 2, 3, 4, 5, 6, 6];
  const porDia = new Map();
  plan.forEach((diasAtras) => porDia.set(diasAtras, (porDia.get(diasAtras) || 0) + 1));

  let creadas = 0;
  let anuladas = 0;
  for (const [diasAtras, cuantas] of porDia) {
    for (let n = 0; n < cuantas; n += 1) {
      /* Elegir 1-3 productos distintos y cantidades 1-3. */
      const items = [];
      const usados = new Set();
      const cuantos = 1 + Math.floor(Math.random() * 3);
      while (items.length < cuantos && usados.size < productos.length) {
        const p = productos[Math.floor(Math.random() * productos.length)];
        if (usados.has(p.id)) continue;
        usados.add(p.id);
        items.push({ p, cantidad: 1 + Math.floor(Math.random() * 3) });
      }

      const subtotal = roundMoney(items.reduce((s, it) => s + it.p.precio * it.cantidad, 0));
      const iva = roundMoney(subtotal * IVA_RATE);
      const total = roundMoney(subtotal + iva);
      const fecha = new Date(Date.now() - diasAtras * 24 * 60 * 60 * 1000 - n * 3600_000);
      const stamp = fecha.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const esAnulada = diasAtras === 4 && n === 0; /* una venta anulada de muestra */
      const estado = esAnulada ? 'ANULADA' : 'EMITIDA';

      const ventaResult = await pool.query(
        `INSERT INTO ventas
          (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion, fecha_anulacion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          empresaId,
          usuarioId,
          `FAC-${stamp}-${100 + creadas}`,
          'CAJA-1',
          METODOS[creadas % METODOS.length],
          subtotal,
          iva,
          total,
          estado,
          fecha.toISOString(),
          esAnulada ? fecha.toISOString() : null
        ]
      );
      const ventaId = ventaResult.rows?.[0]?.id ?? ventaResult.insertId;

      for (const it of items) {
        await pool.query(
          `INSERT INTO venta_detalles (venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [ventaId, it.p.id, it.p.codigo, it.p.nombre, it.cantidad, it.p.precio, roundMoney(it.p.precio * it.cantidad)]
        );
        /* Stock y movimiento: delta se aplica al stock final calculado en
           JS (portable con pg-mem). Anulada: la salida se cancela. */
        if (!esAnulada) {
          await ajustarStock(pool, it.p.id, empresaId, -it.cantidad);
          await pool.query(
            `INSERT INTO movimientos_inventario (empresa_id, producto_id, usuario_id, tipo, cantidad, referencia)
             VALUES ($1, $2, $3, 'VENTA', $4, $5)`,
            [empresaId, it.p.id, usuarioId, it.cantidad, `FAC-${stamp}-${100 + creadas}`]
          );
        }
      }
      creadas += 1;
      if (esAnulada) anuladas += 1;
    }
  }
  console.log(`[seed:dev] ${creadas} ventas demo (incluye ${anuladas} anulada) en los ultimos 7 dias`);
  return creadas;
}

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/* Ajusta el stock con valor absoluto calculado en JS (pg-mem evalua mal
   `stock - ?`). Igual al helper de venta.model.js pero sobre un pool. */
async function ajustarStock(pool, productoId, empresaId, delta) {
  const actual = await pool.query(
    'SELECT stock FROM productos_producto WHERE id = $1 AND empresa_id = $2',
    [productoId, empresaId]
  );
  const rows = actual.rows?.length ? actual.rows : actual;
  const nuevo = Math.max(0, Math.trunc(Number(rows[0]?.stock ?? 0)) + Math.trunc(delta));
  await pool.query('UPDATE productos_producto SET stock = $1 WHERE id = $2 AND empresa_id = $3', [
    nuevo,
    productoId,
    empresaId
  ]);
}

async function runSeedDev(pool) {
  const { usuario, password } = validarCredenciales();
  const empresaId = await crearEmpresaCasa(pool);

  const rolResult = await pool.query('SELECT id FROM roles WHERE nombre = $1', ['DESARROLLADOR']);
  const rolId = rolResult.rows?.[0]?.id ?? null;
  const hash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol, rol_id, activo)
     VALUES ($1, $2, $3, $4, 'DESARROLLADOR', $5, 1)
     ON CONFLICT (usuario) DO UPDATE
       SET password = EXCLUDED.password,
           nombre = EXCLUDED.nombre,
           rol = 'DESARROLLADOR',
           rol_id = EXCLUDED.rol_id,
           empresa_id = EXCLUDED.empresa_id,
           activo = 1
     RETURNING id, usuario, rol, empresa_id`,
    [usuario, hash, 'Desarrollador KAJA', empresaId, rolId]
  );

  const row = result.rows?.[0];
  if (!row) throw new Error('No se pudo crear/actualizar el usuario desarrollador');
  console.log(`[seed:dev] Usuario listo: ${row.usuario} (id ${row.id}, rol ${row.rol}, empresa ${row.empresa_id})`);

  await crearVentasDemo(pool, empresaId, row.id);
  return row;
}

module.exports = { runSeedDev, crearEmpresaCasa, NIT_CASA };
