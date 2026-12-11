import { useState } from 'react';
import {
  getInvoicePrintFormat,
  setInvoicePrintFormat,
  type InvoicePrintFormat
} from '../../lib/invoice';

/* Selector de formato de impresión compartido por POS, mesas y reportes.
   La preferencia se guarda en localStorage: la caja elige una vez y la
   siguiente venta ya imprime en el mismo formato. */

const ETIQUETAS: Record<InvoicePrintFormat, string> = {
  '80mm': 'POS 80 mm',
  '58mm': 'POS 58 mm',
  a4: 'A4 / PDF'
};

export function PrintFormatSelect({ className = '' }: { className?: string }) {
  const [formato, setFormato] = useState<InvoicePrintFormat>(() => getInvoicePrintFormat());

  const cambiar = (valor: string) => {
    const siguiente = valor as InvoicePrintFormat;
    setFormato(siguiente);
    setInvoicePrintFormat(siguiente);
  };

  return (
    <label
      className={`inline-flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/60 px-2 py-1 text-[11px] text-slate-300 ${className}`}
      title="Formato de impresión de facturas y prefacturas"
    >
      <i className="fa-solid fa-receipt text-kaja-yellow" aria-hidden="true" />
      <span className="hidden font-bold uppercase tracking-[0.12em] text-kaja-yellow/80 sm:inline">
        Formato
      </span>
      <select
        value={formato}
        onChange={(event) => cambiar(event.target.value)}
        aria-label="Formato de impresión"
        className="bg-transparent text-[11px] font-bold text-slate-100 outline-none"
      >
        {(Object.keys(ETIQUETAS) as InvoicePrintFormat[]).map((key) => (
          <option key={key} value={key} className="bg-slate-900 text-slate-100">
            {ETIQUETAS[key]}
          </option>
        ))}
      </select>
    </label>
  );
}
