/* =========================================================================
   CONEXION COMPATIBLE CON EL BACKEND LEGACY
   -------------------------------------------------------------------------
   Los modelos portados siguen importando `../config/conexion` y esperan el
   contrato de mysql2 (`query` -> [rows, fields], `getConnection`). Aqui se
   expone el adaptador pg de `src/db/pool.js` con esa misma forma, de modo
   que las consultas se ejecutan contra PostgreSQL sin reescribir cada modelo.
   ========================================================================= */
const { pool, query, getConnection } = require('../db/pool');

module.exports = {
  query,
  getConnection,
  pool,
  /* Algunos modelos nuevos usan la conexion directa para transacciones. */
  connect: () => pool.connect()
};
