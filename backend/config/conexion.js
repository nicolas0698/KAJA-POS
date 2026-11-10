const mysql = require('mysql2/promise');

const getEnv = (names, fallback) => {
    const value = names
        .map((name) => process.env[name])
        .find((item) => item !== undefined && item !== null && item !== '');
    return value ?? fallback;
};

/* ==========================================================
   SSL / TLS PARA LA CONEXION (TiDB Cloud y demas)
   ----------------------------------------------------------
   TiDB Cloud Starter exige TLS en su endpoint publico: sin ssl
   la conexion es rechazada. La opcion se activa con:
     - MYSQL_SSL=true (acepta true/1/si/yes, con o sin tilde)
     - o en la propia URL: ...?ssl=true   (sobreescribe MYSQL_SSL)
   Si NADA de esto esta presente, el pool queda EXACTAMENTE igual
   que antes (sin la opcion "ssl"), asi que un MySQL/MariaDB local
   sigue funcionando igual que siempre.
   ========================================================== */
const esVerdad = (valor) => ['true', '1', 'si', 'sí', 'yes']
    .includes(String(valor ?? '').trim().toLowerCase());

const getMysqlConfig = () => {
    const config = {
        host: getEnv(['MYSQLHOST', 'DB_HOST'], '127.0.0.1'),
        user: getEnv(['MYSQLUSER', 'DB_USER', 'MYSQL_USERNAME'], 'root'),
        password: getEnv(['MYSQLPASSWORD', 'DB_PASSWORD'], ''),
        database: getEnv(['MYSQLDATABASE', 'DB_NAME'], 'kaja'),
        port: Number(getEnv(['MYSQLPORT', 'DB_PORT'], '3306'))
    };

    /* SSL: primero la variable de entorno; la URL puede forzar o anular
       el valor con su parametro ?ssl=true / ?ssl=false. */
    let sslActivo = esVerdad(process.env.MYSQL_SSL);

    const mysqlUrl = getEnv(['MYSQL_URL', 'DATABASE_URL'], '');
    if (mysqlUrl) {
        try {
            const url = new URL(mysqlUrl);
            if (url.hostname) config.host = url.hostname;
            if (url.port) config.port = Number(url.port);
            if (url.username) config.user = decodeURIComponent(url.username);
            if (url.password) config.password = decodeURIComponent(url.password);
            if (url.pathname && url.pathname !== '/') {
                config.database = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
            }
            if (url.searchParams.has('ssl')) {
                sslActivo = esVerdad(url.searchParams.get('ssl'));
            }
        } catch (error) {
            console.warn('La URL de MySQL no es válida, se usará la configuración manual:', error.message || error);
        }
    }

    /* TLS minimo 1.2 y verificacion de la cadena del certificado del
       servidor (CA de TiDB/MySQL). Solo se agrega si esta activo. */
    if (sslActivo) {
        config.ssl = {
            minVersion: 'TLSv1.2',
            rejectUnauthorized: true
        };
        console.log('🔒 SSL/TLS habilitado para la conexión MySQL (TLS >= 1.2).');
    }

    return config;
};

const conexion = mysql.createPool({
    ...getMysqlConfig(),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4'
});

conexion.getConnection()
    .then((connection) => {
        console.log('✅ Conectado a la base de datos');
        connection.release();
    })
    .catch((error) => {
        console.error('❌ Error al conectar con MySQL');
        console.error(error.message || error);
    });

module.exports = conexion;
