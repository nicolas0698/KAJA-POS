// Vercel serverless entry point.
// Vercel invoca este archivo por cada request; exportamos la app Express
// sin llamar a listen(). Las migraciones deben correrse en CI/pre-deploy
// (MIGRATE_ON_BOOT=false en produccion serverless).
const { createApp } = require('../src/app');
module.exports = createApp();
