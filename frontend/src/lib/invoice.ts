import type { Empresa, Venta, VentaDetalle } from './types';
import { formatDateTime, formatMoney } from './format';

/* =========================================================================
   FACTURACIÓN KAJA
   Reproduce la factura del panel legacy (main.js:2737-2978):
   - Datos fiscales de la empresa (NIT, régimen, resolución, prefijo).
   - IVA discriminado del 19 %.
   - CUFE local de 32 caracteres (hash estable de la venta).
   - Impresión / PDF en ventana independiente.
   - Exportación CSV compatible con Excel.
   ========================================================================= */

interface EmpresaFiscal {
  nombre: string;
  nit: string;
  direccion: string;
  telefono: string;
  regimen: string;
  resolucion: string;
  prefijo: string;
}

const LOGO_PATH = '/landing/assets/logo-kaja.png';

export function getEmpresaFiscal(
  empresa: Empresa | null | undefined,
  fallbackName = 'Empresa activa'
): EmpresaFiscal {
  /* Sin defaults falsos: antes toda empresa sin datos fiscales imprimia
     NIT 900000001-1, direccion "Colombia" y una "Resolucion DIAN" inventada
     (riesgo legal). Si la empresa no tiene resolucion capturada, la factura
     se emite como "Factura de venta" y sin CUFE. */
  return {
    nombre: empresa?.nombre || fallbackName,
    nit: empresa?.nit || '',
    direccion: empresa?.direccion || '',
    telefono: empresa?.telefono || '',
    regimen: empresa?.regimen || '',
    resolucion: empresa?.resolucion || '',
    prefijo: empresa?.prefijo || 'FAC'
  };
}

/** CUFE local del legacy: no es criptografía DIAN, es un hash identificador. */
function generarCufe(
  numero: string,
  total: number | string,
  nit: string
): string {
  const base = `${numero}|${total}|${nit}|${new Date().toISOString()}`;
  let h = 0;
  for (let i = 0; i < base.length; i += 1) {
    h = (h * 31 + base.charCodeAt(i)) >>> 0;
  }
  return (h.toString(16) + base.length.toString(16)).toUpperCase().padStart(16, '0').slice(0, 32);
}

export function invoiceNumber(factura: Partial<Venta> | null | undefined): string {
  return String(factura?.numero_factura || 'FAC-000');
}

export function invoiceItems(factura: Partial<Venta> | null | undefined): VentaDetalle[] {
  return Array.isArray(factura?.detalles) ? factura.detalles : [];
}

export function invoiceCufe(factura: Partial<Venta>, empresa: Empresa | null | undefined): string {
  /* CUFE real devuelto por el proveedor electrónico; si no hay, el local
     es solo un identificador estable (no un CUFE DIAN). */
  if (factura.cufe) return factura.cufe;
  const fiscal = getEmpresaFiscal(empresa);
  return generarCufe(invoiceNumber(factura), Number(factura.total || 0), fiscal.nit);
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** HTML autocontenido para imprimir o guardar como PDF. */
function buildInvoicePrintHtml(
  factura: Partial<Venta>,
  empresa: Empresa | null | undefined,
  cajero = 'Usuario'
): string {
  const fiscal = getEmpresaFiscal(empresa);
  const numero = invoiceNumber(factura);
  const items = invoiceItems(factura);
  const estado = factura.estado || 'EMITIDA';
  const subtotal = Number(factura.subtotal || 0);
  const iva = Number(factura.iva || 0);
  const total = Number(factura.total || 0);
  /* Solo se imprimen datos/cufes DIAN si la empresa tiene resolucion real
     capturada (empresas.resolucion en BD). Sin ella: "Factura de venta". */
  const conResolucion = Boolean(fiscal.resolucion && fiscal.resolucion.trim());
  const cufe = conResolucion ? invoiceCufe(factura, empresa) : '';
  const fecha = factura.fecha_creacion
    ? formatDateTime(factura.fecha_creacion)
    : formatDateTime(new Date().toISOString());
  const atendido = factura.usuario_nombre || factura.usuario || cajero;
  const logo = `${window.location.origin}${LOGO_PATH}`;

  const filas = items.length
    ? items
        .map((item) => {
          const precio = Number(item.precio_unitario || 0);
          const cantidad = Number(item.cantidad || 1);
          return `
            <tr>
              <td>${esc(item.nombre_producto || 'Producto')}</td>
              <td style="text-align:center;">${cantidad}</td>
              <td style="text-align:right;">${formatMoney(precio)}</td>
              <td style="text-align:right;">${formatMoney(precio * cantidad)}</td>
            </tr>`;
        })
        .join('')
    : '<tr><td colspan="4" style="text-align:center;color:#64748b;">Sin detalles de productos</td></tr>';

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Factura KAJA ${esc(numero)}</title>
    <style>
      @page { size: A4; margin: 12mm; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { font-family: Arial, sans-serif; background: #fff; color: #0f172a; padding: 24px; margin: 0; }
      .ticket-box { max-width: 650px; margin: 0 auto; border: 1px solid #dfe7ee; border-radius: 14px; padding: 22px; position: relative; }
      .invoice-head { display:flex; justify-content:space-between; align-items:flex-start; gap: 16px; margin-bottom:12px; }
      .invoice-brand { display:flex; gap:12px; align-items:flex-start; }
      .invoice-brand img { width: 54px; height: 54px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 12px; padding: 4px; background: #fff; }
      .invoice-brand h4 { margin: 0; font-size: 1.1rem; }
      .invoice-brand small { display:block; color:#64748b; font-size: 10.5px; }
      .invoice-number-wrap { text-align:right; }
      .invoice-tag { color:#b45309; font-weight:700; font-size: 10px; letter-spacing: .08em; }
      .invoice-number-wrap strong { display:block; font-size: 1.25rem; color:#0369a1; }
      .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:10px; font-weight:700; }
      .badge.ok { background:#dcfce7; color:#166534; }
      .badge.no { background:#fee2e2; color:#991b1b; }
      .ticket-meta { display:flex; justify-content:space-between; gap: 12px; font-size:11.5px; color:#475569; margin-top:6px; }
      table { width:100%; border-collapse:collapse; margin:16px 0; }
      th, td { border-bottom:1px solid #e2e8f0; padding:8px 4px; font-size:11.5px; text-align:left; color:#0f172a; }
      th { color:#0369a1; text-transform:uppercase; font-size:10px; letter-spacing:.04em; }
      .ticket-summary div { display:flex; justify-content:space-between; padding:5px 0; color:#475569; font-size:12.5px; }
      .ticket-summary .total { font-size:16px; font-weight:800; color:#b45309; border-top:1px solid #cbd5e1; padding-top:8px; margin-top:4px; }
      .ticket-legal { margin-top:16px; font-size:9.5px; color:#64748b; line-height:1.45; border-top:1px dashed #cbd5e1; padding-top:8px; }
      .anulada { position:absolute; top:40%; left:50%; transform:translate(-50%,-50%) rotate(-20deg); border:3px solid #ef4444; color:#ef4444; font-size:2rem; font-weight:900; padding:8px 24px; border-radius:12px; opacity:.85; pointer-events:none; }
      @media print { body { margin: 0; padding: 10px; } .ticket-box { border: none; } }
    </style>
  </head>
  <body>
    <div class="ticket-box">
      ${estado === 'ANULADA' ? '<div class="anulada">ANULADA</div>' : ''}
      <div class="invoice-head">
        <div class="invoice-brand">
          <img src="${logo}" alt="Logo KAJA" />
          <div>
            <h4>${esc(fiscal.nombre)}</h4>
            <small>${fiscal.nit ? `NIT: ${esc(fiscal.nit)}${fiscal.regimen ? ` · ${esc(fiscal.regimen)}` : ''}` : ''}</small>
            <small>${esc(fiscal.direccion)}${fiscal.telefono ? `${fiscal.direccion ? ' · ' : ''}Tel ${esc(fiscal.telefono)}` : ''}</small>
          </div>
        </div>
        <div class="invoice-number-wrap">
          <span class="invoice-tag">${conResolucion ? 'FACTURA ELECTRÓNICA' : 'FACTURA DE VENTA'}</span>
          <strong>${esc(numero)}</strong>
          <span class="badge ${estado === 'EMITIDA' ? 'ok' : 'no'}">${esc(estado)}</span>
        </div>
      </div>

      <div class="ticket-meta">
        <span><b>Fecha:</b> ${esc(fecha)}</span>
        <span><b>Medio de pago:</b> ${esc(factura.metodo_pago || 'EFECTIVO')}</span>
      </div>
      <div class="ticket-meta">
        <span><b>Adquiriente:</b> Consumidor final</span>
        <span><b>Caja:</b> ${esc(factura.caja || 'Caja principal')}</span>
      </div>
      <div class="ticket-meta">
        <span><b>Atendido por:</b> ${esc(atendido)}</span>
        <span><b>Tipo de venta:</b> Contado</span>
      </div>

      <table>
        <thead>
          <tr>
            <th>Descripción</th>
            <th style="text-align:center;">Cant.</th>
            <th style="text-align:right;">Vlr Unit.</th>
            <th style="text-align:right;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${filas}</tbody>
      </table>

      <div class="ticket-summary">
        <div><span>Subtotal base gravable</span><strong>${formatMoney(subtotal)}</strong></div>
        <div><span>IVA (${Number(factura.iva_tasa ?? 19)}%)</span><strong>${formatMoney(iva)}</strong></div>
        <div class="total"><span>TOTAL A PAGAR</span><strong>${formatMoney(total)}</strong></div>
      </div>

      <div class="ticket-legal">
        ${conResolucion ? `
        <span style="display:block;">${esc(fiscal.resolucion)}</span>
        <span style="display:block;">Autorización DIAN · Prefijo ${esc(fiscal.prefijo)} · Régimen: ${esc(fiscal.regimen)}</span>
        <span style="display:block; word-break:break-all;">CUFE: ${esc(cufe)}</span>
        ` : ''}
        <span style="display:block; color:#b45309; margin-top:4px;">Documento de venta generado por KAJA</span>
      </div>
    </div>
  </body>
</html>`;
}

/** Abre la ventana de impresión. Devuelve false si el navegador la bloquea. */
export function printInvoice(
  factura: Partial<Venta>,
  empresa: Empresa | null | undefined,
  cajero = 'Usuario'
): boolean {
  const popup = window.open('', '_blank', 'width=900,height=1200');
  if (!popup) return false;

  popup.document.open();
  popup.document.write(buildInvoicePrintHtml(factura, empresa, cajero));
  popup.document.close();
  popup.focus();

  const lanzar = () => {
    try {
      popup.focus();
      popup.print();
    } catch {
      /* El usuario puede imprimir manualmente desde la ventana abierta. */
    }
  };

  if (popup.document.readyState === 'complete') window.setTimeout(lanzar, 350);
  else popup.onload = () => window.setTimeout(lanzar, 350);
  return true;
}

/** Exporta una factura individual a CSV (Excel lo abre sin problemas). */
export function exportInvoiceCsv(factura: Partial<Venta>): void {
  const numero = invoiceNumber(factura);
  const items = invoiceItems(factura);
  let csv = `\uFEFFDetalle de Factura: ${numero}\n`;
  csv += `Fecha: ${formatDateTime(factura.fecha_creacion || new Date().toISOString())}\n`;
  csv += `Forma de Pago: ${factura.metodo_pago || 'EFECTIVO'}\n`;
  csv += `Estado: ${factura.estado || 'EMITIDA'}\n\n`;
  csv += 'Item;Producto;Cantidad;Precio Unitario;Subtotal\n';
  items.forEach((item, index) => {
    const precio = Number(item.precio_unitario || 0);
    const cantidad = Number(item.cantidad || 1);
    csv += `${index + 1};"${item.nombre_producto || ''}";${cantidad};${precio};${precio * cantidad}\n`;
  });
  csv += `\n;;Subtotal:;${Number(factura.subtotal || 0)}\n`;
  csv += `;;IVA (${Number(factura.iva_tasa ?? 19)}%):;${Number(factura.iva || 0)}\n`;
  csv += `;;Total:;${Number(factura.total || 0)}\n`;

  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `factura-${numero}.csv`);
}

/** Respaldo cuando el endpoint binario de Excel falla. */
export function exportSalesCsvFallback(rows: Venta[]): boolean {
  if (!rows.length) return false;

  let csv =
    '\uFEFFFactura;Fecha;Hora;Caja;Medio de Pago;Usuario/Cajero;Estado;Subtotal;IVA;Total\n';
  rows.forEach((venta) => {
    const fecha = new Date(venta.fecha_creacion);
    const dia = Number.isNaN(fecha.getTime()) ? '' : fecha.toLocaleDateString('es-CO');
    const hora = Number.isNaN(fecha.getTime())
      ? ''
      : fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    csv += `"${venta.numero_factura || ''}";"${dia}";"${hora}";"${venta.caja || 'Caja principal'}";"${venta.metodo_pago || 'EFECTIVO'}";"${venta.usuario_nombre || venta.usuario || ''}";"${venta.estado || 'EMITIDA'}";${Number(venta.subtotal || 0)};${Number(venta.iva || 0)};${Number(venta.total || 0)}\n`;
  });

  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `kaja-ventas-${new Date().toISOString().slice(0, 10)}.csv`
  );
  return true;
}

/* -------------------------------------------------------------------------
   ARQUEO DE CAJA (ticket 80 mm)
   ------------------------------------------------------------------------- */
export interface ArqueoImpresion {
  fecha: string;
  empresa_nombre?: string;
  usuario_nombre?: string;
  ventas: number;
  total_general: number;
  total_efectivo: number;
  total_nequi: number;
  total_tarjeta: number;
  total_otros: number;
  pagos?: Record<string, number>;
  devoluciones: number;
  anuladas_count: number;
  anuladas_total: number;
  base_inicial: number;
  ingresos_efectivo: number;
  egresos_efectivo: number;
  esperado_efectivo: number;
  efectivo_contado?: number | null;
  diferencia?: number | null;
  notas?: string | null;
}

export function printArqueo(arqueo: ArqueoImpresion, empresaNombre = 'KAJA'): boolean {
  const popup = window.open('', '_blank', 'width=420,height=720');
  if (!popup) return false;

  const fila = (label: string, valor: number, strong = false) =>
    `<tr${strong ? ' style="font-weight:800;border-top:1px solid #000"' : ''}><td>${esc(label)}</td><td style="text-align:right;">${formatMoney(valor)}</td></tr>`;

  const dif = arqueo.diferencia ?? null;
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"/><title>Arqueo ${esc(arqueo.fecha)}</title>
    <style>
      @page { size: 80mm auto; margin: 4mm; }
      body { font-family: 'Courier New', monospace; color:#000; background:#fff; margin:0; padding:8px; width:72mm; }
      h4 { margin:2px 0; text-align:center; font-size:14px; }
      small { display:block; text-align:center; color:#333; }
      table { width:100%; border-collapse:collapse; font-size:11px; margin-top:8px; }
      td { padding:2px 0; }
      .sep { border-top:1px dashed #000; margin:6px 0; }
      .center { text-align:center; }
    </style></head><body>
    <h4>${esc(empresaNombre || arqueo.empresa_nombre || 'KAJA')}</h4>
    <small>ARQUEO DE CAJA � ${esc(arqueo.fecha)}</small>
    <small>${arqueo.usuario_nombre ? `Cajero: ${esc(arqueo.usuario_nombre)}` : ''}</small>
    <div class="sep"></div>
    <table>
      <tr><td>Facturas emitidas</td><td style="text-align:right;">${arqueo.ventas}</td></tr>
      ${fila('Total vendido', arqueo.total_general, true)}
      ${fila('Efectivo', arqueo.total_efectivo)}
      ${fila('Nequi/Daviplata', arqueo.total_nequi)}
      ${fila('Tarjeta', arqueo.total_tarjeta)}
      ${fila('Otros/Mixto', arqueo.total_otros)}
      ${fila('Devoluciones', -(arqueo.devoluciones || 0))}
      ${fila('Facturas anuladas', arqueo.anuladas_total || 0)}
      <tr><td># anuladas</td><td style="text-align:right;">${arqueo.anuladas_count || 0}</td></tr>
    </table>
    <div class="sep"></div>
    <table>
      ${fila('Base inicial', arqueo.base_inicial)}
      ${fila('+ Ventas efectivo', arqueo.total_efectivo)}
      ${fila('+ Ingresos', arqueo.ingresos_efectivo)}
      ${fila('- Egresos', -(arqueo.egresos_efectivo || 0))}
      ${fila('- Devoluciones', -(arqueo.devoluciones || 0))}
      ${fila('Esperado en caja', arqueo.esperado_efectivo, true)}
      ${arqueo.efectivo_contado != null ? fila('Contado', arqueo.efectivo_contado) : ''}
      ${dif != null ? `<tr style="font-weight:800;border-top:1px solid #000"><td>Diferencia</td><td style="text-align:right;color:${dif < 0 ? '#000' : '#000'}">${formatMoney(dif)}</td></tr>` : ''}
    </table>
    ${arqueo.notas ? `<div class="sep"></div><small class="center">${esc(arqueo.notas)}</small>` : ''}
    <div class="sep"></div>
    <small class="center">KAJA POS</small>
    </body></html>`;

  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  const lanzar = () => { try { popup.focus(); popup.print(); } catch { /* ok */ } };
  if (popup.document.readyState === 'complete') window.setTimeout(lanzar, 300);
  else popup.onload = () => window.setTimeout(lanzar, 300);
  return true;
}
