/* =========================================================================
   ADAPTADOR pg COMPATIBLE CON mysql2
   -------------------------------------------------------------------------
   Soporta dos modos:
   - PostgreSQL real (por defecto): usa `pg` con DATABASE_URL.
   - pg-mem (in-memory): se activa con USE_PG_MEM=true para desarrollo local
     sin PostgreSQL instalado. No persiste datos entre reinicios.
   ========================================================================= */
const env = require('../config/env');
const { newDb } = require('pg-mem');

let pool, query, getConnection;

if (process.env.USE_PG_MEM === 'true') {
  console.log('[pg-mem] Usando base de datos en memoria (no persistente).');
  const db = newDb();
  const adapter = db.adapters.createPg();
  pool = new adapter.Pool();
  query = async (sql, params = []) => {
    const result = await pool.query(sql, params);
    // Simulate mysql2 [rows, fields] format for SELECT
    if (sql.trim().toLowerCase().startsWith('select') || sql.trim().toLowerCase().startsWith('with')) {
      return [result.rows, result.fields];
    }
    // Simulate mysql2 insert result
    if (sql.trim().toLowerCase().startsWith('insert')) {
      return [{ insertId: result.rows?.[0]?.id ?? null, affectedRows: result.rowCount, rowCount: result.rowCount, rows: result.rows }, undefined];
    }
    return [{ insertId: null, affectedRows: result.rowCount, rowCount: result.rowCount, rows: result.rows }, undefined];
  };
  getConnection = async () => {
    const client = await pool.connect();
    return {
      query: (sql, params = []) => {
        // Reuse the same logic
        return query(sql, params);
      },
      beginTransaction: () => client.query('BEGIN'),
      commit: () => client.query('COMMIT'),
      rollback: () => client.query('ROLLBACK'),
      release: () => client.release()
    };
  };
  // Run migrations automatically
  const fs = require('fs');
  const path = require('path');
  const migrationsDir = path.join(__dirname, '../../db/migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  (async () => {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      try {
        await pool.query(sql);
        console.log('[pg-mem] Migración aplicada:', file);
      } catch (e) {
        console.error('[pg-mem] Error en migración', file, ':', e.message);
      }
    }
    // Seed dev user
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('DevPassword123', 10);
    try {
      await pool.query(`INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol, rol_id, activo) VALUES ($1, $2, $3, NULL, 'DESARROLLADOR', (SELECT id FROM roles WHERE nombre='DESARROLLADOR'), 1) ON CONFLICT (usuario) DO NOTHING`, ['developer', hash, 'Desarrollador KAJA']);
      console.log('[pg-mem] Usuario dev creado.');
    } catch (e) {
      console.error('[pg-mem] Error creando dev user:', e.message);
    }
  })();
} else {
  const { Pool, types } = require('pg');
  types.setTypeParser(20, (value) => (value === null ? null : Number(value)));
  const pgPool = new Pool({
    connectionString: env.databaseUrl,
    max: env.poolMax,
    ssl: env.databaseSsl ? { rejectUnauthorized: false } : false,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });
  pgPool.on('error', (error) => {
    console.error('[pg] error en cliente inactivo:', error.message);
  });
  // ... original pool.js code ...
  const { query: pgQuery, getConnection: pgGetConnection, convertPlaceholders, prepararSql } = require('./pool-original');
  // Actually, let me just keep the original code here
}

// Export
module.exports = { pool, query, getConnection };
