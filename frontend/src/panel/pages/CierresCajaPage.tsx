import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { CierreCaja, CierreVenta } from '../../lib/types';
import { formatDateTime, formatMoney, toNumber } from '../../lib/format';
import { Badge, Button, Card, EmptyState, Skeleton, Spinner, useToast } from '../components/ui';
import { useAuth } from '../store/auth';

/* =========================================================================
   CIERRES DE CAJA - historial.
   Cada cierre es un bloque independiente con su periodo, totales y ventas.
   Solo ADMIN/DEV puede eliminar. Se puede imprimir el resumen del cierre.
   ========================================================================= */

const TIPO_LABEL: Record<string, string> = { CIERRE: 'Cierre de caja', ARQUEO: 'Arqueo' };

function corto(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('es-CO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function rangoPeriodo(c: CierreCaja): string | null {
  const desde = c.periodo_desde ? corto(c.periodo_desde) : null;
  const hasta = c.periodo_hasta ? corto(c.periodo_hasta) : null;
  if (desde && hasta) return `${desde} -> ${hasta}`;
  return desde || hasta;
}

function duracionPeriodo(c: CierreCaja): string | null {
  if (!c.periodo_desde || !c.periodo_hasta) return null;
  const desde = new Date(c.periodo_desde).getTime();
  const hasta = new Date(c.periodo_hasta).getTime();
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta < desde) return null;
  const minutos = Math.round((hasta - desde) / 60000);
  const horas = Math.floor(minutos / 60);
  if (horas >= 24) {
    const dias = Math.floor(horas / 24);
    return `${dias}d ${horas % 24}h`;
  }
  return horas > 0 ? `${horas}h ${minutos % 60}m` : `${minutos}m`;
}

function money(v: number | string | null | undefined): string {
  return formatMoney(toNumber(v ?? 0));
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function imprimirCierre(c: CierreCaja, ventas: CierreVenta[]) {
  const emitidas = ventas.filter((v) => v.estado !== 'ANULADA');
  const anuladas = ventas.filter((v) => v.estado === 'ANULADA');
  const totalEmitidas = emitidas.reduce((s, v) => s + toNumber(v.total), 0);
  const totalAnuladas = anuladas.reduce((s, v) => s + toNumber(v.total), 0);
  const rango = rangoPeriodo(c) || '-';
  const duracion = duracionPeriodo(c) || '-';
  const titulo = TIPO_LABEL[c.tipo] || c.tipo;

  const filas = ventas.map((v) => `
    <tr>
      <td>${escapeHtml(v.numero_factura || '-')}</td>
      <td>${escapeHtml(v.fecha_creacion ? formatDateTime(v.fecha_creacion) : '-')}</td>
      <td>${escapeHtml(v.usuario_nombre || '-')}</td>
      <td>${escapeHtml(v.metodo_pago || '-')}</td>
      <td>${escapeHtml(v.estado || '-')}</td>
      <td style="text-align:right">${escapeHtml(money(v.total))}</td>
    </tr>`).join('');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(titulo)} #${escapeHtml(c.id)}</title>
  <style>
    body{font-family:Arial,sans-serif;margin:24px;color:#111;font-size:12px;}
    h1{margin:0 0 4px;font-size:20px;}
    .muted{color:#555;margin:0 0 16px;}
    .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:16px 0;}
    .box{border:1px solid #ddd;border-radius:8px;padding:10px;}
    .label{display:block;font-size:10px;color:#666;text-transform:uppercase;margin-bottom:4px;}
    .value{font-size:14px;font-weight:700;}
    table{width:100%;border-collapse:collapse;margin-top:12px;}
    th,td{border-bottom:1px solid #e5e5e5;padding:6px 4px;text-align:left;}
    th{font-size:10px;text-transform:uppercase;color:#444;}
    .footer{margin-top:18px;font-size:10px;color:#666;}
    @media print{body{margin:10mm;}}
  </style>
</head>
<body>
  <h1>${escapeHtml(titulo)} #${escapeHtml(c.id)}</h1>
  <p class="muted">Generado: ${escapeHtml(formatDateTime(new Date().toISOString()))}</p>
  <div class="grid">
    <div class="box"><span class="label">Fecha</span><span class="value">${escapeHtml(formatDateTime(c.fecha_creacion || `${c.fecha}T00:00:00`))}</span></div>
    <div class="box"><span class="label">Usuario</span><span class="value">${escapeHtml(c.usuario_nombre || '-')}</span></div>
    <div class="box"><span class="label">Periodo</span><span class="value">${escapeHtml(rango)}</span></div>
    <div class="box"><span class="label">Duración</span><span class="value">${escapeHtml(duracion)}</span></div>
  </div>
  <div class="grid">
    <div class="box"><span class="label">Total ventas</span><span class="value">${escapeHtml(money(c.total_general))}</span></div>
    <div class="box"><span class="label">Efectivo</span><span class="value">${escapeHtml(money(c.total_efectivo))}</span></div>
    <div class="box"><span class="label">Nequi/Daviplata</span><span class="value">${escapeHtml(money(c.total_nequi))}</span></div>
    <div class="box"><span class="label">Tarjeta / Otros</span><span class="value">${escapeHtml(money(c.total_tarjeta))} / ${escapeHtml(money(c.total_otros))}</span></div>
  </div>
  <div class="grid">
    <div class="box"><span class="label">Facturas emitidas</span><span class="value">${emitidas.length} (${escapeHtml(money(totalEmitidas))})</span></div>
    <div class="box"><span class="label">Anuladas</span><span class="value">${anuladas.length} (${escapeHtml(money(totalAnuladas))})</span></div>
    <div class="box"><span class="label">Devoluciones</span><span class="value">${escapeHtml(money(c.devoluciones))}</span></div>
    <div class="box"><span class="label">Notas</span><span class="value">${escapeHtml(c.notas || '-')}</span></div>
  </div>
  <h2 style="font-size:14px;margin:18px 0 6px;">Ventas del cierre</h2>
  <table>
    <thead><tr><th>Factura</th><th>Hora</th><th>Cajero</th><th>Método</th><th>Estado</th><th style="text-align:right">Total</th></tr></thead>
    <tbody>${filas || '<tr><td colspan="6" style="color:#666">Sin ventas en este cierre.</td></tr>'}</tbody>
  </table>
  <div class="footer">KAJA POS - Resumen de cierre de caja</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=980,height=800');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

function CierresCajaSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-8 w-28" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        </Card>
      ))}
    </div>
  );
}

type FilaGrupo = { nombre: string; count: number; total: number };

function agruparVentas(ventas: CierreVenta[], campo: 'usuario_nombre' | 'caja'): FilaGrupo[] {
  const mapa = new Map<string, FilaGrupo>();
  for (const v of ventas) {
    if (v.estado !== 'EMITIDA') continue;
    const nombre = String(v[campo] || (campo === 'caja' ? 'Sin caja' : 'Sin cajero'));
    const actual = mapa.get(nombre) || { nombre, count: 0, total: 0 };
    actual.count += 1;
    actual.total += toNumber(v.total);
    mapa.set(nombre, actual);
  }
  return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
}

function GrupoResumen({ titulo, filas }: { titulo: string; filas: FilaGrupo[] }) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
      <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{titulo}</span>
      {filas.length ? (
        <div className="space-y-1.5 text-xs">
          {filas.map((f) => (
            <div key={f.nombre} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-slate-300">{f.nombre} <span className="text-slate-600">- {f.count}</span></span>
              <b className="shrink-0 tabular-nums text-white">{money(f.total)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500">Sin datos.</p>
      )}
    </div>
  );
}

function ItemsVenta({ cierreId, ventaCierreId, colSpan }: { cierreId: number; ventaCierreId: number; colSpan: number }) {
  const q = useQuery({
    queryKey: ['caja', 'venta-items', cierreId, ventaCierreId],
    queryFn: () => api.caja.ventaItems(cierreId, ventaCierreId),
    staleTime: 60_000
  });
  const items = q.data?.data?.items || [];

  return (
    <tr className="bg-slate-950/70">
      <td colSpan={colSpan} className="px-4 py-3">
        {q.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400"><Spinner className="h-3.5 w-3.5" /> Cargando productos...</div>
        ) : q.isError ? (
          <p className="text-xs text-red-300">No se pudo cargar el detalle de productos.</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-500">Esta venta no tiene detalle de productos.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-800">
            <table className="w-full min-w-[420px] text-[11px]">
              <thead className="bg-slate-900/95 text-slate-300">
                <tr>
                  <th className="px-2 py-1.5 text-left">Producto</th>
                  <th className="px-2 py-1.5 text-left">Código</th>
                  <th className="px-2 py-1.5 text-right">Cantidad</th>
                  <th className="px-2 py-1.5 text-right">Precio unit.</th>
                  <th className="px-2 py-1.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={`${it.codigo || it.nombre_producto}-${idx}`} className="border-t border-slate-800">
                    <td className="px-2 py-1.5 text-white">{it.nombre_producto}</td>
                    <td className="px-2 py-1.5 text-slate-400">{it.codigo || ' - '}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{it.cantidad}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{money(it.precio_unitario)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-white">{money(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </td>
    </tr>
  );
}

function VentasDiscriminadas({ cierre, onVentasCargadas }: { cierre: CierreCaja; onVentasCargadas: (id: number, ventas: CierreVenta[]) => void }) {
  const cierreId = Number(cierre.id);
  const [abierta, setAbierta] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ['caja', 'cierre-ventas', cierreId],
    queryFn: () => api.caja.ventasCierre(cierreId),
    staleTime: 30_000
  });
  const ventas = (q.data?.data || []) as unknown as CierreVenta[];

  useEffect(() => {
    if (q.data?.data) onVentasCargadas(cierreId, ventas);
  }, [q.data, cierreId]);

  const resumen = useMemo(() => {
    let emitidasCount = 0;
    let emitidasTotal = 0;
    let anuladasCount = 0;
    let anuladasTotal = 0;
    for (const v of ventas) {
      if (v.estado === 'ANULADA') {
        anuladasCount += 1;
        anuladasTotal += toNumber(v.total);
      } else {
        emitidasCount += 1;
        emitidasTotal += toNumber(v.total);
      }
    }
    return { emitidasCount, emitidasTotal, anuladasCount, anuladasTotal, ticketPromedio: emitidasCount ? emitidasTotal / emitidasCount : 0 };
  }, [ventas]);

  const porCajero = useMemo(() => agruparVentas(ventas, 'usuario_nombre'), [ventas]);
  const porCaja = useMemo(() => agruparVentas(ventas, 'caja'), [ventas]);
  const duracion = duracionPeriodo(cierre);

  if (q.isLoading) return <div className="flex items-center gap-2 px-4 py-4 text-sm text-slate-400"><Spinner className="h-4 w-4" /> Cargando ventas...</div>;
  if (q.isError) return <div className="px-4 py-4 text-sm text-red-300">No se pudieron cargar las ventas del cierre.</div>;
  if (ventas.length === 0) return <div className="px-4 py-4 text-sm text-slate-500">Sin ventas en el periodo de este cierre.</div>;

  return (
    <div className="border-t border-slate-700/70 bg-slate-950/20">
      <div className="grid grid-cols-2 gap-2 px-4 py-3 sm:grid-cols-4">
        <Resumen titulo="Ticket promedio" valor={money(resumen.ticketPromedio)} />
        <Resumen titulo="Facturas emitidas" valor={`${resumen.emitidasCount} - ${money(resumen.emitidasTotal)}`} tono="green" />
        <Resumen titulo="Anuladas" valor={`${resumen.anuladasCount} - ${money(resumen.anuladasTotal)}`} tono={resumen.anuladasCount ? 'red' : 'white'} />
        <Resumen titulo="Duración del periodo" valor={duracion || ' - '} />
      </div>
      <div className="grid gap-2 px-4 pb-3 lg:grid-cols-2">
        <GrupoResumen titulo="Ventas por cajero" filas={porCajero} />
        <GrupoResumen titulo="Ventas por caja" filas={porCaja} />
      </div>
      <div className="max-h-[460px] overflow-auto px-4 pb-4">
        <table className="w-full min-w-[860px] border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur">
            <tr className="text-[10px] uppercase tracking-[0.12em] text-kaja-yellow/90">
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
              const expandida = abierta === Number(v.id);
              return (
                <Fragment key={v.id}>
                  <tr onClick={() => setAbierta(expandida ? null : Number(v.id))} className={`cursor-pointer border-b border-slate-800/60 transition hover:bg-white/5 ${anulada ? 'opacity-60' : ''}`} title="Ver productos de esta venta">
                    <td className="px-3 py-2 font-semibold text-white">
                      <i className={`fa-solid fa-chevron-${expandida ? 'down' : 'right'} mr-1.5 text-[9px] text-slate-500`} aria-hidden="true" />
                      {v.numero_factura}
                      {v.venta_id == null ? <span className="ml-1 text-[10px] text-slate-500">(legacy)</span> : null}
                    </td>
                    <td className="px-3 py-2 text-slate-400">{v.fecha_creacion ? formatDateTime(v.fecha_creacion) : ' - '}</td>
                    <td className="px-3 py-2 text-slate-300">{v.usuario_nombre || ' - '}</td>
                    <td className="px-3 py-2 text-slate-400">{v.caja || ' - '}</td>
                    <td className="px-3 py-2">{v.metodo_pago || ' - '}{v.pagos_detalle ? <span className="ml-1 text-[10px] text-slate-500" title={pagosTitle(v.pagos_detalle)}>- mixto</span> : null}</td>
                    <td className="px-3 py-2"><Badge tone={anulada ? 'red' : 'green'}>{anulada ? 'Anulada' : 'Emitida'}</Badge></td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(v.subtotal)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(v.iva)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-white">{money(v.total)}</td>
                  </tr>
                  {expandida ? <ItemsVenta cierreId={cierreId} ventaCierreId={Number(v.id)} colSpan={9} /> : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function pagosTitle(raw: string): string {
  try {
    const pagos = JSON.parse(raw) as Array<{ metodo_pago: string; monto: number }>;
    return pagos.map((p) => `${p.metodo_pago}: ${money(p.monto)}`).join(' - ');
  } catch {
    return raw;
  }
}

function Resumen({ titulo, valor, tono = 'white' }: { titulo: string; valor: string; tono?: 'white' | 'green' | 'red' }) {
  const color = tono === 'green' ? 'text-emerald-300' : tono === 'red' ? 'text-red-300' : 'text-white';
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5">
      <span className="block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">{titulo}</span>
      <strong className={`mt-0.5 block text-sm tabular-nums ${color}`}>{valor}</strong>
    </div>
  );
}

export function CierresCajaPage() {
  const [expandido, setExpandido] = useState<number | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<'TODOS' | 'CIERRE' | 'ARQUEO'>('TODOS');
  const { isGuest, isDeveloper, role } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [eliminando, setEliminando] = useState<number | null>(null);
  const [ventasCache, setVentasCache] = useState<Record<number, CierreVenta[]>>({});
  const esAdmin = !isGuest && (isDeveloper || String(role || '').toUpperCase() === 'ADMINISTRADOR');

  const q = useQuery({
    queryKey: ['caja', 'historial'],
    queryFn: () => api.caja.historial(200),
    staleTime: 15_000
  });
  const cierres = (q.data?.data || []) as unknown as CierreCaja[];
  const cierresFiltrados = useMemo(() => cierres.filter((c) => (filtroTipo === 'TODOS' ? true : c.tipo === filtroTipo)), [cierres, filtroTipo]);
  const ultimoCierreId = cierres.find((c) => c.tipo === 'CIERRE')?.id ?? null;

  const totales = useMemo(() => {
    let total = 0;
    let ventas = 0;
    let anuladas = 0;
    for (const c of cierresFiltrados) {
      total += toNumber(c.total_general);
      ventas += Number(c.ventas) || 0;
      anuladas += Number(c.anuladas_count) || 0;
    }
    return { total, ventas, anuladas, count: cierresFiltrados.length };
  }, [cierresFiltrados]);

  const onVentasCargadas = (id: number, ventas: CierreVenta[]) => {
    setVentasCache((prev) => (prev[id] ? prev : { ...prev, [id]: ventas }));
  };

  const imprimir = async (c: CierreCaja) => {
    const id = Number(c.id);
    let ventas = ventasCache[id];
    if (!ventas) {
      try {
        const r = await api.caja.ventasCierre(id);
        ventas = (r.data || []) as unknown as CierreVenta[];
        setVentasCache((prev) => ({ ...prev, [id]: ventas! }));
      } catch {
        ventas = [];
      }
    }
    imprimirCierre(c, ventas || []);
  };

  const eliminar = async (c: CierreCaja) => {
    const id = Number(c.id);
    if (!esAdmin) return;
    if (!window.confirm(`¿Eliminar el ${TIPO_LABEL[c.tipo] || c.tipo} #${id} del ${c.fecha}? Se borrará su registro y sus ventas discriminadas del cierre (NO se borran las ventas).`)) return;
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Cierres de caja</h1>
          <p className="text-sm text-slate-400">Historial de cierres y arqueos. Cada registro muestra su periodo, totales y detalle de ventas.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value as 'TODOS' | 'CIERRE' | 'ARQUEO')} className="h-10 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white">
            <option value="TODOS">Todos</option>
            <option value="CIERRE">Solo cierres</option>
            <option value="ARQUEO">Solo arqueos</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Resumen titulo="Registros" valor={String(totales.count)} />
        <Resumen titulo="Total cerrado" valor={money(totales.total)} tono="green" />
        <Resumen titulo="Ventas emitidas" valor={String(totales.ventas)} />
        <Resumen titulo="Anuladas" valor={String(totales.anuladas)} tono={totales.anuladas ? 'red' : 'white'} />
      </div>

      {q.isLoading ? (
        <div aria-busy="true"><CierresCajaSkeleton /></div>
      ) : q.isError ? (
        <Card className="text-sm text-red-300">No se pudieron cargar los cierres de caja.</Card>
      ) : cierresFiltrados.length === 0 ? (
        <EmptyState icon="fa-lock" title="Sin cierres todavía" description="Cuando cierres caja o hagas un arqueo, aparecerá aquí el registro con su periodo y ventas." />
      ) : (
        <div className="space-y-4">
          {cierresFiltrados.map((c) => {
            const id = Number(c.id);
            const abierto = expandido === id;
            const diferencia = c.diferencia === null || c.diferencia === undefined ? null : toNumber(c.diferencia);
            const esUltimo = ultimoCierreId !== null && Number(c.id) === Number(ultimoCierreId);
            const borde = c.tipo === 'ARQUEO' ? 'border-l-sky-400' : esUltimo ? 'border-l-amber-400' : 'border-l-emerald-500';

            return (
              <Card key={c.id} className={`overflow-hidden border-l-4 p-0 ${borde}`}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/70 bg-slate-900/30 p-4">
                  <button type="button" onClick={() => setExpandido(abierto ? null : id)} aria-expanded={abierto} className="min-w-0 flex-1 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-800 text-kaja-yellow">
                        <i className={`fa-solid ${c.tipo === 'ARQUEO' ? 'fa-scale-balanced' : 'fa-lock'}`} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-base text-white">{TIPO_LABEL[c.tipo] || c.tipo} #{c.id}</strong>
                          <Badge tone={c.tipo === 'ARQUEO' ? 'blue' : 'slate'}>{c.tipo}</Badge>
                          <Badge tone="green">{c.estado || 'CERRADO'}</Badge>
                          {esUltimo ? <Badge tone="gold">Último cierre</Badge> : null}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400">
                          {formatDateTime(c.fecha_creacion || `${c.fecha}T00:00:00`)}
                          {c.usuario_nombre ? ` - ${c.usuario_nombre}` : ''}
                          {c.notas ? ` - ${c.notas}` : ''}
                        </div>
                      </div>
                    </div>
                    {rangoPeriodo(c) ? (
                      <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/50 px-3 py-1.5 text-[11px] text-slate-300">
                        <i className="fa-solid fa-clock-rotate-left text-kaja-blue" aria-hidden="true" />
                        <span>Periodo: <b className="text-slate-100">{rangoPeriodo(c)}</b></span>
                        {duracionPeriodo(c) ? <span className="text-slate-500">({duracionPeriodo(c)})</span> : null}
                      </div>
                    ) : null}
                  </button>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <span className="block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Total</span>
                      <strong className="text-xl tabular-nums text-white">{money(c.total_general)}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setExpandido(abierto ? null : id)}>
                        <i className={`fa-solid fa-chevron-${abierto ? 'up' : 'down'}`} aria-hidden="true" /> {abierto ? 'Ocultar' : 'Ver detalle'}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void imprimir(c)}>
                        <i className="fa-solid fa-print" aria-hidden="true" /> Imprimir
                      </Button>
                      {esAdmin ? (
                        <Button variant="danger" size="sm" loading={eliminando === id} disabled={eliminando !== null} onClick={() => void eliminar(c)} aria-label={`Eliminar cierre ${id}`}>
                          <i className="fa-solid fa-trash" aria-hidden="true" /> Eliminar
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 xl:grid-cols-8">
                  <Resumen titulo="Efectivo" valor={money(c.total_efectivo)} />
                  <Resumen titulo="Nequi/Daviplata" valor={money(c.total_nequi)} />
                  <Resumen titulo="Tarjeta" valor={money(c.total_tarjeta)} />
                  <Resumen titulo="Otros" valor={money(c.total_otros)} />
                  <Resumen titulo="Ventas emitidas" valor={String(Number(c.ventas) || 0)} />
                  <Resumen titulo="Anuladas" valor={`${Number(c.anuladas_count) || 0} - ${money(c.anuladas_total)}`} tono={Number(c.anuladas_count) ? 'red' : 'white'} />
                  <Resumen titulo="Devoluciones" valor={money(c.devoluciones)} />
                  {c.tipo === 'ARQUEO' ? (
                    <Resumen titulo="Diferencia" valor={diferencia === null ? ' - ' : money(diferencia)} tono={diferencia === null ? 'white' : diferencia < 0 ? 'red' : diferencia > 0 ? 'green' : 'white'} />
                  ) : (
                    <Resumen titulo="Duración" valor={duracionPeriodo(c) || ' - '} />
                  )}
                </div>

                {abierto ? <VentasDiscriminadas cierre={c} onVentasCargadas={onVentasCargadas} /> : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
