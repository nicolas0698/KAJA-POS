/* =========================================================================
   FACTURACIÓN ELECTRÓNICA  -  adaptador HTTP configurable
   -------------------------------------------------------------------------
   KAJA no incluye un proveedor autorizado por defecto. Si DIAN_API_URL está
   configurada se envía la factura (payload genérico {empresa, factura,
   items}) y se persisten cufe / qr / estado / respuesta. Sin configuración,
   la factura se emite localmente (Factura de venta, sin CUFE DIAN).
   ========================================================================= */
const conexion = require('../config/conexion');

const normalizar = (valor) => String(valor ?? '').trim();

const construirPayload = async (venta) => {
  const [empresas] = await conexion.query(
    `SELECT id, nombre, nit, direccion, telefono, regimen, resolucion, prefijo
     FROM empresas WHERE id = ? LIMIT 1`,
    [venta.empresa_id]
  );
  const empresa = empresas[0] || {};
  return {
    empresa: {
      nombre: normalizar(empresa.nombre),
      nit: normalizar(empresa.nit),
      direccion: normalizar(empresa.direccion),
      telefono: normalizar(empresa.telefono),
      regimen: normalizar(empresa.regimen),
      resolucion: normalizar(empresa.resolucion),
      prefijo: normalizar(empresa.prefijo) || 'FAC'
    },
    factura: {
      numero: normalizar(venta.numero_factura),
      fecha: venta.fecha_creacion || new Date().toISOString(),
      subtotal: Number(venta.subtotal || 0),
      iva: Number(venta.iva || 0),
      total: Number(venta.total || 0),
      metodo_pago: normalizar(venta.metodo_pago) || 'EFECTIVO'
    },
    items: Array.isArray(venta.detalles)
      ? venta.detalles.map((item) => ({
          codigo: normalizar(item.codigo),
          nombre: normalizar(item.nombre || item.nombre_producto),
          cantidad: Number(item.cantidad || 0),
          precio_unitario: Number(item.precio_unitario ?? item.precio ?? 0),
          subtotal: Number(item.subtotal || 0)
        }))
      : []
  };
};

const emitir = async (venta) => {
  const url = process.env.DIAN_API_URL;
  if (!url) {
    return { estado: 'LOCAL', cufe: null, qr_data: null, respuesta: null };
  }
  const payload = await construirPayload(venta);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(process.env.DIAN_API_KEY ? { authorization: `Bearer ${process.env.DIAN_API_KEY}` } : {})
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000)
    });
    const texto = await res.text();
    if (!res.ok) throw new Error(`proveedor respondió ${res.status}: ${texto.slice(0, 200)}`);
    let data = {};
    try { data = JSON.parse(texto); } catch { data = { respuesta: texto }; }
    const cuerpo = data.data || data;
    return {
      estado: normalizar(cuerpo.estado || 'APROBADA'),
      cufe: normalizar(cuerpo.cufe),
      qr_data: normalizar(cuerpo.qr_data || cuerpo.qr),
      respuesta: texto.slice(0, 4000)
    };
  } catch (error) {
    return { estado: 'ERROR', cufe: null, qr_data: null, respuesta: String(error.message).slice(0, 4000) };
  }
};

const guardar = async (ventaId, empresaId, resultado) => {
  await conexion.query(
    `UPDATE ventas SET cufe = ?, qr_data = ?, dian_estado = ?, dian_respuesta = ?, dian_enviada_at = now()
     WHERE id = ? AND empresa_id = ?`,
    [
      resultado.cufe || null,
      resultado.qr_data || null,
      resultado.estado || 'LOCAL',
      resultado.respuesta || null,
      ventaId,
      empresaId
    ]
  );
};

module.exports = { emitir, guardar, construirPayload };
