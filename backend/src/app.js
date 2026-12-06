const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const env = require('./config/env');
const { pool } = require('./db/pool');
const { requestId } = require('./middlewares/requestId');
const logger = require('./utils/logger');

const authRoutes = require('./routes/auth.routes');
const empresaRoutes = require('./routes/empresa.routes');
const usuarioRoutes = require('./routes/usuario.routes');
const rolRoutes = require('./routes/rol.routes');
const categoriaRoutes = require('./routes/categoria.routes');
const productoRoutes = require('./routes/producto.routes');
const ventaRoutes = require('./routes/venta.routes');
const preventaRoutes = require('./routes/preventa.routes');
const compraRoutes = require('./routes/compra.routes');
const inventarioRoutes = require('./routes/inventario.routes');
const turnoRoutes = require('./routes/turno.routes');
const reporteRoutes = require('./routes/reporte.routes');
const exportRoutes = require('./routes/export.routes');
const notificacionRoutes = require('./routes/notificacion.routes');
const chatRoutes = require('./routes/chat.routes');
const cierreRoutes = require('./routes/cierre.routes');
const authMiddleware = require('./middlewares/authMiddleware');

/* =========================================================================
   APP FACTORY
   - No llama a listen(): eso lo hace src/server.js o el handler serverless.
   - Routers portados desde el backend legacy con el mismo contrato de API.
   - El frontend estatico NO se sirve desde aqui: lo hace Nginx / el CDN.
   ========================================================================= */

const esLocalhost = (origin) =>
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(compression());

  app.use(
    helmet({
      contentSecurityPolicy: env.isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'],
              imgSrc: ["'self'", 'data:', 'https:'],
              connectSrc: ["'self'", ...env.allowedOrigins],
              frameAncestors: ["'none'"]
            }
          }
        : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  /* CORS fail-closed: solo los origenes declarados (o localhost en desarrollo).
     El panel React se sirve desde otro puerto/CDN, por eso es necesario. */
  const permitirTodo = env.allowedOrigins.includes('*');
  const corsOptions = {
    origin(origin, callback) {
      if (!origin || permitirTodo || esLocalhost(origin) || env.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origen no permitido: ${origin}`));
    },
    credentials: true
  };
  app.use(cors(corsOptions));
  app.options(/.*/, cors(corsOptions));

  /* El cubo de fuerza bruta NO va aqui: se monta por ruta dentro de
     auth.routes (login, company-login, forgot/reset). Aplicarlo a todo
     /api/auth bloqueaba /me y /password (autenticados) por IP compartida. */

  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true, limit: '12mb' }));

  app.get('/api/health', async (_req, res) => {
    const base = { ok: true, servicio: 'kaja-api', hora: new Date().toISOString() };
    try {
      await pool.query('SELECT 1');
      if (process.env.USE_PG_MEM === 'true') {
        return res.json({ ...base, esquema: 'ok (pg-mem)' });
      }
      const schema = await pool.query(
        `SELECT to_regclass('public.empresas') IS NOT NULL AS listo`
      );
      return res.json({ ...base, esquema: schema.rows[0]?.listo ? 'ok' : 'pendiente' });
    } catch (error) {
      /* El detalle del error (host/credenciales de la BD) solo en desarrollo:
         en produccion /api/health es publico y el mensaje crudo de node-pg
         filtra infraestructura. */
      return res.status(503).json({
        ...base,
        ok: false,
        esquema: 'sin-conexion',
        ...(env.isProd ? {} : { mensaje: error.message })
      });
    }
  });

  app.get('/api', (_req, res) => {
    res.json({
      servicio: 'kaja-api',
      version: '2.0.0',
      estado: 'produccion',
      endpoints: [
        '/api/health',
        '/api/auth',
        '/api/empresas',
        '/api/usuarios',
        '/api/roles',
        '/api/categorias',
        '/api/productos',
        '/api/ventas',
        '/api/turnos',
        '/api/reportes',
        '/api/exportaciones',
        '/api/notificaciones',
        '/api/chat',
        '/api/caja',
        '/api/app/status',
        '/api/app/sync'
      ]
    });
  });

  /* API DEL PANEL (mismo contrato que el backend legacy). */
  app.use('/api/auth', authRoutes);
  app.use('/api/empresas', empresaRoutes);
  app.use('/api/usuarios', usuarioRoutes);
  app.use('/api/roles', rolRoutes);
  app.use('/api/categorias', categoriaRoutes);
  app.use('/api/productos', productoRoutes);
  app.use('/api/ventas', ventaRoutes);
  app.use('/api/preventas', preventaRoutes);
  app.use('/api/compras', compraRoutes);
  app.use('/api/inventario', inventarioRoutes);
  app.use('/api/turnos', turnoRoutes);
  app.use('/api/reportes', reporteRoutes);
  app.use('/api/exportaciones', exportRoutes);
  app.use('/api/notificaciones', notificacionRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/caja', cierreRoutes);

  /* Puente con la app movil: ambos endpoints exigen token. */
  app.get('/api/app/status', authMiddleware, (_req, res) => {
    res.json({
      ok: true,
      app: 'kaja-app',
      estado: 'proximamente',
      version: '1.0.0',
      endpoints: ['/api/app/status', '/api/app/sync']
    });
  });

  app.post('/api/app/sync', authMiddleware, (req, res) => {
    res.json({
      ok: true,
      mensaje: 'SINCRONIZACION CON LA APP MOVIL PENDIENTE DE ACTIVAR',
      recibido: req.body || {}
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ mensaje: 'Endpoint no encontrado' });
  });

  // Manejo central de errores: siempre JSON con `mensaje` + requestId.
  app.use((error, req, res, _next) => {
    const status = Number(error.status || error.statusCode) || 500;
    const requestId = req?.requestId;
    if (status >= 500) logger.error('request failed', { requestId, status, message: error.message, stack: env.isProd ? undefined : error.stack });
    else logger.warn('request rejected', { requestId, status, message: error.message });

    if (res.headersSent) return;
    res.status(status).json({
      mensaje:
        status === 413
          ? 'La peticion es demasiado grande'
          : status >= 500 && env.isProd
            ? 'Error interno del servidor'
            : error.message || 'Error interno del servidor',
      codigo: error.codigo,
      requestId
    });
  });

  return app;
}

module.exports = { createApp };
