/* =========================================================================
   NUCLEO DE TOTALES — identico al backend (venta.model.js / preventa.model.js)
   Garantiza que "los valores del total coincidan": total mostrado == total
   enviado == total persistido == suma de pagos.

   subtotal_linea = roundMoney(precio_unitario * cantidad)   // redondeo POR LINEA
   subtotal       = roundMoney(suma subtotal_linea)
   iva_tasa       = aplicar_iva ? empresa.iva_tasa (default 19) : 0
   iva            = aplicar_iva ? roundMoney(subtotal * iva_tasa / 100) : 0
   total          = roundMoney(subtotal + iva)
   ========================================================================= */

/** Redondeo monetario a 2 decimales (mismo criterio que backend roundMoney). */
export function roundMoney(value: number | string | null | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface LineaTotal {
  precio_unitario: number | string;
  cantidad: number | string;
}

/** Subtotal redondeado por linea, identico al backend. */
export function calcularSubtotal(items: LineaTotal[]): number {
  return roundMoney(items.reduce((suma, item) => suma + roundMoney(Number(item.precio_unitario) * Number(item.cantidad)), 0));
}

export interface TotalesVenta {
  subtotal: number;
  iva: number;
  total: number;
  iva_tasa: number;
  aplicar_iva: boolean;
}

/** Totales de una venta/mesa. `aplicar_iva=false` => iva=0, total=subtotal, iva_tasa=0. */
export function calcularTotales(params: { subtotal: number; ivaTasa: number; aplicarIva: boolean }): TotalesVenta {
  const subtotal = roundMoney(params.subtotal);
  const aplicarIva = Boolean(params.aplicarIva);
  const ivaTasa = aplicarIva ? Math.max(0, Number.isFinite(params.ivaTasa) ? params.ivaTasa : 0) : 0;
  const iva = aplicarIva ? roundMoney(subtotal * (ivaTasa / 100)) : 0;
  const total = roundMoney(subtotal + iva);
  return { subtotal, iva, total, iva_tasa: ivaTasa, aplicar_iva: aplicarIva };
}

/** Tasa de IVA de la empresa (default 19, minimo 0). */
export function ivaTasaEmpresa(empresa: { iva_tasa?: number | string | null } | null | undefined): number {
  const n = Number(empresa?.iva_tasa ?? 19);
  return Math.max(0, Number.isFinite(n) ? n : 19);
}

/** Lee `aplicar_iva` (number 0/1, boolean, string) robustamente. */
export function leerAplicarIva(value: number | boolean | string | null | undefined, def = false): boolean {
  if (value === undefined || value === null) return def;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return value === '1' || value.toLowerCase() === 'true';
}

/** Tolerancia al comparar suma de pagos vs total (igual que backend ±0.02). */
export const TOLERANCIA_PAGO = 0.02;
