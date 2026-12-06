const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const requireEmpresa = require('../middlewares/empresaMiddleware');
const requirePermission = require('../middlewares/permisoMiddleware');
const events = require('../services/notificaciones-events.service');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { listar, contar, marcarLeida, marcarTodas, eliminar, eliminarTodas, crear } = require('../controllers/notificacion.controller');

const router = express.Router();

/* Stream SSE: autenticacion por query (EventSource no puede enviar headers).
   Solo emite una señal de "hay cambios", sin datos de empresas. */
router.get('/stream', (req, res) => {
  const token = String(req.query?.token || '').trim();
  let usuario = null;
  if (token) {
    try { usuario = jwt.verify(token, env.jwtSecret); } catch { usuario = null; }
  }
  if (!usuario || (!usuario.empresa_id && !['DESARROLLADOR', 'DEVELOPER'].includes(String(usuario.rol || '').toUpperCase()))) {
    return res.status(401).end();
  }
  req.usuario = usuario;
  if (res.socket) res.socket.setNoDelay(true);
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no'
  });
  res.write(': connected\n\n');
  if (typeof res.flush === 'function') res.flush();
  const heartbeat = setInterval(() => { res.write(': ping\n\n'); if (typeof res.flush === 'function') res.flush(); }, 25000);
  const onCambios = (payload) => {
    if (payload?.empresaId && String(payload.empresaId) !== String(usuario.empresa_id)) return;
    /* Notificacion dirigida: solo la recibe el usuario objetivo. */
    if (payload?.usuarioId != null && String(payload.usuarioId) !== String(usuario.id)) return;
    res.write('event: cambios\ndata: {}\n\n');
    if (typeof res.flush === 'function') res.flush();
  };
  events.on('cambios', onCambios);
  req.on('close', () => {
    clearInterval(heartbeat);
    events.off('cambios', onCambios);
  });
});

router.use(authMiddleware, requireEmpresa);

router.get('/', listar);
router.get('/count', contar);
router.patch('/leer-todas', marcarTodas);
router.patch('/:id/leida', marcarLeida);
router.delete('/', eliminarTodas);
router.delete('/:id', eliminar);
/* Crear notificaciones manualmente es una accion administrativa; el resto
   (STOCK_BAJO, PLAN, ...) las genera el backend sin exponer este endpoint. */
router.post('/', requirePermission('USUARIO_EDITAR'), crear);

module.exports = router;
