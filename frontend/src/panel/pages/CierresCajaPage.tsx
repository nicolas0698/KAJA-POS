import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { CierreCaja, CierreVenta } from '../../lib/types';
import { formatDateTime, formatMoney, toNumber } from '../../lib/format';
import { Badge, Button, Card, EmptyState, Skeleton, Spinner, useToast } from '../components/ui';
import { useAuth } from '../store/auth';

/* =========================================================================
   CIERRES DE CAJA — historial (panel izquierdo, sección `cierres-caja`).
   Cajero ve. SOLO ADMIN elimina cierre/arqueo (`DELETE /api/caja/:id`,
   `soloAdmin`, CAJERO 403; auditoría `CIERRE_ELIMINADO`). Cada cierre con
   `fecha` + `fecha_creacion` tiene snapshot `cierre_ventas`. No se borran `ventas`.
   ========================================================================= */

const TIPO_LABEL: Record<string, string> = { CIERRE: 'Cierre de caja', ARQUEO: 'Arqueo' };

/* "01/12 14:32 → 02/12 08:15" (o solo una de las dos si falta). */
function rangoPeriodo(c: CierreCaja): string | null {
  const corto = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('es-CO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };
  const desde = c.periodo_desde ? corto(c.periodo_desde) : null;
  const hasta = c.periodo_hasta ? corto(c.periodo_hasta) : null;
  if (desde && hasta) return `${desde} → ${hasta}`;
  return desde || hasta;
}

function money(v: number | string | null | undefined): string {
  return formatMoney(toNumber(v ?? 0));
}

function CierresCajaSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        </Card>
      ))}
    </div>
  );
}

function VentasDiscriminadas({ cierreId }: { cierreId: number }) {
  const q = useQuery({
    queryKey: ['caja', 'cierre-ventas', cierreId],
    queryFn: () => api.caja.ventasCierre(cierreId),
    staleTime: 30_000
  });
  const ventas = (q.data?.data || []) as unknown as CierreVenta[];

  if (q.isLoading) {
    return (
      <div className="flex items-center gap-2 px-4 py-4 text-sm text-slate-400">
        <Spinner className="h-4 w-4" /> Cargando ventas…
      </div>
    );
  }
  if (q.isError) {
    return <div className="px-4 py-4 text-sm text-red-300">No se pudieron cargar las ventas del cierre.</div>;
  }
  if (ventas.length === 0) {
    return <div className="px-4 py-4 text-sm text-slate-500">Sin ventas en el periodo de este cierre.</div>;
  }

  return (
    <div className="max-h-[420px] overflow-auto border-t border-slate-800/60">
      <table className="w-full min-w-[820px] border-collapse text-xs">
        <thead className="sticky top-0 bg-slate-900/95 backdrop-blur">
          <tr className="text-[10px] uppercase tracking-wide text-slate-400">
            <th className="px-3 py-2 text-left">Factura</th>
            <th className="px-3 py-2 text-left">Hora</th>
            <th className="px-3 py-2 text-left">Cajero</th>
            <th className="px-3 py-2 text-left">Caja</th>
            <th className="px-3 py-2 text-left">Método</th>
            <th className="px-3 py-2 text-left">Estado</th>
            <th className="px-3 py-2 text-right">Subtotal</th>
            <th className="px-3 py-2 text-right">IVA</th>
            <th className="px-3 py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {ventas.map((v) => {
            const anulada = v.estado === 'ANULADA';
            return (
              <tr key={v.id} className={`border-b border-slate-800/50 ${anulada ? 'opacity-60' : ''}`}>
                <td className="px-3 py-1.5 font-semibold text-white">{v.numero_factura}</td>
                <td className="px-3 py-1.5 text-slate-400">{v.fecha_creacion ? formatDateTime(v.fecha_creacion) : '—'}</td>
                <td className="px-3 py-1.5 text-slate-300">{v.usuario_nombre || '—'}</td>
                <td className="px-3 py-1.5 text-slate-400">{v.caja || '—'}</td>
                <td className="px-3 py-1.5">
                  {v.metodo_pago || '—'}
                  {v.pagos_detalle ? <span className="ml-1 text-[10px] text-slate-500" title={pagosTitle(v.pagos_detalle)}>·mixto</span> : null}
                </td>
                <td className="px-3 py-1.5">
                  <Badge tone={anulada ? 'red' : 'green'}>{anulada ? 'Anulada' : 'Emitida'}</Badge>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{money(v.subtotal)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{money(v.iva)}</td>
                <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-white">{money(v.total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function pagosTitle(raw: string): string {
  try {
    const pagos = JSON.parse(raw) as Array<{ metodo_pago: string; monto: number }>;
    return pagos.map((p) => `${p.metodo_pago}: ${money(p.monto)}`).join(' · ');
  } catch {
    return raw;
  }
}

function Resumen({ titulo, valor, tono = 'white' }: { titulo: string; valor: string; tono?: 'white' | 'green' | 'red' }) {
  const color = tono === 'green' ? 'text-emerald-300' : tono === 'red' ? 'text-red-300' : 'text-white';
  return (
    <div className="rounded-kaja border border-slate-800/70 bg-slate-950/50 px-3 py-2">
      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">{titulo}</span>
      <strong className={`text-sm tabular-nums ${color}`}>{valor}</strong>
    </div>
  );
}

export function CierresCajaPage() {
  const [expandido, setExpandido] = useState<number | null>(null);
  const { isGuest, isDeveloper, role } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [eliminando, setEliminando] = useState<number | null>(null);
  /* SOLO admin puede eliminar cierres/arqueos; cajero no (ni el suyo). */
  const esAdmin = !isGuest && (isDeveloper || String(role || '').toUpperCase() === 'ADMINISTRADOR');
  const q = useQuery({
    queryKey: ['caja', 'historial'],
    queryFn: () => api.caja.historial(200),
    staleTime: 15_000
  });
  const cierres = (q.data?.data || []) as unknown as CierreCaja[];
  /* El CIERRE real mas reciente (la lista viene DESC); resaltado para que se
     lea de un vistazo cual es el que cierra el periodo abierto. Un ARQUEO
     no cuenta: no cierra periodo. */
  const ultimoCierreId = cierres.find((c) => c.tipo === 'CIERRE')?.id ?? null;

  const eliminar = async (c: CierreCaja) => {
    const id = Number(c.id);
    if (!esAdmin) return;
    if (!window.confirm(`¿Eliminar el ${TIPO_LABEL[c.tipo] || c.tipo} del ${c.fecha}? Se borrará su registro y sus ventas discriminadas del cierre (NO se borran las ventas). Queda en auditoría.`)) return;
    setEliminando(id);
    try {
      await api.caja.eliminar(id);
      toast.ok('Cierre eliminado');
      queryClient.invalidateQueries({ queryKey: ['caja'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar el cierre');
    } finally {
      setEliminando(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-white">Cierres de caja</h1>
        <p className="text-sm text-slate-400">
          Cada cierre cubre <b className="text-slate-200">todo lo vendido desde el cierre anterior</b> hasta el momento de
          cerrar (no un día calendario) y guarda el snapshot de cada venta. No se borra nada.
        </p>
      </div>

      {q.isLoading ? (
        <div aria-busy="true">
          <CierresCajaSkeleton />
        </div>
      ) : q.isError ? (
        <Card className="text-sm text-red-300">No se pudieron cargar los cierres de caja.</Card>
      ) : cierres.length === 0 ? (
        <EmptyState
          icon="fa-lock"
          title="Sin cierres todavía"
          description="Al cerrar caja (Cerrar caja o Arqueo) aparecerá aquí cada cierre con su periodo y las ventas que cubrió."
        />
      ) : (
        <div className="space-y-3">
          {cierres.map((c) => {
            const id = Number(c.id);
            const abierto = expandido === id;
            const diferencia = c.diferencia === null || c.diferencia === undefined ? null : toNumber(c.diferencia);
            return (
              <Card key={c.id} className="overflow-hidden p-0">
                <button
                  type="button"
                  onClick={() => setExpandido(abierto ? null : id)}
                  aria-expanded={abierto}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition hover:bg-white/5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <i className="fa-solid fa-lock text-kaja-blue" aria-hidden="true" />
                      <strong className="text-white">{formatDateTime(c.fecha_creacion || `${c.fecha}T00:00:00`)}</strong>
                      <Badge tone="slate">{c.fecha}</Badge>
                      <Badge tone={c.tipo === 'ARQUEO' ? 'blue' : 'slate'}>{TIPO_LABEL[c.tipo] || c.tipo}</Badge>
                      <Badge tone="green">{c.estado}</Badge>
                      {ultimoCierreId !== null && Number(c.id) === Number(ultimoCierreId) ? (
                        <Badge tone="gold">Último cierre</Badge>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {Number(c.ventas) || 0} venta(s) emitida(s)
                      {Number(c.anuladas_count) ? ` · ${Number(c.anuladas_count)} anulada(s)` : ''}
                      {c.usuario_nombre ? ` · ${c.usuario_nombre}` : ''}
                      {c.notas ? ` · ${c.notas}` : ''}
                    </div>
                    {/* Periodo cubierto (desde el cierre anterior hasta cerrar):
                         es EL dato clave (no es "un dia calendario), por eso
                         va en su propia linea y mas visible. */}
                    {rangoPeriodo(c) ? (
                      <div
                        className="mt-1.5 text-[11px] font-semibold text-slate-300"
                        title="Ventas cubiertas por este cierre (desde el cierre anterior hasta el momento de cerrar)"
                      >
                        <i className="fa-solid fa-clock-rotate-left mr-1 text-kaja-blue" aria-hidden="true" />
                        Periodo: <span className="font-bold text-slate-200">{rangoPeriodo(c)}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <strong className="text-lg tabular-nums text-white">{money(c.total_general)}</strong>
                    <i className={`fa-solid fa-chevron-${abierto ? 'up' : 'down'} text-slate-500`} aria-hidden="true" />
                  </div>
                </button>

                {/* SOLO admin elimina; cajero no. */}
                {esAdmin ? (
                  <div className="flex justify-end px-4 pb-2">
                    <Button
                      variant="danger"
                      size="sm"
                      loading={eliminando === id}
                      disabled={eliminando !== null}
                      onClick={() => void eliminar(c)}
                      aria-label={`Eliminar cierre ${id}`}
                    >
                      <i className="fa-solid fa-trash" aria-hidden="true" /> Eliminar
                    </Button>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-4">
                  <Resumen titulo="Efectivo" valor={money(c.total_efectivo)} />
                  <Resumen titulo="Nequi/Daviplata" valor={money(c.total_nequi)} />
                  <Resumen titulo="Tarjeta" valor={money(c.total_tarjeta)} />
                  <Resumen titulo="Otros" valor={money(c.total_otros)} />
                </div>
                <div className="grid grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-4">
                  <Resumen titulo="Total" valor={money(c.total_general)} />
                  <Resumen titulo="Anuladas" valor={money(c.anuladas_total)} />
                  <Resumen titulo="Devoluciones" valor={money(c.devoluciones)} />
                  {c.tipo === 'ARQUEO' ? (
                    <Resumen
                      titulo="Diferencia"
                      valor={diferencia === null ? '—' : money(diferencia)}
                      tono={diferencia === null ? 'white' : diferencia < 0 ? 'red' : diferencia > 0 ? 'green' : 'white'}
                    />
                  ) : (
                    <Resumen titulo="Ventas" valor={String(Number(c.ventas) || 0)} />
                  )}
                </div>

                {abierto ? <VentasDiscriminadas cierreId={id} /> : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
