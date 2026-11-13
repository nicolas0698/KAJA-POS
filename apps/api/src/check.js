/* Verificacion rapida de la conexion y del esquema.
   `pnpm -C apps/api check` debe terminar con codigo 0. */
const { pool } = require('./db/pool');
const env = require('./config/env');

async function main() {
  const version = await pool.query('SELECT version() AS version');
  const tablas = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  console.log('PostgreSQL:', version.rows[0].version.split(',')[0]);
  console.log('Entorno:', env.nodeEnv);
  console.log('Pool max:', env.poolMax);
  console.log('Tablas publicas:', tablas.rows.map((r) => r.table_name).join(', ') || '(ninguna)');

  const requeridas = ['empresas', 'usuarios', 'roles', 'permisos', 'productos_producto', 'ventas'];
  const existentes = new Set(tablas.rows.map((r) => r.table_name));
  const faltantes = requeridas.filter((t) => !existentes.has(t));

  if (faltantes.length) {
    console.warn('Faltan tablas:', faltantes.join(', '));
    console.warn('Ejecuta: pnpm -C apps/api migrate');
    process.exitCode = 1;
    return;
  }

  console.log('Esquema base: OK');
}

main()
  .catch((error) => {
    console.error('Check fallo:', error?.message || error?.code || String(error));
    console.error('Verifica DATABASE_URL y que PostgreSQL este encendido.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
