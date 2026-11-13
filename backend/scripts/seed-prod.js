/* Seed de PRODUCCION: crea solo el usuario desarrollador (sin datos demo).
   Uso: pnpm -C backend seed:prod
   Requiere DEV_USER y DEV_PASSWORD en .env. */
const { pool, ready } = require('../src/db/pool');
const { runSeedDev } = require('../src/services/seedDev');

// Reutilizamos runSeedDev pero sin crear ventas demo: en produccion no queremos
// datos de prueba. Lo hacemos llamando a crearEmpresaCasa + usuario, sin ventas.
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');

const main = async () => {
  if (ready) await ready.catch(() => {});
  // crear empresa casa + dev user sin ventas demo
  const { crearEmpresaCasa } = require('../src/services/seedDev');
  const empresaId = await crearEmpresaCasa(pool);
  const rolResult = await pool.query("SELECT id FROM roles WHERE nombre = 'DESARROLLADOR'");
  const rolId = rolResult.rows?.[0]?.id ?? null;
  const hash = await bcrypt.hash(env.devPassword, 10);
  const usuario = env.devUser.trim();
  await pool.query(
    `INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol, rol_id, activo)
     VALUES ($1, $2, $3, $4, 'DESARROLLADOR', $5, 1)
     ON CONFLICT (usuario) DO UPDATE SET password = EXCLUDED.password, empresa_id = EXCLUDED.empresa_id, activo = 1`,
    [usuario, hash, 'Desarrollador KAJA', empresaId, rolId]
  );
  console.log(`[seed:prod] Usuario desarrollador listo: ${usuario} (empresa ${empresaId})`);
  console.log('[seed:prod] Sin datos demo. Crea empresas y usuarios desde el panel.');
};

main()
  .catch((e) => { console.error('[seed:prod] Error:', e.message); process.exitCode = 1; })
  .finally(async () => { await pool.end().catch(() => {}); });
