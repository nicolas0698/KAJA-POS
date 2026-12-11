/* =========================================================================
   NUCLEO DE TOTALES  -  identico al backend (venta.model.js / preventa.model.js)
   SIN DECIMALES (COP entero). total mostrado == total enviado == total
   persistido == suma de pagos, con IVA y sin IVA.

   roundCOP(n)        = Math.round(n)                 // entero, sin decimales
   subtotal_linea     = roundCOP(precio_unitario * cantidad)
   subtotal           = roundCOP(suma subtotal_linea)
   iva_tasa           = aplicar_iva ? empresa.iva_tasa (default 19) : 0
   iva                = aplicar_iva ? roundCOP(subtotal * iva_tasa / 100) : 0
   total              = subtotal + iva                // entero
   ========================================================================= */

/** Redondeo COP a ENTERO, sin decimales (igual que backend roundCOP). */
export function roundCOP(value: number | string | null | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n + Number.EPSILON);
}

/** Compatibilidad: `roundMoney` ahora redondea a entero COP (sin decimales). */
export function roundMoney(value: number | string | null | undefined): number {
  return roundCOP(value);
}

export interface LineaTotal {
  precio_unitario: number | string;
  cantidad: number | string;
}

/** Subtotal COP entero, redondeado por linea, identico al backend. */
export function calcularSubtotal(items: LineaTotal[]): number {
  return roundCOP(items.reduce((suma, item) => suma + roundCOP(Number(item.precio_unitario) * Number(item.cantidad)), 0));
}

export interface TotalesVenta {
  subtotal: number;
  iva: number;
  total: number;
  iva_tasa: number;
  aplicar_iva: boolean;
}

/** Totales COP enteros. `aplicar_iva=false` => iva=0, total=subtotal, iva_tasa=0. */
export function calcularTotales(params: { subtotal: number; ivaTasa: number; aplicarIva: boolean }): TotalesVenta {
  const subtotal = roundCOP(params.subtotal);
  const aplicarIva = Boolean(params.aplicarIva);
  const ivaTasa = aplicarIva ? Math.max(0, Number.isFinite(params.ivaTasa) ? params.ivaTasa : 0) : 0;
  const iva = aplicarIva ? roundCOP(subtotal * (ivaTasa / 100)) : 0;
  const total = subtotal + iva;
  return { subtotal, iva, total, iva_tasa: ivaTasa, aplicar_iva: aplicarIva };
}

/** Tasa de IVA de la empresa (default 19, minimo 0). */
export function ivaTasaEmpresa(empresa: { iva_tasa?: number | string | null } | null | undefined): number {
  const n = Number(empresa?.iva_tasa ?? 19);
  return Math.max(0, Number.isFinite(n) ? n : 19);
}

/** Lee `aplicar_iva` (number 0/1, boolean, string) robustamente. */
export function leerAplicarIva(value: number | boolean | string | null | undefined, def = true): boolean {
  if (value === undefined || value === null) return def;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return value === '1' || value.toLowerCase() === 'true';
}

/** Tolerancia al comparar suma de pagos vs total. Con enteros COP es 0. */
export const TOLERANCIA_PAGO = 0.02;

/** Parsea dinero COP ENTERO aceptando formato es-CO: `.` de miles, `,` decimal
   (`1.000`->1000, `1.000.000`->1000000, `1.000,50`->1001). Sin decimales. */
export function parseCOP(value: number | string | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : 0;
  let s = String(value ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  if (s.includes(',')) {
    // es-CO: `,` = decimal; `.` previos = miles.
    const idx = s.lastIndexOf(',');
    const intPart = s.slice(0, idx).replace(/\./g, '').replace(/,/g, '');
    const fracPart = s.slice(idx + 1).replace(/[^\d]/g, '');
    s = `${intPart || '0'}.${fracPart || '0'}`;
  } else {
    // sin `,`: `.` = miles.
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}
