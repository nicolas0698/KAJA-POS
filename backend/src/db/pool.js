/* =========================================================================
   ADAPTADOR pg CON CONTRATO estilo mysql2
   -------------------------------------------------------------------------
   Soporta dos modos:
   - PostgreSQL real (por defecto): usa `pg` con DATABASE_URL.
   - pg-mem (in-memory): se activa con USE_PG_MEM=true para desarrollo local
     sin PostgreSQL instalado. No persiste datos entre reinicios.
   ========================================================================= */
const env = require('../config/env');

let pool, query, getConnection;
let readyPromise = null;

/* Helpers compartidos entre los dos modos (pg-mem y PostgreSQL real). */
function convertPlaceholders(sql) {
  let out = '';
  let index = 0;
  let param = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (index < sql.length) {
    const ch = sql[index];
    const next = sql[index + 1];

    if (inLineComment) { out += ch; if (ch === '\n') inLineComment = false; index += 1; continue; }
    if (inBlockComment) { out += ch; if (ch === '*' && next === '/') { out += next; index += 2; inBlockComment = false; continue; } index += 1; continue; }
    if (inSingle) { out += ch; if (ch === "'" && next === "'") { out += next; index += 2; continue; } if (ch === "'") inSingle = false; index += 1; continue; }
    if (inDouble) { out += ch; if (ch === '"' && next === '"') { out += next; index += 2; continue; } if (ch === '"') inDouble = false; index += 1; continue; }
    if (ch === '-' && next === '-') { inLineComment = true; out += ch + next; index += 2; continue; }
    if (ch === '/' && next === '*') { inBlockComment = true; out += ch + next; index += 2; continue; }
    if (ch === "'") { inSingle = true; out += ch; index += 1; continue; }
    if (ch === '"') { inDouble = true; out += ch; index += 1; continue; }
    if (ch === '?') { param += 1; out += `$${param}`; index += 1; continue; }
    out += ch;
    index += 1;
  }
  return out;
}

function prepararSql(sql) {
  const original = String(sql || '').trim().replace(/;\s*$/, '');
  let texto = convertPlaceholders(original);
  const esInsert = /^\s*insert\s+into\b/i.test(texto);
  if (esInsert && !/\breturning\b/i.test(texto)) {
    texto += ' RETURNING *';
  }
  return { texto, esInsert, original };
}

async function ejecutar(executor, sql, params = []) {
  const { texto, esInsert, original } = prepararSql(sql);
  const result = await executor.query(texto, Array.isArray(params) ? params : [params]);
  if (esInsert) {
    return [{ insertId: result.rows?.[0]?.id ?? null, affectedRows: result.rowCount, rowCount: result.rowCount, rows: result.rows }, undefined];
  }
  const SELECT_RE = /^\s*(select|with|show|explain|values)\b/i;
  if (SELECT_RE.test(original)) {
    return [result.rows, result.fields];
  }
  return [{ insertId: null, affectedRows: result.rowCount, rowCount: result.rowCount, rows: result.rows }, undefined];
}

if (process.env.USE_PG_MEM === 'true') {
  console.log('[pg-mem] Usando base de datos en memoria (no persistente).');
  const { newDb } = require('pg-mem');
  const db = newDb();
  // Funciones nativas que pg-mem no trae y que la app usa (check, reportes).
  db.public.registerFunction({ name: 'version', args: [], returns: 'text', implementation: () => 'PostgreSQL 16.0 (pg-mem, base en memoria)' });
  const adapter = db.adapters.createPg();
  pool = new adapter.Pool();

  query = (sql, params = []) => ejecutar(pool, sql, params);
  getConnection = async () => {
    const client = await pool.connect();
    let released = false;
    return {
      query: (sql, params = []) => ejecutar(client, sql, params),
      beginTransaction: () => client.query('BEGIN'),
      commit: () => client.query('COMMIT'),
      rollback: () => client.query('ROLLBACK'),
      release: () => { if (released) return; released = true; client.release(); }
    };
  };

  // Run migrations - strip unsupported features for pg-mem
  const fs = require('fs');
  const path = require('path');
  const migrationsDir = path.join(__dirname, '../../db/migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  /* `ready` resuelve cuando las migraciones y el seed de desarrollo
     terminaron. El server puede servir de una (los seeds son rapidos) y
     los scripts como seed-dev o check esperan esta promesa. */
  readyPromise = (async () => {
    for (const file of files) {
      let sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      // Remove function/trigger definitions that pg-mem doesn't support
      // Use [\s\S]*? with escaped $$ to match dollar-quoted strings
      sql = sql.replace(/CREATE OR REPLACE FUNCTION[\s\S]*?\$\$ LANGUAGE plpgsql;/gi, '');
      sql = sql.replace(/DROP TRIGGER IF EXISTS[^;]*;/gi, '');
      sql = sql.replace(/CREATE TRIGGER[\s\S]*?EXECUTE FUNCTION[^;]*;/gi, '');
      try {
        await pool.query(sql);
        console.log('[pg-mem] Migración aplicada:', file);
      } catch (e) {
        console.error('[pg-mem] Error en migración', file, ':', e.message.substring(0, 200));
      }
    }
    // Seed de desarrollo: empresa casa KAJA + usuario desarrollador.
    const { runSeedDev } = require('../services/seed-dev.service');
    await runSeedDev(pool);
  })();

  pool.getConnection = getConnection;
} else {
  const { Pool, types } = require('pg');
  types.setTypeParser(20, (value) => (value === null ? null : Number(value)));

  /* Zona horaria por conexion. `TZ` es reservada en Vercel, por eso se usa
     NODE_TZ; si no existe, en produccion asumimos Colombia (el producto es
     un POS colombiano) para no depender de configuracion manual.
     Se pasa como opcion de inicio de sesion (`-c timezone=...`) en vez de un
     handler `connect`, que provocaba una condicion de carrera con la primera
     consulta del pool. Verificado con el pooler de Supabase (puerto 6543). */
  const zonaHoraria = process.env.NODE_TZ || process.env.TZ || (env.isProd ? 'America/Bogota' : '');

  pool = new Pool({
    connectionString: env.databaseUrl,
    max: env.poolMax,
    ssl: env.databaseSsl ? { rejectUnauthorized: false } : false,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(zonaHoraria ? { options: `-c timezone=${zonaHoraria}` } : {})
  });
  pool.on('error', (error) => {
    console.error('[pg] error en cliente inactivo:', error.message);
  });

  query = (sql, params = []) => ejecutar(pool, sql, params);
  getConnection = async () => {
    const client = await pool.connect();
    let released = false;
    return {
      query: (sql, params = []) => ejecutar(client, sql, params),
      beginTransaction: () => client.query('BEGIN'),
      commit: () => client.query('COMMIT'),
      rollback: () => client.query('ROLLBACK'),
      release: () => { if (released) return; released = true; client.release(); }
    };
  };
  pool.getConnection = getConnection;
}

module.exports = { pool, query, getConnection, ready: readyPromise };
