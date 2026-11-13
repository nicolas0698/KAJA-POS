/** Formateadores compartidos. Mantienen el formato es-CO del panel legacy. */

const nfMoney = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

/** Dinero sin decimales: `$1.234` (igual que el legacy). */
export function formatMoney(value: number | string | null | undefined): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '$0';
  return `$${nfMoney.format(Math.round(n))}`;
}

/** Dinero con decimales opcionales (facturas / precios unitarios). */
export function formatMoneyDecimal(value: number | string | null | undefined): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '$0,00';
  return `$${n.toLocaleString('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

export function formatNumber(value: number | string | null | undefined): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('es-CO');
}

export function toNumber(value: number | string | null | undefined): number {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

/** `2026-11-11T14:03:22.000Z` → `11/11/2026, 09:03` */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '--';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16).replace('T', ' ');
  return d.toLocaleString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '--';
  const d = new Date(`${value}`.slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Fecha local en formato ISO corto (YYYY-MM-DD) sin desfase UTC. */
export function todayISO(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Date local -> YYYY-MM-DD (sin pasar por UTC). */
export function toISODate(fecha: Date): string {
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const day = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${m}-${day}`;
}

/** Lunes de la semana de una fecha ISO. */
export function lunesDe(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

/** Suma dias a una fecha ISO local. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00`);
  d.setDate(d.getDate() + dias);
  return toISODate(d);
}

/** Las 7 fechas de una semana que empieza en lunes. */
export function semanaDesde(desde: string): string[] {
  return Array.from({ length: 7 }, (_, indice) => sumarDias(desde, indice));
}

export function initials(name: string | null | undefined): string {
  return String(name || '?')
    .trim()
    .charAt(0)
    .toUpperCase();
}
