/* =========================================================================
   CONEXION
   -------------------------------------------------------------------------
   Los modelos importan `../config/conexion`; se expone el adaptador pg de
   `src/db/pool.js` (`query` -> [rows, fields], `getConnection`) para ejecutar
   contra PostgreSQL sin reescribir cada modelo.
   ========================================================================= */
const { query, getConnection } = require('../db/pool');

module.exports = {
  query,
  getConnection
};
