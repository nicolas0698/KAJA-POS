const env = require('./config/env');
const { createApp } = require('./app');
const { pool } = require('./db/pool');

const app = createApp();

/* pg-mem aplica migraciones y seed al inicializar el pool (promesa `ready`).
   Se espera antes de servir y se captura el error: si el seed falla, el
   motivo queda en consola pero la API sigue corriendo (mejor servir con
   esquema parcial que morir en silencio). Con PostgreSQL real `ready` es
   null y no se espera nada. */
const esperarListo = pool.ready
  ? pool.ready.catch((error) => {
      console.error('[api] ERROR en migraciones/seed de desarrollo:', error.message);
      console.error('[api] La API arranca igual, pero revisa el error arriba.');
    })
  : Promise.resolve();

const server = app.listen(env.port, env.host, () => {
  console.log(`[api] KAJA API escuchando en http://${env.host}:${env.port}`);
  console.log(`[api] Entorno: ${env.nodeEnv}`);
  console.log(`[api] Health: http://localhost:${env.port}/api/health`);
});

/* Puerto ocupado: mensaje humano en vez del stack de EADDRINUSE. */
server.on('error', (error) => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(`[api] El puerto ${env.port} ya esta en uso.`);
    console.error('[api] Cierra la otra instancia del backend (o cambia PORT en backend/.env) y vuelve a intentar.');
    process.exit(1);
  }
  throw error;
});

async function shutdown(signal) {
  console.log(`[api] ${signal} recibido, cerrando...`);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

/* Igual que arriba: un seed/migracion que falle no debe tumbar el proceso. */
process.on('unhandledRejection', (reason) => {
  console.error('[api] Promesa sin manejar (no fatal):', reason && reason.message ? reason.message : reason);
});
