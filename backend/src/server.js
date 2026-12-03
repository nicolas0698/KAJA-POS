// Zona horaria del proceso (Vercel reserva `TZ`; KAJA usa NODE_TZ).
process.env.TZ = process.env.NODE_TZ || 'America/Bogota';

const env = require('./config/env');
const { createApp } = require('./app');
const { pool, ready } = require('./db/pool');
const logger = require('./utils/logger');

const app = createApp();

/* `ready` es el export del MODULO pool (no pool.ready): resuelve cuando
   terminan las migraciones y el seed en modo pg-mem. Antes se leia
   pool.ready (undefined) y el servidor escuchaba mientras el seed aun
   corria: los primeros logins fallaban con "credenciales incorrectas". */
const esperarListo = ready
  ? ready.catch((error) => {
      logger.error('error en migraciones/seed de desarrollo', { message: error.message });
    })
  : Promise.resolve();

const arrancar = async () => {
  if (env.migrateOnBoot && process.env.USE_PG_MEM !== 'true') {
    try {
      const migrate = require('./db/migrate');
      await migrate.up();
      logger.info('migraciones aplicadas al arrancar');
    } catch (e) {
      logger.error('fallo al migrar al arrancar', { message: e.message });
    }
  }
  await esperarListo;

  const server = app.listen(env.port, env.host, () => {
    logger.info('KAJA API escuchando', { host: env.host, port: env.port, env: env.nodeEnv });
  });

  server.on('error', (error) => {
    if (error && error.code === 'EADDRINUSE') {
      logger.error('puerto en uso', { port: env.port });
      process.exit(1);
    }
    throw error;
  });

  const shutdown = (signal) => {
    logger.info('shutdown', { signal });
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

arrancar().catch((e) => {
  logger.error('fallo al arrancar', { message: e.message, stack: e.stack });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('promesa sin manejar', { reason: reason?.message || String(reason) });
});
