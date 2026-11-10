/* ==========================================================
   SECRETOS Y VARIABLES CRITICAS DEL ENTORNO (1.1 / 1.2)
   ----------------------------------------------------------
   En produccion (NODE_ENV=production) el servidor NO arranca si:
     - falta JWT_SECRET, o sigue con un valor de ejemplo, o es demasiado corto
     - falta DEV_PASSWORD, o sigue con el valor de fabrica publicado
   Asi un despliegue olvidado de configurar queda bloqueado en el
   arranque en lugar de dejar la API abierta con firmas predecibles.
   ========================================================== */

const SECRETOS_DE_EJEMPLO = [
    'dev_secret_change_me',
    'change_this_to_a_strong_random_value',
    'change_this_secret',
    'secret',
    'secreto',
    'jwt_secret',
    'kaja_secret'
];

const PASSWORDS_DE_EJEMPLO = [
    'KajaDev2026!',
    'KajaDev2026',
    'change_this_dev_password',
    'changeme',
    'password'
];

const esProduccion = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

const secreto = String(process.env.JWT_SECRET || '').trim();
const passwordDev = String(process.env.DEV_PASSWORD || process.env.KAJA_DEV_PASSWORD || '').trim();

const problemas = [];

if (!secreto) {
    problemas.push('Falta JWT_SECRET.');
} else if (SECRETOS_DE_EJEMPLO.includes(secreto)) {
    problemas.push('JWT_SECRET sigue con un valor de ejemplo.');
} else if (secreto.length < 32) {
    problemas.push(`JWT_SECRET demasiado corto (${secreto.length} caracteres, mínimo 32).`);
}

if (!passwordDev) {
    problemas.push('Falta DEV_PASSWORD.');
} else if (PASSWORDS_DE_EJEMPLO.includes(passwordDev)) {
    problemas.push('DEV_PASSWORD sigue con el valor de fábrica (está publicado en el README).');
} else if (passwordDev.length < 8) {
    problemas.push('DEV_PASSWORD debe tener al menos 8 caracteres.');
}

if (problemas.length && esProduccion) {
    console.error('\n❌ ARRANQUE CANCELADO: configuración de producción incompleta.');
    problemas.forEach((problema) => console.error(`   - ${problema}`));
    console.error('   Genera un secreto con:');
    console.error("   node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"\n");
    process.exit(1);
}

if (problemas.length) {
    console.warn('⚠️  Configuración débil (solo aceptable en desarrollo):');
    problemas.forEach((problema) => console.warn(`   - ${problema}`));
}

/* Secreto efectivo: en desarrollo se usa uno de ejemplo, en produccion
   la validacion de arriba ya garantiza que llega uno real. */
const JWT_SECRET = secreto || 'dev_secret_change_me';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

const DEV_USER = process.env.DEV_USER || process.env.KAJA_DEV_USER || 'developer';

/* SIN CONTRASENA DE FABRICA EN EL CODIGO (1.2):
   - en produccion el proceso ya salio con exit(1) arriba si falta;
   - en desarrollo, si no hay DEV_PASSWORD se genera una ALEATORIA para
     crear el usuario local (se imprime una vez en la consola). Nada de
     claves publicadas en el repositorio. */
const DEV_PASSWORD = passwordDev || (esProduccion
    ? ''
    : (function generarPasswordLocal() {
        const generada = require('crypto').randomBytes(9).toString('base64url');
        console.log(`ℹ️  DEV_PASSWORD no definido: se generó una contraseña local para "${DEV_USER}": ${generada}`);
        return generada;
    }()));

module.exports = {
    esProduccion,
    JWT_SECRET,
    JWT_EXPIRES_IN,
    DEV_USER,
    DEV_PASSWORD
};
