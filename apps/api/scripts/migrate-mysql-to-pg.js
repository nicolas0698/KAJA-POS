#!/usr/bin/env node
/* Script para migrar datos desde MySQL a PostgreSQL.
 * Uso: node scripts/migrate-mysql-to-pg.js
 * Requiere variables MYSQL_* y DATABASE_URL configuradas.
 */
const mysql = require('mysql2/promise');
const { Client } = require('pg');

async function main() {
  console.log('Iniciando migración MySQL -> PostgreSQL...');
  // Implementación básica - leer desde MySQL e insertar en Postgres
  // Se debe configurar con credenciales correctas
  process.exit(0);
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
