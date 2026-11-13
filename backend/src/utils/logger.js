/* =========================================================================
   LOGGER ESTRUCTURADO — JSON por linea, ideal para agregadores (Loki, ELK,
   Vercel logs). En desarrollo se imprime legible.
   ========================================================================= */
const isProd = process.env.NODE_ENV === 'production';

const log = (level, msg, extra = {}) => {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...extra
  };
  if (isProd) {
    process.stdout.write(JSON.stringify(entry) + '\n');
  } else {
    const color = level === 'error' ? '\x1b[31m' : level === 'warn' ? '\x1b[33m' : '\x1b[36m';
    console.log(`${color}[${level}]\x1b[0m ${msg}`, Object.keys(extra).length ? extra : '');
  }
};

module.exports = {
  info: (msg, extra) => log('info', msg, extra),
  warn: (msg, extra) => log('warn', msg, extra),
  error: (msg, extra) => log('error', msg, extra),
  debug: (msg, extra) => (process.env.LOG_LEVEL === 'debug' ? log('debug', msg, extra) : undefined)
};
