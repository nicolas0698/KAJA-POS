/* Verificacion rapida de la conexion y del esquema.
   `pnpm -C backend check` debe terminar con codigo 0. */
const { pool, ready } = require('./db/pool');
const env = require('./config/env');

async function main() {
  /* Con pg-mem las migraciones y el seed corren al inicializar el pool:
     esperarlos evita consultar tablas que aun no existen. */
  if (ready) await ready.catch(() => {});

  let version = { rows: [{ version: 'PostgreSQL (version no disponible)' }] };
  try {
    version = await pool.query('SELECT version() AS version');
  } catch {
    // pg-mem y otros motores ligeros pueden no implementar version().
  }
  const textoVersion = String(version.rows[0]?.version || 'PostgreSQL');
  const tablas = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  console.log('PostgreSQL:', textoVersion.split(',')[0]);
  console.log('Entorno:', env.nodeEnv);
  console.log('Pool max:', env.poolMax);
  console.log('Tablas publicas:', tablas.rows.map((r) => r.table_name).join(', ') || '(ninguna)');

  const requeridas = ['empresas', 'usuarios', 'roles', 'permisos', 'productos_producto', 'ventas'];
  const existentes = new Set(tablas.rows.map((r) => r.table_name));
  const faltantes = requeridas.filter((t) => !existentes.has(t));

  if (faltantes.length) {
    console.warn('Faltan tablas:', faltantes.join(', '));
    console.warn('Ejecuta: pnpm -C backend migrate');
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
