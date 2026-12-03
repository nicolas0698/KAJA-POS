/* Configuracion central del backend. Falla rapido si falta lo esencial en
   produccion, para no arrancar con secretos debiles. */
require('dotenv').config();

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';

function required(name) {
  const value = process.env[name];
  if (!value && isProd) {
    throw new Error(`Falta la variable de entorno obligatoria: ${name}`);
  }
  return value || '';
}

const databaseUrl = required('DATABASE_URL') || 'postgres://postgres:postgres@localhost:5432/kaja';
const jwtSecret = required('JWT_SECRET') || 'dev-secret-solo-para-desarrollo-local';

if (isProd && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET debe tener al menos 32 caracteres en produccion');
}

const devPassword = required('DEV_PASSWORD') || 'CambiaEstaClave123';

/* En produccion la clave del usuario desarrollador no puede ser una de las
   de ejemplo del repositorio ni ser trivial: es una cuenta con acceso total
   a la plataforma. */
const CLAVES_DE_EJEMPLO = ['CambiaEstaClave123', 'DevPassword123', 'CambiaEstaClaveSegura123', 'kaja123'];
if (isProd && (devPassword.length < 12 || CLAVES_DE_EJEMPLO.includes(devPassword))) {
  throw new Error('DEV_PASSWORD debe tener al menos 12 caracteres y no ser una clave de ejemplo en produccion');
}

const env = {
  nodeEnv: NODE_ENV,
  isProd,
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl,
  databaseSsl: String(process.env.DATABASE_SSL || 'false').toLowerCase() === 'true',
  poolMax: Number(process.env.PG_POOL_MAX || (isProd ? 10 : 5)),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  devUser: process.env.DEV_USER || 'developer',
  allowedOrigins: String(process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  migrateOnBoot: String(process.env.MIGRATE_ON_BOOT || (isProd ? 'false' : 'true')).toLowerCase() === 'true',
  devPassword
};

/* Sin NODE_TZ definida, la app asume America/Bogota en produccion (ver
   db/pool.js). Se avisa en desarrollo para no confundir fechas locales. */
if (isProd && !process.env.NODE_TZ && !process.env.TZ) {
  console.warn('[env] AVISO: NODE_TZ no definida; se usara America/Bogota por defecto.');
}

module.exports = env;
