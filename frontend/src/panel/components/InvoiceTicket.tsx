import type { Empresa, Venta } from '../../lib/types';
import { formatDateTime, formatMoney } from '../../lib/format';
import {
  getEmpresaFiscal,
  invoiceCufe,
  invoiceItems,
  invoiceNumber
} from '../../lib/invoice';

/* =========================================================================
   TICKET DE FACTURA (pantalla)
   Misma información y jerarquía que la factura legacy
   (main.js:2778-2859), pero en React/Tailwind y sin HTML inyectado.
   ========================================================================= */

export function InvoiceTicket({
  factura,
  empresa,
  cajero = 'Usuario'
}: {
  factura: Partial<Venta>;
  empresa: Empresa | null | undefined;
  cajero?: string;
}) {
  const fiscal = getEmpresaFiscal(empresa);
  const numero = invoiceNumber(factura);
  const items = invoiceItems(factura);
  const estado = factura.estado || 'EMITIDA';
  const anulada = estado === 'ANULADA';
  const subtotal = Number(factura.subtotal || 0);
  const iva = Number(factura.iva || 0);
  const total = Number(factura.total || 0);
  /* Solo se muestran datos/cufe DIAN si la empresa tiene resolucion real. */
  const conResolucion = Boolean(fiscal.resolucion && fiscal.resolucion.trim());
  const cufe = conResolucion ? invoiceCufe(factura, empresa) : '';
  const fecha = factura.fecha_creacion
    ? formatDateTime(factura.fecha_creacion)
    : formatDateTime(new Date().toISOString());
  const atendido = factura.usuario_nombre || factura.usuario || cajero;

  return (
    <div className="relative overflow-hidden rounded-kaja-lg border border-kaja-yellow/35 bg-slate-950/80 p-4 text-slate-100 shadow-kaja-soft">
      {anulada ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[38%] z-10 -translate-x-1/2 -translate-y-1/2 -rotate-[20deg] rounded-xl border-[3px] border-red-500 px-6 py-2 text-3xl font-black tracking-widest text-red-500 opacity-85"
        >
          ANULADA
        </div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-slate-600/60 bg-white/95 p-1">
            <img
              src="/landing/assets/logo-kaja.png"
              alt="Logo KAJA"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h4 className="truncate text-[15px] font-bold text-white">{fiscal.nombre}</h4>
            {fiscal.nit ? (
              <small className="block text-[11px] text-slate-400">
                NIT: {fiscal.nit}
                {fiscal.regimen ? ` · ${fiscal.regimen}` : ''}
              </small>
            ) : null}
            {fiscal.direccion || fiscal.telefono ? (
              <small className="block text-[11px] text-slate-400">
                {fiscal.direccion}
                {fiscal.telefono ? `${fiscal.direccion ? ' · ' : ''}Tel ${fiscal.telefono}` : ''}
              </small>
            ) : null}
          </div>
        </div>

        <div className="text-right">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-kaja-yellow">
            {conResolucion ? 'Factura electrónica' : 'Factura de venta'}
          </span>
          <strong className="block text-lg font-extrabold text-kaja-blue">{numero}</strong>
          <span
            className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              anulada
                ? 'border-red-400/40 bg-red-400/10 text-red-300'
                : 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
            }`}
          >
            {estado}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-1 border-t border-slate-700/50 pt-3 text-[11px] text-slate-300">
        <div className="flex flex-wrap justify-between gap-2">
          <span>
            <b>Fecha:</b> {fecha}
          </span>
          <span>
            <b>Medio de pago:</b> {factura.metodo_pago || 'EFECTIVO'}
          </span>
          {factura.pagos && factura.pagos.length > 1 ? (
            <span className="w-full text-[9px] text-slate-500">
              {factura.pagos.map((pago) => `${pago.metodo_pago}: ${formatMoney(Number(pago.monto))}`).join(' · ')}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span>
            <b>Adquiriente:</b> Consumidor final
          </span>
          <span>
            <b>Caja:</b> {factura.caja || 'Caja principal'}
          </span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span>
            <b>Atendido por:</b> {atendido}
          </span>
          <span>
            <b>Tipo de venta:</b> Contado
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-kaja border border-slate-700/60">
        <table className="w-full min-w-[420px] border-collapse text-[11.5px]">
          <thead className="bg-slate-900/90">
            <tr className="text-[10px] uppercase tracking-wide text-kaja-blue">
              <th className="px-2 py-1.5 text-left font-bold">Descripción</th>
              <th className="px-2 py-1.5 text-center font-bold">Cant.</th>
              <th className="px-2 py-1.5 text-right font-bold">Vlr Unit.</th>
              <th className="px-2 py-1.5 text-right font-bold">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                  Sin detalles de productos
                </td>
              </tr>
            ) : (
              items.map((item, index) => {
                const precio = Number(item.precio_unitario || 0);
                const cantidad = Number(item.cantidad || 1);
                return (
                  <tr
                    key={item.id ?? `${item.nombre_producto}-${index}`}
                    className="border-t border-slate-800/80 text-slate-200"
                  >
                    <td className="px-2 py-1.5">{item.nombre_producto || item.codigo || 'Producto'}</td>
                    <td className="px-2 py-1.5 text-center">{cantidad}</td>
                    <td className="px-2 py-1.5 text-right">{formatMoney(precio)}</td>
                    <td className="px-2 py-1.5 text-right font-semibold text-kaja-blue">
                      {formatMoney(precio * cantidad)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 space-y-1 border-t border-dashed border-slate-600/60 pt-3 text-[12px] text-slate-300">
        <div className="flex justify-between">
          <span>Subtotal base gravable</span>
          <strong>{formatMoney(subtotal)}</strong>
        </div>
        <div className="flex justify-between">
          <span>{Number(factura.iva_tasa ?? 19) === 0 && Number(factura.iva || 0) === 0 ? 'Sin IVA' : `IVA (${Number(factura.iva_tasa ?? 19)}%)`}</span>
          <strong>{formatMoney(iva)}</strong>
        </div>
        <div className="mt-2 flex items-baseline justify-between border-t-2 border-slate-600/80 pt-2 text-lg sm:text-2xl font-black text-kaja-yellow font-mono">
          <span className="text-sm sm:text-base font-sans font-bold">TOTAL A PAGAR</span>
          <span>{formatMoney(total)}</span>
        </div>
      </div>

      <div className="mt-3 space-y-1 border-t border-dashed border-slate-600/60 pt-2 text-[9.5px] leading-relaxed text-slate-500">
        {conResolucion ? (
          <>
            <p>{fiscal.resolucion}</p>
            <p>
              Autorización DIAN · Prefijo {fiscal.prefijo} · Régimen: {fiscal.regimen}
            </p>
            <p className="break-all">CUFE: {cufe}</p>
            {factura.dian_estado ? <p>Estado DIAN: {factura.dian_estado}</p> : null}
            {factura.qr_data ? <p className="break-all">QR: {factura.qr_data}</p> : null}
          </>
        ) : null}
        <p className="font-semibold text-kaja-yellow/80">
          Documento de venta generado por KAJA
        </p>
      </div>
    </div>
  );
}
