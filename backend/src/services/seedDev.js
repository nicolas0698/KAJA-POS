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
  return row;
}

module.exports = { runSeedDev, crearEmpresaCasa, NIT_CASA };
