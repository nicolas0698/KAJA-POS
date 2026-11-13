/* Handler portable para Vercel / Netlify / Lambda.
   La app de Express se exporta sin llamar a listen(). */
const { createApp } = require('./app');

const app = createApp();

module.exports = app;
module.exports.default = app;
