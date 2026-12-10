import type { Empresa, Venta, VentaDetalle } from './types';
import { formatDateTime, formatMoney } from './format';
import { safeGet, safeSet } from './storage';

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

/* -------------------------------------------------------------------------
   FORMATO DE IMPRESIÓN
   -------------------------------------------------------------------------
   La caja imprime normalmente en una POS térmica de 80 mm. Dejamos A4 para
   respaldos/PDF y 58 mm para impresoras portátiles. La preferencia vive en
   localStorage para no tener que elegirla en cada venta. */
export type InvoicePrintFormat = 'a4' | '80mm' | '58mm';
export type InvoiceDocumentKind = 'FACTURA' | 'PREFACTURA';

const PRINT_FORMAT_KEY = 'kajaInvoicePrintFormat';

export function getInvoicePrintFormat(): InvoicePrintFormat {
  const guardado = safeGet(PRINT_FORMAT_KEY);
  return guardado === 'a4' || guardado === '58mm' || guardado === '80mm' ? guardado : '80mm';
}

export function setInvoicePrintFormat(formato: InvoicePrintFormat): void {
  safeSet(PRINT_FORMAT_KEY, formato);
}

export interface InvoicePrintOptions {
  formato?: InvoicePrintFormat;
  documento?: InvoiceDocumentKind;
  /** Mesa de origen cuando se imprime una prefactura. */
  mesa?: string;
  /** Sub-cuenta de la mesa (prefactura/cobro por cuenta). */
  cuenta?: number | string;
}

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
  cajero = 'Usuario',
  opts: InvoicePrintOptions = {}
): string {
  const fiscal = getEmpresaFiscal(empresa);
  const numero = invoiceNumber(factura);
  const items = invoiceItems(factura);
  const estado = factura.estado || 'EMITIDA';
  const esPrefactura = opts.documento === 'PREFACTURA';
  const subtotal = Number(factura.subtotal || 0);
  const iva = Number(factura.iva || 0);
  const total = Number(factura.total || 0);
  const ivaTasa = Number(factura.iva_tasa ?? 19);
  /* COP sin IVA: se imprime "Sin IVA" en vez de "IVA (0%)". */
  const ivaLabel = ivaTasa === 0 && iva === 0 ? 'Sin IVA' : `IVA (${ivaTasa}%)`;
  const conResolucion = !esPrefactura && Boolean(fiscal.resolucion && fiscal.resolucion.trim());
  const cufe = conResolucion ? invoiceCufe(factura, empresa) : '';
  const fecha = factura.fecha_creacion
    ? formatDateTime(factura.fecha_creacion)
    : formatDateTime(new Date().toISOString());
  const atendido = factura.usuario_nombre || factura.usuario || cajero;
  const logo = `${window.location.origin}${LOGO_PATH}`;
  const titulo = esPrefactura
    ? 'PREFACTURA'
    : conResolucion
      ? 'FACTURA ELECTRÓNICA'
      : 'FACTURA DE VENTA';

  const filas = items.length
    ? items
        .map((item) => {
          const precio = Number(item.precio_unitario || 0);
          const cantidad = Number(item.cantidad || 1);
          return `
            <tr>
              <td>${esc(item.nombre_producto || item.codigo || 'Producto')}</td>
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
      .badge.warn { background:#fef3c7; color:#92400e; }
      .prefactura-note { margin:0 0 12px; border:1px dashed #d97706; border-radius:10px; background:#fffbeb; color:#92400e; padding:8px 12px; font-size:11px; font-weight:700; text-align:center; letter-spacing:.04em; text-transform:uppercase; }
      @media print { body { margin: 0; padding: 10px; } .ticket-box { border: none; } }
    </style>
  </head>
  <body>
    <div class="ticket-box">
      ${estado === 'ANULADA' && !esPrefactura ? '<div class="anulada">ANULADA</div>' : ''}
      ${esPrefactura ? '<div class="prefactura-note">Prefactura · No es factura de venta · Sin validez fiscal</div>' : ''}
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
          <span class="invoice-tag">${titulo}</span>
          <strong>${esc(numero)}</strong>
          <span class="badge ${esPrefactura ? 'warn' : estado === 'EMITIDA' ? 'ok' : 'no'}">${esc(esPrefactura ? 'PREFACTURA' : estado)}</span>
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
        <span>${opts.mesa ? `<b>Mesa:</b> ${esc(opts.mesa)}` : '<b>Tipo de venta:</b> Contado'}</span>
      </div>
      ${opts.cuenta ? `<div class="ticket-meta"><span><b>Cuenta:</b> ${esc(opts.cuenta)}</span></div>` : ''}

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
        <div><span>${ivaLabel}</span><strong>${formatMoney(iva)}</strong></div>
        <div class="total"><span>TOTAL A PAGAR</span><strong>${formatMoney(total)}</strong></div>
      </div>

      <div class="ticket-legal">
        ${conResolucion ? `
        <span style="display:block;">${esc(fiscal.resolucion)}</span>
        <span style="display:block;">Autorización DIAN · Prefijo ${esc(fiscal.prefijo)} · Régimen: ${esc(fiscal.regimen)}</span>
        <span style="display:block; word-break:break-all;">CUFE: ${esc(cufe)}</span>
        ` : ''}
        <span style="display:block; color:#b45309; margin-top:4px;">
          ${esPrefactura
            ? 'Prefactura generada por KAJA. No constituye factura de venta ni titula mercancía. La factura se emite al cerrar la mesa.'
            : 'Documento de venta generado por KAJA'}
        </span>
      </div>
    </div>
  </body>
</html>`;
}

/* Ticket térmico para POS (80 mm / 58 mm). Sin colores ni tabla ancha:
   fuente monoespaciada, líneas punteadas y totales alineados a la derecha. */
function buildPosTicketHtml(
  factura: Partial<Venta>,
  empresa: Empresa | null | undefined,
  cajero: string,
  opts: InvoicePrintOptions
): string {
  const formato = opts.formato === '58mm' ? '58mm' : '80mm';
  const papel = formato === '58mm' ? 58 : 80;
  const ancho = formato === '58mm' ? 50 : 72;
  const fiscal = getEmpresaFiscal(empresa);
  const numero = invoiceNumber(factura);
  const items = invoiceItems(factura);
  const estado = factura.estado || 'EMITIDA';
  const esPrefactura = opts.documento === 'PREFACTURA';
  const subtotal = Number(factura.subtotal || 0);
  const iva = Number(factura.iva || 0);
  const total = Number(factura.total || 0);
  const ivaTasa = Number(factura.iva_tasa ?? 19);
  /* La prefactura nunca es documento fiscal: no imprime resolución ni CUFE. */
  const conResolucion = !esPrefactura && Boolean(fiscal.resolucion && fiscal.resolucion.trim());
  const cufe = conResolucion ? invoiceCufe(factura, empresa) : '';
  const fecha = factura.fecha_creacion
    ? formatDateTime(factura.fecha_creacion)
    : formatDateTime(new Date().toISOString());
  const atendido = factura.usuario_nombre || factura.usuario || cajero;
  const logo = `${window.location.origin}${LOGO_PATH}`;
  const pagos = Array.isArray(factura.pagos) ? factura.pagos : [];
  const ivaLabel = ivaTasa === 0 && iva === 0 ? 'Sin IVA' : `IVA (${ivaTasa}%)`;
  const titulo = esPrefactura
    ? 'PREFACTURA'
    : conResolucion
      ? 'FACTURA ELECTRÓNICA'
      : 'FACTURA DE VENTA';

  const filas = items.length
    ? items
        .map((item) => {
          const precio = Number(item.precio_unitario || 0);
          const cantidad = Number(item.cantidad || 1);
          return `<div class="item">
            <div class="item-name">${esc(item.nombre_producto || item.codigo || 'Producto')}</div>
            <div class="item-line"><span>${cantidad} x ${formatMoney(precio)}</span><span>${formatMoney(precio * cantidad)}</span></div>
          </div>`;
        })
        .join('')
    : '<div class="item center">Sin detalles de productos</div>';

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>${esPrefactura ? 'Prefactura' : 'Factura'} ${esc(numero)}</title>
    <style>
      @page { size: ${papel}mm auto; margin: 2mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      html, body { margin: 0; padding: 0; background: #fff; color: #000; }
      body { width: ${ancho}mm; margin: 0 auto; padding: 1mm 0 3mm; font-family: 'Courier New', Consolas, monospace; font-size: 11px; line-height: 1.35; }
      .center { text-align: center; }
      .logo { display: block; width: auto; max-height: 13mm; max-width: 38mm; margin: 0 auto 1.5mm; filter: grayscale(1) contrast(1.6); }
      .company { font-size: 12px; font-weight: 700; line-height: 1.2; }
      .meta { font-size: 9.5px; }
      .sep { border-top: 1px dashed #000; margin: 1.5mm 0; }
      .row { display: flex; justify-content: space-between; gap: 3mm; font-size: 10px; }
      .row > span:last-child { text-align: right; white-space: nowrap; }
      h1 { font-size: 13px; margin: 0.5mm 0; letter-spacing: 0.04em; }
      .prefactura { font-size: 9px; font-weight: 700; margin: 0.5mm 0 1mm; }
      .badge { display: inline-block; border: 1px solid #000; border-radius: 1mm; padding: 0 2mm; font-size: 9px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
      .item { padding: 1.2mm 0; border-bottom: 1px dotted #000; }
      .item:last-child { border-bottom: 0; }
      .item-name { font-size: 10px; font-weight: 700; word-break: break-word; }
      .item-line { display: flex; justify-content: space-between; gap: 3mm; font-size: 10px; }
      .totals .row { padding: 0.4mm 0; font-size: 11px; }
      .totals .total { font-size: 14px; font-weight: 700; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 1mm 0; margin: 0.6mm 0; }
      .legal { font-size: 8px; line-height: 1.3; word-break: break-word; }
    </style>
  </head>
  <body>
    <img class="logo" src="${logo}" alt="Logo KAJA" />
    <div class="center">
      <div class="company">${esc(fiscal.nombre)}</div>
      ${fiscal.nit ? `<div class="meta">NIT ${esc(fiscal.nit)}${fiscal.regimen ? ` · ${esc(fiscal.regimen)}` : ''}</div>` : ''}
      ${fiscal.direccion ? `<div class="meta">${esc(fiscal.direccion)}</div>` : ''}
      ${fiscal.telefono ? `<div class="meta">Tel ${esc(fiscal.telefono)}</div>` : ''}
    </div>
    <div class="sep"></div>
    <div class="center">
      <h1>${titulo}</h1>
      ${esPrefactura ? '<div class="prefactura">NO ES FACTURA DE VENTA · SIN VALIDEZ FISCAL</div>' : ''}
      <div class="badge">${esc(esPrefactura ? 'PREFACTURA' : estado)}</div>
      <div class="meta" style="margin-top:1mm;">${esc(numero)}</div>
    </div>
    <div class="sep"></div>
    <div class="row"><span>Fecha</span><span>${esc(fecha)}</span></div>
    ${opts.mesa ? `<div class="row"><span>Mesa</span><span>${esc(opts.mesa)}</span></div>` : ''}
    ${opts.cuenta ? `<div class="row"><span>Cuenta</span><span>${esc(opts.cuenta)}</span></div>` : ''}
    <div class="row"><span>Caja</span><span>${esc(factura.caja || 'Caja principal')}</span></div>
    <div class="row"><span>Atendido por</span><span>${esc(atendido)}</span></div>
    <div class="row"><span>Medio de pago</span><span>${esc(factura.metodo_pago || 'EFECTIVO')}</span></div>
    <div class="sep"></div>
    <div class="items">${filas}</div>
    <div class="sep"></div>
    <div class="totals">
      <div class="row"><span>Subtotal</span><span>${formatMoney(subtotal)}</span></div>
      <div class="row"><span>${esc(ivaLabel)}</span><span>${formatMoney(iva)}</span></div>
      <div class="row total"><span>TOTAL</span><span>${formatMoney(total)}</span></div>
    </div>
    ${pagos.length > 1 ? `<div class="sep"></div>${pagos.map((pago) => `<div class="row"><span>${esc(pago.metodo_pago)}</span><span>${formatMoney(Number(pago.monto))}</span></div>`).join('')}` : ''}
    ${conResolucion ? `<div class="sep"></div><div class="legal">
      <div>${esc(fiscal.resolucion)}</div>
      <div>Prefijo ${esc(fiscal.prefijo)} · Régimen ${esc(fiscal.regimen)}</div>
      <div>CUFE: ${esc(cufe)}</div>
    </div>` : ''}
    <div class="sep"></div>
    <div class="center legal">
      ${esPrefactura
        ? 'Prefactura generada por KAJA.<br/>No constituye factura de venta ni titula mercancía.'
        : 'Documento de venta generado por KAJA'}
    </div>
  </body>
</html>`;
}

/** Abre la ventana de impresión. Devuelve false si el navegador la bloquea. */
export function printInvoice(
  factura: Partial<Venta>,
  empresa: Empresa | null | undefined,
  cajero = 'Usuario',
  opts: InvoicePrintOptions = {}
): boolean {
  const formato = opts.formato ?? getInvoicePrintFormat();
  const esTicket = formato !== 'a4';
  const html = esTicket
    ? buildPosTicketHtml(factura, empresa, cajero, { ...opts, formato })
    : buildInvoicePrintHtml(factura, empresa, cajero, opts);

  const popup = window.open(
    '',
    '_blank',
    esTicket ? 'width=420,height=900' : 'width=900,height=1200'
  );
  if (!popup) return false;

  popup.document.open();
  popup.document.write(html);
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

  /* Esperar a que el logo cargue: si print() se ejecuta antes, el ticket sale
     sin imagen. */
  const esperarImagenes = () => {
    const imagenes = Array.from(popup.document.images);
    if (!imagenes.length) {
      window.setTimeout(lanzar, 250);
      return;
    }
    let pendientes = imagenes.length;
    const listo = () => {
      pendientes -= 1;
      if (pendientes <= 0) window.setTimeout(lanzar, 250);
    };
    imagenes.forEach((img) => {
      if (img.complete) {
        if (img.naturalWidth === 0) img.style.visibility = 'hidden';
        listo();
      } else {
        img.addEventListener('load', listo, { once: true });
        img.addEventListener(
          'error',
          () => {
            img.style.visibility = 'hidden';
            listo();
          },
          { once: true }
        );
      }
    });
  };

  if (popup.document.readyState === 'complete') esperarImagenes();
  else popup.onload = esperarImagenes;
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
    <small>ARQUEO DE CAJA · ${esc(arqueo.fecha)}</small>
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
