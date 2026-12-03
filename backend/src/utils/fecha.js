/* Utilidades de fecha en la zona horaria del negocio.
   Vercel no permite definir `TZ` (variable reservada), por eso KAJA usa
   NODE_TZ y calcula el "dia" con Intl en vez de confiar en la zona del
   proceso. Asi el arqueo y los reportes cortan a medianoche local. */
const zonaHoraria = () => process.env.NODE_TZ || 'America/Bogota';

const hoyISO = (fecha = new Date()) => {
  try {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: zonaHoraria(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(fecha);
    const valor = (tipo) => partes.find((p) => p.type === tipo)?.value || '';
    return `${valor('year')}-${valor('month')}-${valor('day')}`;
  } catch {
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dia}`;
  }
};

const esFechaISO = (valor) => /^\d{4}-\d{2}-\d{2}$/.test(String(valor || ''));

module.exports = { hoyISO, esFechaISO, zonaHoraria };
