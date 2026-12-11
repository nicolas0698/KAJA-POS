import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { printArqueo } from '../../lib/invoice';
import { formatDateTime, formatMoney, toNumber, todayISO } from '../../lib/format';
import { Button, Modal, Spinner, useToast } from '../components/ui';

/* =========================================================================
   ARQUEO / CIERRE DE CAJA DEL DÍA  -  versión sencilla.
   Por defecto solo pide UN campo: efectivo contado. Muestra esperado vs
   contado vs diferencia. Lo avanzado (base inicial, ingresos/egresos,
   conteo por denominación, otro día) va colapsado en "Opciones avanzadas".
   SOLO admin (el backend lo exige). No borra nada.
   ========================================================================= */
export interface ArqueoDia {
  fecha: string;
  /* Rango REAL cubierto por el arqueo: periodo desde el último cierre (sin
     `fecha`) o el día calendario (con `fecha`). */
  desde?: string | null;
  hasta?: string | null;
  ventas: number;
  total_general: number;
  iva: number;
  total_efectivo: number;
  total_nequi: number;
  total_tarjeta: number;
  total_otros: number;
  pagos: Record<string, number>;
  devoluciones: number;
  anuladas_count: number;
  anuladas_total: number;
  base_inicial: number;
  ingresos_efectivo: number;
  egresos_efectivo: number;
  esperado_efectivo: number;
}

const DENOMINACIONES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

const PAGOS_LABEL: Array<[string, string]> = [
  ['EFECTIVO', 'Efectivo'],
  ['NEQUI', 'Nequi'],
  ['DAVIPLATA', 'Daviplata'],
  ['TARJETA', 'Tarjeta'],
  ['MIXTO', 'Mixto'],
  ['OTROS', 'Otros']
];

export function ArqueoModal({
  open,
  onClose,
  fechaInicial,
  empresaNombre,
  usuarioNombre,
  bloquearSiOffline,
  puedeGuardar = true,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  fechaInicial?: string;
  empresaNombre?: string;
  usuarioNombre?: string;
  bloquearSiOffline?: boolean;
  /** Guardar el arqueo es SOLO ADMINISTRADOR (POST /caja/arqueo). El cajero
      puede ver la vista previa del periodo, pero no registrarlo. */
  puedeGuardar?: boolean;
  onSaved?: () => void;
}) {
  const toast = useToast();
  const [dia, setDia] = useState(fechaInicial || todayISO());
  /* Modo por defecto: PERIODO ABIERTO (desde el último cierre hasta ahora),
     igual que el cierre de caja. "Día" (calendario) es la opción alternativa. */
  const [modoDia, setModoDia] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [preview, setPreview] = useState<ArqueoDia | null>(null);
  const [baseInicial, setBaseInicial] = useState('0');
  const [ingresos, setIngresos] = useState('0');
  const [egresos, setEgresos] = useState('0');
  const [notas, setNotas] = useState('');
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  const [contadoManual, setContadoManual] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargarPreview = useCallback(async () => {
    setCargando(true);
    try {
      const r = await api.caja.arqueo({
        /* SIN fecha -> periodo abierto (mismo rango que el cierre);
           CON fecha -> ese día calendario. */
        fecha: modoDia ? dia : undefined,
        base_inicial: toNumber(baseInicial),
        ingresos_efectivo: toNumber(ingresos),
        egresos_efectivo: toNumber(egresos)
      });
      setPreview(r.data as unknown as ArqueoDia);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo calcular el arqueo');
      setPreview(null);
    } finally {
      setCargando(false);
    }
  }, [modoDia, dia, baseInicial, ingresos, egresos, toast]);

  useEffect(() => {
    if (!open) return;
    void cargarPreview();
  }, [open, cargarPreview]);

  // Recalcular esperado si cambian base/ingresos/egresos sin re-consultar BD.
  const base = toNumber(baseInicial);
  const ing = toNumber(ingresos);
  const egr = toNumber(egresos);
  const totalEfectivo = preview?.total_efectivo ?? 0;
  const devoluciones = preview?.devoluciones ?? 0;
  const esperado = base + totalEfectivo + ing - egr - devoluciones;

  // Conteo por denominación (opcional, en "Opciones avanzadas").
  const contadoDenom = useMemo(() => {
    let suma = 0;
    const lista: Array<{ valor: number; cantidad: number }> = [];
    for (const valor of DENOMINACIONES) {
      const cantidad = Math.trunc(toNumber(cantidades[valor] || '0'));
      if (cantidad > 0) {
        suma += valor * cantidad;
        lista.push({ valor, cantidad });
      }
    }
    return { suma, lista };
  }, [cantidades]);

  // Por defecto solo hace falta el total de efectivo contado.
  const efectivoContado = contadoDenom.suma > 0
    ? contadoDenom.suma
    : (contadoManual.trim() !== '' ? toNumber(contadoManual) : null);
  const diferencia = efectivoContado === null ? null : efectivoContado - esperado;

  const r2 = (n: number) => Math.round(n * 100) / 100;

  const guardar = async (imprimir: boolean) => {
    if (!puedeGuardar) {
      toast.warn('Solo un administrador puede guardar el arqueo.');
      return;
    }
    if (bloquearSiOffline) {
      toast.warn('Hay ventas sin sincronizar. Espera antes del arqueo.');
      return;
    }
    setGuardando(true);
    try {
      const payload = {
        /* Sin fecha el arqueo cubre el PERIODO abierto (como el cierre). */
        ...(modoDia ? { fecha: dia } : {}),
        base_inicial: base,
        efectivo_contado: efectivoContado,
        ingresos_efectivo: ing,
        egresos_efectivo: egr,
        denominaciones: contadoDenom.lista,
        notas: notas || null
      };
      const respuesta = await api.caja.guardarArqueo(payload);
      const data = respuesta.data as Record<string, unknown>;
      toast.ok(respuesta.mensaje || 'Arqueo registrado');
      onSaved?.();

      if (imprimir) {
        printArqueo(
          {
            fecha: String(data.fecha || dia),
            empresa_nombre: empresaNombre,
            usuario_nombre: usuarioNombre,
            ventas: Number(data.ventas || 0),
            total_general: Number(data.total_general || 0),
            total_efectivo: Number(data.total_efectivo || 0),
            total_nequi: Number(data.total_nequi || 0),
            total_tarjeta: Number(data.total_tarjeta || 0),
            total_otros: Number(data.total_otros || 0),
            devoluciones: Number(data.devoluciones || 0),
            anuladas_count: Number(data.anuladas_count || 0),
            anuladas_total: Number(data.anuladas_total || 0),
            base_inicial: Number(data.base_inicial || base),
            ingresos_efectivo: Number(data.ingresos_efectivo || ing),
            egresos_efectivo: Number(data.egresos_efectivo || egr),
            esperado_efectivo: Number(data.esperado_efectivo ?? esperado),
            efectivo_contado: data.efectivo_contado === null || data.efectivo_contado === undefined ? efectivoContado : Number(data.efectivo_contado),
            diferencia: data.diferencia === null || data.diferencia === undefined ? diferencia : Number(data.diferencia),
            notas
          },
          empresaNombre || 'KAJA'
        );
      }
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el arqueo');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal open={open} title="Arqueo de caja" onClose={onClose} size="lg"
      footer={
        puedeGuardar ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={guardando}>Cancelar</Button>
            <Button variant="secondary" onClick={() => void guardar(false)} loading={guardando} disabled={guardando || cargando}>Guardar</Button>
            <Button onClick={() => void guardar(true)} loading={guardando} disabled={guardando || cargando}>
              <i className="fa-solid fa-print" aria-hidden="true" /> Guardar + Imprimir
            </Button>
          </>
        ) : (
          <>
            {/* CAJERO: vista previa del periodo, sin botón de guardado
                (el POST /caja/arqueo es solo administrador -> 403). */}
            <span className="mr-auto text-[11px] text-slate-500">
              <i className="fa-solid fa-eye mr-1" aria-hidden="true" />
              Vista previa del periodo - solo administradores guardan el arqueo
            </span>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {!puedeGuardar ? (
          <p className="rounded-kaja border border-kaja-blue/30 bg-kaja-blue/10 px-3 py-2 text-[11px] text-kaja-blue">
            <i className="fa-solid fa-circle-info mr-1.5" aria-hidden="true" />
            Estás viendo el arqueo del <b>periodo abierto</b> (desde el último cierre hasta ahora). Para registrarlo
            debe hacerlo un administrador desde el botón <b>Arqueo</b>.
          </p>
        ) : null}
        {/* Rango: PERIODO ABIERTO (por defecto) o DÍA CALENDARIO */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex overflow-hidden rounded-kaja border border-slate-600/70">
            <button
              type="button"
              onClick={() => setModoDia(false)}
              aria-pressed={!modoDia}
              className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wide ${
                modoDia ? 'bg-slate-950/60 text-slate-400 hover:text-white' : 'bg-kaja-blue text-white'
              }`}
            >
              Desde el último cierre
            </button>
            <button
              type="button"
              onClick={() => setModoDia(true)}
              aria-pressed={modoDia}
              className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wide ${
                modoDia ? 'bg-kaja-blue text-white' : 'bg-slate-950/60 text-slate-400 hover:text-white'
              }`}
            >
              Día
            </button>
          </div>
          {modoDia ? (
            <label className="text-xs font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
              Día
              <input
                type="date"
                value={dia}
                onChange={(e) => setDia(e.target.value)}
                className="mt-1 block h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
              />
            </label>
          ) : null}
          {cargando ? <span className="flex items-center gap-2 text-xs text-slate-400"><Spinner className="h-4 w-4" /> Calculando...</span> : null}
        </div>

        {/* Rango REAL cubierto (periodo desde el último cierre o el día). */}
        {preview?.desde || preview?.hasta ? (
          <p className="text-[11px] text-slate-500">
            Cubre desde {preview.desde ? formatDateTime(preview.desde) : 'el primer registro'}
            {preview.hasta ? ` hasta ${formatDateTime(preview.hasta)}` : ''}
          </p>
        ) : null}

        {/* Resumen rápido del rango */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Resumen titulo="Facturas" valor={String(preview?.ventas ?? 0)} />
          <Resumen titulo="Total vendido" valor={formatMoney(preview?.total_general ?? 0)} accent />
          <Resumen titulo="Anuladas" valor={String(preview?.anuladas_count ?? 0)} sub={formatMoney(preview?.anuladas_total ?? 0)} />
          <Resumen titulo="Devoluciones" valor={formatMoney(devoluciones)} />
        </div>

        {/* PASO ÚNICO: efectivo contado */}
        <div className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3 space-y-3">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
            Efectivo contado en caja
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={contadoManual}
              disabled={contadoDenom.suma > 0}
              placeholder={contadoDenom.suma > 0 ? 'Usando conteo por denominación' : '0'}
              onChange={(e) => setContadoManual(e.target.value)}
              className="mt-1 block h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-lg tabular-nums text-white focus:border-kaja-blue focus:outline-none disabled:opacity-50"
            />
          </label>

          {/* Diferencia clara */}
          <div className="grid grid-cols-3 gap-2">
            <Resumen titulo="Esperado en caja" valor={formatMoney(r2(esperado))} accent />
            <Resumen titulo="Contado" valor={efectivoContado === null ? ' - ' : formatMoney(r2(efectivoContado))} />
            <Resumen
              titulo="Diferencia"
              valor={diferencia === null ? ' - ' : formatMoney(r2(diferencia))}
              tono={diferencia === null ? 'slate' : diferencia < 0 ? 'red' : diferencia > 0 ? 'green' : 'slate'}
            />
          </div>
        </div>

        {/* Notas (opcional) */}
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
          Notas (opcional)
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={2}
            placeholder="Ej.: faltó cambio, propina retirada..."
            className="mt-1 block w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none"
          />
        </label>

        {/* ===================== OPCIONES AVANZADAS (colapsadas) ===================== */}
        <details className="rounded-kaja border border-slate-700/60 bg-slate-950/30 p-3">
          <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">
            Opciones avanzadas
          </summary>

          <div className="mt-3 space-y-3">
            {/* Base + ingresos/egresos */}
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo label="Base inicial (fondo de caja)" value={baseInicial} onChange={setBaseInicial} />
              <Campo label="+ Ingresos de efectivo" value={ingresos} onChange={setIngresos} />
              <Campo label="- Egresos de efectivo" value={egresos} onChange={setEgresos} />
            </div>

            {/* Ventas por método */}
            <div className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">
                Ventas por método ({modoDia ? 'día' : 'periodo'})
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PAGOS_LABEL.map(([k, label]) => (
                  <div key={k} className="flex items-center justify-between rounded border border-slate-800/70 bg-slate-900/40 px-2 py-1.5 text-xs">
                    <span className="text-slate-400">{label}</span>
                    <b className="tabular-nums text-slate-100">{formatMoney(preview?.pagos?.[k] ?? (k === 'EFECTIVO' ? preview?.total_efectivo : k === 'NEQUI' ? preview?.total_nequi : k === 'TARJETA' ? preview?.total_tarjeta : 0) ?? 0)}</b>
                  </div>
                ))}
              </div>
            </div>

            {/* Conteo por denominaciones (opcional) */}
            <div className="rounded-kaja border border-slate-700/60 bg-slate-950/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Conteo de efectivo por denominación</span>
                <span className="text-xs tabular-nums text-kaja-yellow">Total: {formatMoney(contadoDenom.suma)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {DENOMINACIONES.map((valor) => (
                  <label key={valor} className="flex items-center justify-between gap-2 rounded border border-slate-800/70 bg-slate-900/40 px-2 py-1.5 text-xs">
                    <span className="tabular-nums text-slate-400">{formatMoney(valor)}</span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={cantidades[valor] || ''}
                      placeholder="0"
                      onChange={(e) => setCantidades((prev) => ({ ...prev, [valor]: e.target.value }))}
                      className="w-16 rounded border border-slate-600/70 bg-slate-950/60 px-2 py-1 text-right tabular-nums text-white focus:border-kaja-blue focus:outline-none"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-slate-500">Si llenas denominaciones, se usa esta suma como efectivo contado.</p>
            </div>
          </div>
        </details>
      </div>
    </Modal>
  );
}

function Resumen({ titulo, valor, sub, accent, tono = 'slate' }: { titulo: string; valor: string; sub?: string; accent?: boolean; tono?: 'slate' | 'green' | 'red' }) {
  const color = tono === 'green' ? 'text-emerald-300' : tono === 'red' ? 'text-red-300' : accent ? 'text-kaja-yellow' : 'text-white';
  return (
    <div className="rounded-kaja border border-slate-700/70 bg-slate-950/50 px-3 py-2">
      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">{titulo}</span>
      <strong className={`text-lg tabular-nums ${color}`}>{valor}</strong>
      {sub ? <span className="block text-[10px] text-slate-500">{sub}</span> : null}
    </div>
  );
}

function Campo({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">
      {label}
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block h-9 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
      />
    </label>
  );
}
