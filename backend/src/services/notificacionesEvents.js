const { EventEmitter } = require('node:events');

/* Solo emite una señal de "hay cambios": nunca datos de empresas ni usuarios.
   El cliente vuelve a consultar /api/notificaciones con su propio JWT. */
const events = new EventEmitter();
events.setMaxListeners(0);

module.exports = events;
