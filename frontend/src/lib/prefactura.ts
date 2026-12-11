/* PREFACTURA (proforma) DE MESA  -  antes de cerrar, sin stock ni factura.
   Reutiliza printInvoice/InvoiceTicket. `estado='PREFACTURA'`. */
import type { Empresa, Preventa, PreventaDetalle, Venta, VentaDetalle } from './types';
import { printInvoice, type InvoicePrintFormat } from './invoice';
import { calcularSubtotal, calcularTotales, leerAplicarIva } from './money';

/** Detalle de preventa -> VentaDetalle. */
export function preventaDetalleToVentaDetalle(d: PreventaDetalle, ventaId = 0): VentaDetalle {
  return {
    id: d.id,
    venta_id: ventaId,
    producto_id: d.producto_id,
    codigo: d.codigo || '',
    nombre_producto: d.nombre_producto,
    cantidad: Number(d.cantidad),
    precio_unitario: Number(d.precio_unitario),
    subtotal: Number(d.subtotal)
  };
}

/** Construye una `Partial<Venta>` de previsualización desde una mesa/preventa
   (o sus items locales). NO crea venta; no afecta stock. */
export function preventaToPrefactura(
  preventa: Partial<Preventa> | null | undefined,
  opts: {
    items?: Array<{ producto_id?: number | null; codigo?: string; nombre_producto?: string; cantidad: number; precio_unitario: number; cuenta?: number }>;
    metodo_pago?: string;
    caja?: string;
    empresa_id?: number;
    cuenta?: number;
  } = {}
): Partial<Venta> {
  const detallesPreventa = preventa?.detalles || [];
  /* Los items locales pueden venir sin nombre/código (p. ej. el payload de la
     API solo lleva id, cantidad y precio). Se completan desde los detalles
     guardados de la preventa para que la prefactura SIEMPRE discrimine los
     nombres de los productos. */
  const detallesBase: PreventaDetalle[] = opts.items
    ? opts.items.map((it, idx) => {
        const guardado = it.producto_id != null
          ? detallesPreventa.find((d) => Number(d.producto_id) === Number(it.producto_id))
          : undefined;
        return {
          id: idx + 1,
          producto_id: it.producto_id ?? null,
          codigo: it.codigo || guardado?.codigo || '',
          nombre_producto: it.nombre_producto || guardado?.nombre_producto || '',
          cantidad: Number(it.cantidad),
          precio_unitario: Number(it.precio_unitario),
          subtotal: Number((Number(it.precio_unitario) * Number(it.cantidad)).toFixed(2)),
          cuenta: Number(it.cuenta ?? opts.cuenta ?? 1)
        };
      })
    : detallesPreventa;

  const mesaLabel = preventa?.mesa_nombre || (preventa?.mesa_numero != null ? `Mesa ${preventa.mesa_numero}` : 'Mesa');
  const numero = preventa?.numero_preventa || `PREF-${mesaLabel}`;

  return {
    id: preventa?.id ?? 0,
    empresa_id: opts.empresa_id ?? preventa?.empresa_id ?? 0,
    usuario_id: preventa?.usuario_id ?? null,
    numero_factura: numero,
    caja: opts.caja || 'Caja principal',
    metodo_pago: opts.metodo_pago || 'EFECTIVO',
    subtotal: Number(preventa?.subtotal ?? 0),
    iva: Number(preventa?.iva ?? 0),
    iva_tasa: Number(preventa?.iva_tasa ?? 0),
    total: Number(preventa?.total ?? 0),
    estado: 'EMITIDA', // el título/leyenda de prefactura lo controla `documento`
    fecha_creacion: preventa?.fecha_creacion || new Date().toISOString(),
    detalles: detallesBase.map((d) => preventaDetalleToVentaDetalle(d)),
    /* `Pago`. Con items locales (p. ej. una CUENTA) recalcula subtotal,
       IVA y total para la selección elegida, con el mismo núcleo del POS. */
    ...(opts.items
      ? (() => {
          const subtotalItems = calcularSubtotal(opts.items!.map((i) => ({
            precio_unitario: Number(i.precio_unitario),
            cantidad: Number(i.cantidad)
          })));
          const totales = calcularTotales({
            subtotal: subtotalItems,
            ivaTasa: Number(preventa?.iva_tasa ?? 0),
            aplicarIva: leerAplicarIva(preventa?.aplicar_iva, false)
          });
          return {
            subtotal: totales.subtotal,
            iva: totales.iva,
            total: totales.total,
            iva_tasa: totales.iva_tasa
          };
        })()
      : {})
  };
}

/** Imprime PREFACTURA (proforma) de la mesa antes de cerrar. Devuelve false si popup bloqueado. */
export function printPrefactura(
  preventa: Partial<Preventa> | null | undefined,
  empresa: Empresa | null | undefined,
  cajero = 'Usuario',
  opts: Parameters<typeof preventaToPrefactura>[1] = {},
  printOpts: { formato?: InvoicePrintFormat; cuenta?: number } = {}
): boolean {
  const preview = preventaToPrefactura(preventa, opts);
  const cuenta = printOpts.cuenta ?? opts.cuenta;
  preview.numero_factura = `PREFACTURA-${preventa?.numero_preventa || `MESA${preventa?.mesa_numero ?? ''}`}${cuenta ? `-C${cuenta}` : ''}`;
  /* Evita imprimir "Mesa: Mesa 3": si el nombre ya trae el prefijo, se quita. */
  const mesaNombre = preventa?.mesa_nombre?.trim();
  const mesa = mesaNombre
    ? mesaNombre.replace(/^mesa\s+/i, '')
    : preventa?.mesa_numero != null
      ? String(preventa.mesa_numero)
      : undefined;
  /* `documento: 'PREFACTURA'` controla el título, la leyenda y que no se
     impriman resolución/CUFE: la prefactura no es un documento fiscal. */
  return printInvoice(preview, empresa, cajero, {
    documento: 'PREFACTURA',
    mesa,
    cuenta,
    formato: printOpts.formato
  });
}
