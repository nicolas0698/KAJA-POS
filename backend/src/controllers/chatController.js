/* Respuestas del chatbot público. Es un conjunto de conocimientos fijo,
   no un LLM: el widget de landing/panel usa esto y cae a su KB local. */
const RESPUESTAS = [
  [/hola|buenas|hi|hey/i, '¡Hola! Soy el asistente de KAJA. Pregúntame por inventario, ventas, facturas, turnos, empresas o planes.'],
  [/kaja|que es|qu[eé] es/i, 'KAJA es un sistema de gestión para negocios: inventario, punto de venta, facturas, turnos, usuarios, empresas y reportes.'],
  [/inventario|producto|stock|importar|excel|plantilla/i, 'En Inventario puedes crear productos, controlar stock, escanear códigos, importar un Excel con la plantilla y exportar reportes.'],
  [/venta|factura|iva|anular|pago|pos/i, 'En Ventas registras la venta, eliges método de pago (EFECTIVO, NEQUI, DAVIPLATA, TRANSFERENCIA, TARJETA o BANCOLOMBIA; también pago mixto), generas la factura con IVA seleccionable (o sin IVA) y puedes anularla devolviendo el stock.'],
  [/turno|horario| semana|pro/i, 'La rejilla de turnos es semanal, con arrastre y guardado masivo. Requiere plan PRO de la empresa.'],
  [/empresa|nit|administrador|multiempresa/i, 'El desarrollador crea empresas y su administrador inicial. Cada usuario solo ve los datos de su empresa.'],
  [/plan|free|pro|precio|cost/i, 'El plan FREE incluye hasta 3 usuarios y 50 productos activos; el plan PRO habilita turnos y funciones avanzadas.'],
  [/login|ingresar|contrase[nñ]a|clave|acceso/i, 'Para entrar: selecciona tu empresa con NIT y contraseña, luego elige tu usuario. También puedes entrar con usuario directo o explorar en modo invitado.'],
  [/gracias|muchas gracias/i, '¡Con gusto! Si necesitas más ayuda, escribe a jnvillalba98@gmail.com.']
];

const responder = (mensaje) => {
  const texto = String(mensaje || '').trim();
  if (!texto) return 'Escribe una pregunta sobre KAJA.';
  const encontrada = RESPUESTAS.find(([pattern]) => pattern.test(texto));
  return encontrada
    ? encontrada[1]
    : 'Puedo ayudarte con inventario, ventas/facturas, turnos, empresas, accesos y planes. Escríbeme cuál necesitas.';
};

const chat = (req, res) => {
  return res.json({ reply: responder(req.body?.message) });
};

module.exports = { chat, responder };
