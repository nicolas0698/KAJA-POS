let pino = null;
try {
  pino = require('pino');
} catch {
  pino = null;
}

const base = pino
  ? pino({ level: process.env.LOG_LEVEL || 'info' })
  : null;

const format = (level, msg, meta) => {
  if (base) {
    base[level](meta || {}, msg);
    return;
  }
  const payload = meta ? ` ${JSON.stringify(meta)}` : '';
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${msg}${payload}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
};

module.exports = {
  info: (msg, meta) => format('info', msg, meta),
  warn: (msg, meta) => format('warn', msg, meta),
  error: (msg, meta) => format('error', msg, meta),
  debug: (msg, meta) => format(base ? 'debug' : 'info', msg, meta),
  child: (bindings) => (base ? base.child(bindings) : module.exports)
};
