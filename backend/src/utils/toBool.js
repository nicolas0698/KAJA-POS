/* Booleano ESTRICTO para campos de estado (activo, etc.).
   Boolean('false') === true era el bug: un JSON { "activo": "false" }
   activaba la cuenta en vez de desactivarla. Solo se aceptan
   true / 1 / "true" / "1"; todo lo demas es false. */
const toBool = (valor) =>
    valor === true || valor === 1 || valor === 'true' || valor === '1';

module.exports = toBool;
