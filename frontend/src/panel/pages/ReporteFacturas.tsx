import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Venta } from '../../lib/types';
import { formatDateTime, formatMoney, formatNumber, todayISO } from '../../lib/format';
import { Badge, Button, Spinner, useToast } from '../components/ui';

/* =========================================================================
   REPORTE DE FACTURAS â€” paginaciÃ³n y filtros EN EL SERVIDOR.
   Antes el navegador bajaba hasta 20.000 filas (40 pÃ¡ginas de 500) y filtraba
   en cliente; ahora una sola pÃ¡gina (50) con `q`, `estado`, `orden` y
   `direccion` resueltos por el backend, y los contadores de badges llegan
   en `meta` (emitidas / anuladas / total) sin traer todas las filas.
   ========================================================================= */
const PAGE_SIZE = 50;

type EstadoFiltro = 'todas' | 'EMITIDA' | 'ANULADA';

export function ReporteFacturas({
  puedeVer,
  puedeAnular,
  puedeEliminar,
  empresaId,
  onVer,
  onAnular,
  onPurgar
}: {
  puedeVer: boolean;
  puedeAnular: boolean;
  puedeEliminar: boolean;
  empresaId?: number | string | null;
  onVer: (id: number) => void;
  onAnular: (id: number) => void;
  onPurgar: (id: number, numeroFactura: string) => void;
}) {
  const toast = useToast();
  const hoy = todayISO();

  /* Filtros "aplicados" (los que viajan al servidor); el formulario puede
     editarse sin disparar una consulta por tecla. */
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [estado, setEstado] = useState<EstadoFiltro>('todas');
  const [q, setQ] = useState('');
  const [filtros, setFiltros] = useState({ desde: hoy, hasta: hoy, estado: 'todas' as EstadoFiltro, q: '' });
  const [page, setPage] = useState(1);
  const [orden, setOrden] = useState<'fecha' | 'total'>('fecha');
  const [direccion, setDireccion] = useState<'asc' | 'desc'>('desc');
  const [exportando, setExportando] = useState(false);

  const query = useQuery({
    queryKey: ['sales', 'facturas', filtros, page, orden, direccion, empresaId ?? null],
    queryFn: () =>
      api.ventas.listar({
        desde: filtros.desde,
        hasta: filtros.hasta,
        estado: filtros.estado === 'todas' ? undefined : filtros.estado,
        q: filtros.q || undefined,
        orden,
        direccion,
        page,
        pageSize: PAGE_SIZE,
        /* multitenant: filtrar por empresa (el backend igual lo hace). */
        empresa_id: empresaId ?? undefined
      }),
    enabled: puedeVer,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    retry: 1
  });

  const facturas: Venta[] = query.data?.data || [];
  const meta = query.data?.meta;
  const total = Number(meta?.total ?? 0);
  /* Conteos por estado del rango FILTRADO (vienen del servidor). */
  const emitidas = Number(meta?.emitidas ?? facturas.filter((f) => f.estado === 'EMITIDA').length);
  const anuladas = Number(meta?.anuladas ?? facturas.filter((f) => f.estado === 'ANULADA').length);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const paginaActual = Math.min(page, pageCount);

  const aplicarFiltro = () => {
    if (desde && hasta && desde > hasta) {
      toast.warn('La fecha inicial no puede ser mayor que la final');
      return;
    }
    setFiltros({ desde, hasta, estado, q: q.trim() });
    setPage(1);
  };

  const cambiarOrden = (campo: 'fecha' | 'total') => {
    if (orden === campo) setDireccion((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setOrden(campo);
      setDireccion('desc');
    }
    setPage(1);
  };

  const exportar = async () => {
    if (!puedeVer) return;
    setExportando(true);
    try {
      /* El servidor genera el Excel con TODO el rango (sin bajar las filas
         al navegador). */
      await api.exportaciones.ventas({ desde: filtros.desde, hasta: filtros.hasta });
      toast.ok('Reporte exportado exitosamente a Excel');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte');
    } finally {
      setExportando(false);
    }
  };

  const iconoOrden = (campo: 'fecha' | 'total') =>
    orden === campo ? (
      <i className={direccion === 'asc' ? 'fa-solid fa-arrow-up' : 'fa-solid fa-arrow-down'} aria-hidden="true" />
    ) : null;

  return (
    <section className="kaja-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">Reporte de facturas</h2>
          <p className="text-[11px] text-slate-500">
            Paginado y filtrado en el servidor
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge tone="green">{formatNumber(emitidas)} emitida(s)</Badge>
          <Badge tone="red">{formatNumber(anuladas)} anulada(s)</Badge>
          <Badge tone="slate">{formatNumber(total)} en el rango</Badge>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={desde}
          onChange={(e) => setDesde(e.target.value)}
          aria-label="Fecha inicial"
          className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
        />
        <input
          type="date"
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
          aria-label="Fecha final"
          className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
        />
        <select
          value={estado}
          onChange={(e) => setEstado(e.target.value as EstadoFiltro)}
          aria-label="Filtrar por estado"
          className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white focus:border-kaja-blue focus:outline-none"
        >
          <option value="todas">Todas</option>
          <option value="EMITIDA">Emitida</option>
          <option value="ANULADA">Anulada</option>
        </select>
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') aplicarFiltro(); }}
          placeholder="Buscar NÂ° factura"
          aria-label="Buscar nÃºmero de factura"
          className="h-9 min-w-[180px] rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none"
        />
        <Button size="sm" disabled={!puedeVer} onClick={aplicarFiltro}>
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Buscar
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="sm:ml-auto"
          loading={exportando}
          disabled={!puedeVer}
          onClick={() => void exportar()}
        >
          <i className="fa-solid fa-file-excel text-emerald-300" aria-hidden="true" /> Exportar a Excel
        </Button>
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/30 shadow-sm">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead className="bg-slate-900/95">
            <tr className="text-[11px] uppercase tracking-[0.12em] text-slate-300">
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">NÂ°</th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">
                <button type="button" onClick={() => cambiarOrden('fecha')} className="inline-flex items-center gap-1 hover:text-kaja-blue">
                  Fecha {iconoOrden('fecha')}
                </button>
              </th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Caja</th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Pago</th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Estado</th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-right font-bold">
                <button type="button" onClick={() => cambiarOrden('total')} className="inline-flex items-center gap-1 hover:text-kaja-blue">
                  Total {iconoOrden('total')}
                </button>
              </th>
              <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {!puedeVer ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Sin permiso <b>VENTA_VER</b> para consultar facturas.
                </td>
              </tr>
            ) : query.isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  <Spinner className="mr-2 h-4 w-4 align-middle text-kaja-blue" /> Cargando facturas...
                </td>
              </tr>
            ) : query.isError ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-red-300">
                  {query.error instanceof Error ? query.error.message : 'No se pudieron cargar las facturas'}
                </td>
              </tr>
            ) : facturas.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Sin facturas guardadas en ese rango.
                </td>
              </tr>
            ) : (
              facturas.map((factura) => {
                const emitida = factura.estado === 'EMITIDA';
                return (
                  <tr key={factura.id} className="border-t border-slate-800/70 odd:bg-slate-950/30 hover:bg-kaja-blue/5 transition-colors">
                    <td className="px-3 py-2 font-mono text-xs text-slate-200">{factura.numero_factura}</td>
                    <td className="px-3 py-2 text-slate-300">{formatDateTime(factura.fecha_creacion)}</td>
                    <td className="px-3 py-2 text-slate-300">{factura.caja || 'Caja principal'}</td>
                    <td className="px-3 py-2 text-slate-300">{factura.metodo_pago || 'EFECTIVO'}</td>
                    <td className="px-3 py-2">
                      <Badge tone={emitida ? 'green' : 'red'}>{factura.estado}</Badge>
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-kaja-yellow">{formatMoney(factura.total)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onVer(factura.id)}
                          className="rounded border border-slate-500/50 bg-slate-800/80 px-2 py-1 text-[10px] font-bold text-slate-100 hover:border-kaja-blue/60"
                        >
                          Ver
                        </button>
                        {emitida && puedeAnular ? (
                          <button
                            type="button"
                            onClick={() => onAnular(factura.id)}
                            className="rounded border border-amber-400/50 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-300"
                          >
                            Anular
                          </button>
                        ) : null}
                        {!emitida && puedeEliminar ? (
                          <button
                            type="button"
                            onClick={() => onPurgar(factura.id, factura.numero_factura)}
                            title="Borrar definitivamente (irreversible)"
                            className="rounded border border-red-500/60 bg-red-600/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-500"
                          >
                            Borrar definitivo
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* PAGINACIÃ“N EN EL SERVIDOR: solo se descarga la pÃ¡gina visible. */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-400">
          {formatNumber(total)} factura(s) Â· {pageCount} pÃ¡gina(s)
          {query.isFetching && !query.isLoading ? (
            <span className="ml-2 text-slate-500">actualizandoâ€¦</span>
          ) : null}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={paginaActual <= 1 || query.isFetching}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <span className="min-w-[110px] text-center text-xs font-semibold text-slate-300">
            PÃ¡gina {paginaActual} de {pageCount}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={paginaActual >= pageCount || query.isFetching}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>
    </section>
  );
}


