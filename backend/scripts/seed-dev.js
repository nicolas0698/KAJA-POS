/* Crea (o actualiza) el usuario desarrollador de la plataforma y su empresa
   casa matriz "KAJA". La logica vive en src/services/seed-dev.service.js para que el
   arranque con pg-mem reutilice exactamente el mismo seed.

   - Con PostgreSQL real: ejecuta el seed directo.
   - Con pg-mem (USE_PG_MEM=true): el pool ya aplico migraciones y seed al
     inicializarse (es la promesa `ready`); aqui solo se espera para que el
     script termine con exito visible. No re-seedea para evitar carreras.

   Idempotente: se puede ejecutar varias veces.
   Uso: pnpm -C backend seed:dev
   Requiere DEV_USER y DEV_PASSWORD en .env.
*/
const { pool, ready } = require('../src/db/pool');
const { runSeedDev } = require('../src/services/seed-dev.service');

const usarPgMem = process.env.USE_PG_MEM === 'true';

(async () => {
  try {
    if (usarPgMem && ready) {
      await ready;
    } else {
      await runSeedDev(pool);
    }
  } catch (error) {
    console.error('[seed:dev] Error:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
})();
