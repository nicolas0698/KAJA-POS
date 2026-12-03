// Zona horaria del proceso: Vercel reserva `TZ`, por eso KAJA usa NODE_TZ.
// Sin esto, `new Date()` seguia en UTC y despues de las 19:00 (COT) los
// numeros de factura y los cortes de "hoy" se corrian al dia siguiente.
process.env.TZ = process.env.NODE_TZ || 'America/Bogota';

// Vercel serverless entry point.
// Vercel invoca este archivo por cada request; exportamos la app Express
// sin llamar a listen(). Las migraciones deben correrse en CI/pre-deploy
// (MIGRATE_ON_BOOT=false en produccion serverless).
const { createApp } = require('../src/app');
module.exports = createApp();
