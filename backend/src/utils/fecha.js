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

/* ---------------------------------------------------------------------------
   RANGOS DE DIA EXPLICITOS (inmunes a la zona horaria de la sesion de BD)
   ---------------------------------------------------------------------------
   Los literales `'YYYY-MM-DD 00:00:00'` los interpreta PostgreSQL en la zona
   horaria de la SESION. En produccion (pooler de Supabase en modo transaccion
   el parametro `-c timezone=...` no se mantiene) esa sesion queda en UTC, y el
   "dia" del reporte pasa a ser 19:00 - 18:59 hora de Colombia: a las 19:00 la
   ventana rueda y TODO lo vendido antes desaparece del reporte.

   Por eso las fechas se mandan como ISO-8601 CON OFFSET (`...T00:00:00-05:00`),
   que cualquier sesion interpreta igual. Colombia no aplica horario de verano,
   pero el offset se calcula con `Intl` por si cambia la zona del negocio. */

/* Offset UTC (minutos) de `zonaHoraria()` en un instante dado. */
const offsetMinutos = (instante) => {
  try {
    const partes = new Intl.DateTimeFormat('en-US', {
      timeZone: zonaHoraria(),
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(instante);
    const get = (tipo) => Number(partes.find((p) => p.type === tipo)?.value || 0);
    const enUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    return Math.round((enUtc - instante.getTime()) / 60000);
  } catch {
    return -300; /* America/Bogota (UTC-5) */
  }
};

/* `-05:00` / `+00:00` a partir de los minutos de offset. */
const offsetISO = (minutos) => {
  const signo = minutos < 0 ? '-' : '+';
  const abs = Math.abs(minutos);
  const horas = String(Math.floor(abs / 60)).padStart(2, '0');
  const mins = String(abs % 60).padStart(2, '0');
  return `${signo}${horas}:${mins}`;
};

/* Suma dias a un `YYYY-MM-DD` (aritmetica UTC, sin desfases). */
const sumarDiasISO = (fecha, dias) => {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

/* 'YYYY-MM-DD' -> 'YYYY-MM-DDT00:00:00-05:00' (inicio del dia local). */
const inicioDia = (fecha) => {
  const dia = esFechaISO(fecha) ? String(fecha) : hoyISO();
  /* Offset en vigor DURANTE ese dia: se mide al mediodia local (dos pasos,
     para no desfasar el dia al redondear) y asi el resultado es estable
     aunque la sesion de la BD este en UTC. */
  const aproximado = offsetISO(offsetMinutos(new Date(`${dia}T12:00:00Z`)));
  const offset = offsetISO(offsetMinutos(new Date(`${dia}T12:00:00${aproximado}`)));
  return `${dia}T00:00:00${offset}`;
};

/* 'YYYY-MM-DD' -> inicio del dia SIGUIENTE (para usar con `<`, semiabierto:
   incluye hasta el ultimo milisegundo del dia pedido). */
const finDia = (fecha) => inicioDia(sumarDiasISO(esFechaISO(fecha) ? String(fecha) : hoyISO(), 1));

/* Valor `date` de PostgreSQL -> 'YYYY-MM-DD'.
   node-postgres entrega un `Date` (medianoche local) y hacer
   `String(fecha).slice(0, 10)` producia "Wed Dec 09", que NUNCA coincidia
   con los dias del eje del grafico (2026-12-09): por eso las barras salian
   en cero. Acepta Date, 'YYYY-MM-DD' y texto ISO. */
const diaISO = (valor) => {
  if (valor == null) return '';
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`;
  }
  const texto = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10);
  const fecha = new Date(texto);
  if (Number.isNaN(fecha.getTime())) return texto.slice(0, 10);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
};

/* Nombre de zona para `AT TIME ZONE` (agrupaciones por dia en SQL). */
const zonaSQL = () => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zonaHoraria() }).format(new Date());
    return zonaHoraria();
  } catch {
    return 'America/Bogota';
  }
};

module.exports = { hoyISO, esFechaISO, zonaHoraria, inicioDia, finDia, sumarDiasISO, zonaSQL, diaISO };
