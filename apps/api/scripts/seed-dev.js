/* Crea (o actualiza) el usuario desarrollador de la plataforma.
   Idempotente: se puede ejecutar varias veces.

   Uso:
     pnpm -C apps/api seed:dev
   Requiere DEV_USER y DEV_PASSWORD en .env.
*/
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');
const { pool } = require('../src/db/pool');

async function main() {
  const usuario = env.devUser.trim();
  const password = env.devPassword;

  if (!usuario || !password) {
    throw new Error('Define DEV_USER y DEV_PASSWORD en apps/api/.env');
  }
  if (password.length < 8) {
    throw new Error('DEV_PASSWORD debe tener al menos 8 caracteres');
  }

  const rolResult = await pool.query('SELECT id FROM roles WHERE nombre = $1', ['DESARROLLADOR']);
  const rolId = rolResult.rows[0]?.id ?? null;
  const hash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol, rol_id, activo)
     VALUES ($1, $2, $3, NULL, 'DESARROLLADOR', $4, 1)
     ON CONFLICT (usuario) DO UPDATE
       SET password = EXCLUDED.password,
           nombre = EXCLUDED.nombre,
           rol = 'DESARROLLADOR',
           rol_id = EXCLUDED.rol_id,
           activo = 1
     RETURNING id, usuario, rol`,
    [usuario, hash, 'Desarrollador KAJA', rolId]
  );

  const row = result.rows[0];
  console.log(`[seed:dev] Usuario listo: ${row.usuario} (id ${row.id}, rol ${row.rol})`);
}

main()
  .catch((error) => {
    console.error('[seed:dev] Error:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
