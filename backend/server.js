const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const conexion = require('./config/conexion');
const { ensureSchema, getSchemaStatus } = require('./database/schema-guard');
const productoRoutes = require('./routes/producto.routes');
const authRoutes = require('./routes/authRoutes');
const empresaRoutes = require('./routes/empresa.routes');
const usuarioRoutes = require('./routes/usuario.routes');
const rolRoutes = require('./routes/rol.routes');
const categoriaRoutes = require('./routes/categoria.routes');
const ventaRoutes = require('./routes/venta.routes');
const turnoRoutes = require('./routes/turno.routes');
const reporteRoutes = require('./routes/reporte.routes');
const exportRoutes = require('./routes/export.routes');

const app = express();

/* CORS: se permite el origen si viene en ALLOWED_ORIGINS (lista separada por
   comas) o si es localhost en cualquier puerto.
   Asi el mismo codigo sirve para:
     - desarrollo local (localhost)
     - Railway (dominio up.railway.app)
     - servidor propio con dominio propio (https://tudominio.com)
   IMPORTANTE: al comprar el dominio, agrega https://tudominio.com a
   ALLOWED_ORIGINS. Cualquier origen no listado queda bloqueado (fail-closed).
   Con ALLOWED_ORIGINS=* se permiten todos (solo para pruebas). */
const ORIGENES_POR_DEFECTO = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://proyecto-kaja-production.up.railway.app'
].join(',');

const listaOrigenes = (process.env.ALLOWED_ORIGINS || ORIGENES_POR_DEFECTO)
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

const permitirTodo = listaOrigenes.includes('*');
const esLocalhost = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || permitirTodo || esLocalhost(origin) || listaOrigenes.includes(origin)) {
            callback(null, true);
            return;
        }
        callback(null, false);
    },
    credentials: true
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
/* 1mb alcanza para JSON normal; la importacion de Excel viaja en base64,
   por eso el limite es mayor (hasta ~10 MB de archivo .xlsx). */
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

/* ESTATICOS DEL FRONTEND (vive en ../frontend, fuera de este backend).
   landing/ = pagina publica de presentacion.
   panel/   = panel interno (login + sistema).
   Se envian con "no-store" para que el navegador nunca use una version
   vieja de main.js/api.js/style.css (eso rompia el menu Turnos). */
const sinCache = (res) => res.setHeader('Cache-Control', 'no-store, must-revalidate');

/* FRONT_DIR apunta a la carpeta hermana "frontend" (un nivel arriba). */
const FRONT_DIR = path.join(__dirname, '..', 'frontend');
const front = (...partes) => path.join(FRONT_DIR, ...partes);

app.use('/landing', express.static(front('landing'), { setHeaders: sinCache }));
app.use('/panel', express.static(front('panel'), { setHeaders: sinCache }));
/* Archivos compartidos entre landing y panel (asistente virtual) */
app.use('/shared', express.static(front('shared'), { setHeaders: sinCache }));

/* Rutas viejas redirigidas a las nuevas (evita romper enlaces guardados).
   Van DESPUES de las estáticas nuevas y ANTES de servir las viejas. */
app.get('/KAJA-FRONTED', (req, res) => res.redirect(301, '/landing/'));
app.get(/^\/KAJA-FRONTED\/.*/, (req, res) => res.redirect(301, '/landing/'));
app.get('/LOGIN-KAJA', (req, res) => res.redirect(301, '/panel/'));
app.get(/^\/LOGIN-KAJA\/.*/, (req, res) => res.redirect(301, '/panel/'));
app.use('/KAJA-FRONTED', express.static(front('landing'), { setHeaders: sinCache }));
app.use('/LOGIN-KAJA', express.static(front('panel'), { setHeaders: sinCache }));

/* RUTAS DE LA API ORGANIZADAS */
app.use('/api/auth', authRoutes);          // login en /api/auth/login
app.use('/api/empresas', empresaRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/roles', rolRoutes);
app.use('/api/categorias', categoriaRoutes);
app.use('/api/ventas', ventaRoutes);
app.use('/api/turnos', turnoRoutes);
app.use('/api/reportes', reporteRoutes);
app.use('/api/exportaciones', exportRoutes);
app.use('/api/productos', productoRoutes); // productos en /api/productos

/* RUTA PRINCIPAL DEL SERVIDOR */
app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>KAJA | Sistema de Gestión</title>
            <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet">
            <style>
                body {
                    margin: 0; padding: 0;
                    font-family: 'Manrope', sans-serif;
                    background: radial-gradient(circle at top, rgba(56,189,248,0.15), transparent 30%), #020817;
                    color: #e2e8f0;
                    min-height: 100vh;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                }
                .container {
                    text-align: center;
                    max-width: 520px;
                    padding: 40px;
                    background: rgba(15, 23, 42, 0.85);
                    border: 1px solid rgba(250, 204, 21, 0.35);
                    border-radius: 24px;
                    box-shadow: 0 25px 60px rgba(2, 6, 23, 0.8), 0 0 30px rgba(56, 189, 248, 0.15);
                }
                h1 {
                    font-family: 'Fredoka', sans-serif;
                    font-size: 2rem;
                    margin-bottom: 12px;
                    color: #f8fafc;
                }
                p {
                    color: #94a3b8;
                    margin-bottom: 28px;
                    line-height: 1.6;
                }
                .btn-group {
                    display: flex;
                    gap: 16px;
                    justify-content: center;
                }
                a.btn {
                    display: inline-block;
                    padding: 14px 24px;
                    border-radius: 14px;
                    font-weight: 700;
                    text-decoration: none;
                    transition: transform 0.2s ease, box-shadow 0.2s ease;
                }
                a.btn-primary {
                    background: linear-gradient(135deg, #38bdf8, #2563eb);
                    color: white;
                    box-shadow: 0 10px 25px rgba(56,189,248,0.25);
                }
                a.btn-secondary {
                    background: rgba(250, 204, 21, 0.15);
                    border: 1px solid rgba(250, 204, 21, 0.4);
                    color: #facc15;
                }
                a.btn:hover {
                    transform: translateY(-2px);
                }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>KAJA</h1>
                <p>Selecciona el modulo al que deseas ingresar:</p>
                <div class="btn-group">
                    <a href="/landing/" class="btn btn-secondary">Pagina publica</a>
                    <a href="/panel/" class="btn btn-primary">Sistema / Login</a>
                </div>
            </div>
        </body>
        </html>
    `);
});

/* VERIFICACION DE ESTADO DEL SERVIDOR PARA EL FRONTEND.
   Incluye el estado del esquema (tablas/columnas criticas) para diagnosticar
   si el inventario/productos pueden consultarse. */
app.get('/api/health', async (req, res) => {
    const esquema = await getSchemaStatus();
    res.json({ ok: true, servicio: 'kaja-api', hora: new Date().toISOString(), esquema });
});

/* ESPACIO RESERVADO PARA CONEXION CON LA APP MOVIL */
app.get('/api/app/status', (req, res) => {
    res.json({
        ok: true,
        app: 'kaja-app',
        estado: 'proximamente',
        version: '1.0.0',
        endpoints: ['/api/app/status', '/api/app/sync']
    });
});
app.post('/api/app/sync', (req, res) => {
    res.json({
        ok: true,
        mensaje: 'SINCRONIZACION CON LA APP MOVIL PENDIENTE DE ACTIVAR',
        recibido: req.body || {}
    });
});

/* REEMPLAZADA POR database/schema-guard.js (compatible con MySQL 8).
   Se deja la llamada para no romper referencias internas. */
const ensureCategoriaSchema = async () => {
    try {
        await ensureSchema();
    } catch (error) {
        console.warn('No se pudo asegurar la estructura de categorías:', error.message || error);
    }
};

const ensureRoleSchema = async () => {
    try {
        await conexion.query(`
            ALTER TABLE usuarios
            MODIFY COLUMN rol ENUM('ADMINISTRADOR','CAJERO','INVENTARIO','DESARROLLADOR','EDITOR','DEVELOPER') NOT NULL DEFAULT 'CAJERO'
        `);

        await conexion.query(`
            INSERT IGNORE INTO roles (nombre, descripcion)
            VALUES ('ADMINISTRADOR', 'Acceso completo al sistema'),
                   ('CAJERO', 'Operación de ventas y caja'),
                   ('INVENTARIO', 'Gestión de productos y categorías'),
                   ('DESARROLLADOR', 'Superusuario con acceso total al backend'),
                   ('EDITOR', 'Editor con permisos administrativos amplios'),
                   ('DEVELOPER', 'Alias de desarrollador y mantenimiento técnico')
        `);
    } catch (error) {
        console.warn('No se pudo asegurar la compatibilidad de roles:', error.message || error);
    }
};

/* REEMPLAZADA POR database/schema-guard.js (compatible con MySQL 8:
   "ADD COLUMN IF NOT EXISTS" es sintaxis de MariaDB y MySQL lo rechaza).
   Se deja la funcion para no romper referencias internas. */
const ensureEmpresaRegistrationSchema = async () => {
    try {
        await ensureSchema();
    } catch (error) {
        console.warn('No se pudo asegurar la compatibilidad de registro de empresa:', error.message || error);
    }
};

const ensureDeveloperUser = async () => {
    /* Se aceptan ambos nombres de variable: el corto (DEV_USER) y el antiguo
       (KAJA_DEV_USER), para no romper despliegues que ya tengan la vieja. */
    const username = process.env.DEV_USER || process.env.KAJA_DEV_USER || 'developer';
    const password = process.env.DEV_PASSWORD || process.env.KAJA_DEV_PASSWORD || 'KajaDev2026!';
    try {
        await ensureCategoriaSchema();
        await ensureRoleSchema();
        await ensureEmpresaRegistrationSchema();

        const [roles] = await conexion.query("SELECT id, nombre FROM roles WHERE nombre IN ('DESARROLLADOR', 'DEVELOPER', 'ADMINISTRADOR') ORDER BY FIELD(nombre, 'DESARROLLADOR', 'DEVELOPER', 'ADMINISTRADOR') LIMIT 1");
        const role = roles[0];
        const [companies] = await conexion.query('SELECT id FROM empresas ORDER BY id ASC LIMIT 1');
        let empresaId = companies[0]?.id ?? null;

        /* BUG CORREGIDO: antes se hasheaba una clave fija en vez de la variable
           "password", de modo que KAJA_DEV_PASSWORD nunca se aplicaba aqui. */
        if (!empresaId) {
            const passwordHash = await bcrypt.hash(password, 12);
            const [companyResult] = await conexion.query(
                'INSERT INTO empresas (nombre, nit, activo, password_hash) VALUES (?, ?, 1, ?)',
                ['Empresa desarrollo', 'DEV-000', passwordHash]
            );
            empresaId = companyResult.insertId;
        }

        const [users] = await conexion.query('SELECT id FROM usuarios WHERE usuario = ? LIMIT 1', [username]);
        if (!users.length) {
            const passwordHash = await bcrypt.hash(password, 12);
            await conexion.query(
                'INSERT INTO usuarios (empresa_id, usuario, password, rol, rol_id, activo, nombre, email) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
                [empresaId, username, passwordHash, 'DESARROLLADOR', role?.id || null, 'Desarrollador', 'dev@localhost']
            );
            console.log(`✅ Usuario desarrollador creado: ${username}`);
        } else {
            console.log(`ℹ️ Usuario desarrollador disponible: ${username}`);
        }
    } catch (error) {
        console.warn('No se pudo preparar el usuario desarrollador:', error.message || error);
    }
};

/* PUERTO E INTERFAZ DE ESCUCHA.
   - HOST: 0.0.0.0 es obligatorio en contenedores (Railway, Docker) y en
     servidores con Nginx/apache delante; si se escucha solo en localhost,
     el proxy externo no puede conectarse. En local da igual.
   - PORT: Railway lo inyecta solo (varia en cada despliegue). */
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

(async () => {
    try {
        /* SANA EL ESQUEMA ANTES DE ACEPTAR PETICIONES (tablas/columnas que faltan). */
        await ensureSchema();
    } catch (error) {
        console.warn('No se pudo verificar el esquema al arrancar:', error.message || error);
    }
    await ensureDeveloperUser();
    app.listen(PORT, HOST, () => {
        console.log(`Servidor escuchando en ${HOST}:${PORT}`);
        console.log(`Pagina publica: http://localhost:${PORT}/landing/`);
        console.log(`Panel interno:   http://localhost:${PORT}/panel/`);
    });
})();
