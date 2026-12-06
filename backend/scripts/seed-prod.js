/* Seed de PRODUCCION: crea solo el usuario desarrollador (sin datos demo).
   Uso: pnpm -C backend seed:prod
   Requiere DEV_USER y DEV_PASSWORD en .env. */
const { pool, ready } = require('../src/db/pool');

// Reutilizamos runSeedDev pero sin crear ventas demo: en produccion no queremos
// datos de prueba. Lo hacemos llamando a crearEmpresaCasa + usuario, sin ventas.
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');

const main = async () => {
  if (ready) await ready.catch(() => {});
  // crear empresa casa + dev user sin ventas demo
  const { crearEmpresaCasa } = require('../src/services/seed-dev.service');
  const empresaId = await crearEmpresaCasa(pool);
  const usuario = env.devUser.trim();
  const existe = await pool.query('SELECT id FROM usuarios WHERE usuario = $1 LIMIT 1', [usuario]);
  if (existe.rows?.length) {
    /* NO destructivo: si el usuario ya existe, su contraseña y su estado no
       se tocan. Si se sobreescribieran aqui, cada reinicio del contenedor
       restauraria la clave de DEV_PASSWORD (envenenada en el repo) aunque el
       dev la haya cambiado o se haya desactivado la cuenta. */
    console.log(`[seed:prod] El usuario ${usuario} ya existe: contrasena y estado sin cambios.`);
    return;
  }
  const rolResult = await pool.query("SELECT id FROM roles WHERE nombre = 'DESARROLLADOR'");
  const rolId = rolResult.rows?.[0]?.id ?? null;
  const hash = await bcrypt.hash(env.devPassword, 10);
  await pool.query(
    `INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol, rol_id, activo)
     VALUES ($1, $2, $3, $4, 'DESARROLLADOR', $5, 1)`,
    [usuario, hash, 'Desarrollador KAJA', empresaId, rolId]
  );
  console.log(`[seed:prod] Usuario desarrollador creado: ${usuario} (empresa ${empresaId})`);
};

main()
  .catch((e) => { console.error('[seed:prod] Error:', e.message); process.exitCode = 1; })
  .finally(async () => { await pool.end().catch(() => {}); });
