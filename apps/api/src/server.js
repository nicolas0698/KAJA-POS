const env = require('./config/env');
const { createApp } = require('./app');
const { pool } = require('./db/pool');

const app = createApp();

const server = app.listen(env.port, env.host, () => {
  console.log(`[api] KAJA API escuchando en http://${env.host}:${env.port}`);
  console.log(`[api] Entorno: ${env.nodeEnv}`);
  console.log(`[api] Health: http://localhost:${env.port}/api/health`);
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
