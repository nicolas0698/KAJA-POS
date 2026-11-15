/* Handler portable para Vercel / Netlify / Lambda (LEGADO).
   La ruta de despliegue soportada del MVP es Docker / systemd+Nginx.
   Este archivo duplicaba api/index.js y podia divergir; se conserva solo
   como referencia historica. */
const { createApp } = require('../src/app');

const app = createApp();

module.exports = app;
module.exports.default = app;
