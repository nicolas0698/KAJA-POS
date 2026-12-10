import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  PieController,
  ArcElement,
  Tooltip,
  Legend
} from 'chart.js';
import { api } from '../../lib/api';
import type { DashboardData, Producto, Venta } from '../../lib/types';
import { formatDate, formatDateTime, formatMoney, formatNumber, toISODate, toNumber } from '../../lib/format';
import { useAuth } from '../store/auth';
import { Badge, Card, cn, EmptyState, Skeleton } from '../components/ui';
import type { Section } from '../layout/Shell';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  PieController,
  ArcElement,
  Tooltip,
  Legend
);

const TIPOS = ['barras', 'linea', 'pastel', 'histograma', 'topProductos', 'caja'] as const;
type ChartType = (typeof TIPOS)[number];

const TITULOS: Record<ChartType, { titulo: string; tag: string; desc: string }> = {
  barras: {
    titulo: 'Barras por categoria',
    tag: 'Comparar valores',
    desc: 'Barras rectangulares para comparar valores entre categorias.'
  },
  linea: {
    titulo: 'Ventas por dia',
    tag: 'Evolucion',
    desc: 'Linea de tiempo con el total vendido por dia.'
  },
  pastel: {
    titulo: 'Participacion por categoria',
    tag: 'Proporcion',
    desc: 'Porcentaje de ventas que aporta cada categoria.'
  },
  histograma: {
    titulo: 'Distribucion de stock',
    tag: 'Frecuencia',
    desc: 'Cantidad de productos en cada nivel de stock.'
  },
  topProductos: {
    titulo: 'Top productos vendidos',
    tag: 'Ranking',
    desc: 'Barras horizontales con los productos mas vendidos por unidades.'
  },
  caja: {
    titulo: 'Caja de stock',
    tag: 'Cuartiles',
    desc: 'Minimo, cuartiles y maximo de unidades en inventario.'
  }
};

export function DashboardPage({ onNavigate }: { onNavigate: (section: Section) => void }) {
  const { isGuest, can } = useAuth();
  /* Sin rango manual: el backend usa el periodo abierto desde el ULTIMO
     CIERRE. Los inputs arrancan vacios y "Desde último cierre" limpia el
     filtro; asi el dashboard y las facturas cuadran por periodo. */
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [filtro, setFiltro] = useState<{ desde?: string; hasta?: string }>({});
  const [hora, setHora] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setHora(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', filtro],
    queryFn: () => api.dashboard(filtro.desde, filtro.hasta, { comparar: true }),
    enabled: !isGuest,
    staleTime: 30_000,
    /* El dashboard se refresca SOLO cada minuto (KPIs del periodo, graficos y
       actividad reciente) sin recargar la pagina. */
    refetchInterval: 60_000,
    retry: 1
  });
  const data = dashboardQuery.data;

  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => api.productos.todos(),
    enabled: !isGuest,
    staleTime: 30_000,
    retry: 1
  });
  const productos: Producto[] = productsQuery.data || [];

  const ventasQuery = useQuery({
    queryKey: ['sales', 'dashboard-recent', filtro],
    /* Actividad reciente: solo EMITIDA (no contar anuladas como venta). */
    queryFn: () => api.ventas.listar({ page: 1, pageSize: 5, desde: filtro.desde, hasta: filtro.hasta, estado: 'EMITIDA' }),
    enabled: !isGuest,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 0
  });
  const ventas: Venta[] = ventasQuery.data?.data || [];

  /* PERIODO ABIERTO (desde el ultimo cierre), calculado en el servidor y
     solo con facturas EMITIDA. */
  const resumenDiaQuery = useQuery({
    queryKey: ['sales', 'dashboard-resumen-periodo'],
    queryFn: () => api.resumenDia(),
    enabled: !isGuest,
    staleTime: 30_000,
    /* El periodo abierto se actualiza cada minuto: los deltas vs el periodo
       anterior quedan frescos sin refrescar la pagina. */
    refetchInterval: 60_000,
    retry: 1
  });
  const resumenHoy = resumenDiaQuery.data;

  /* USUARIOS POR ROL (real) */
  const puedeUsuarios = !isGuest && can('USUARIO_VER');
  const usuariosQuery = useQuery({
    queryKey: ['usuarios', 'dashboard-roles'],
    queryFn: () => api.usuarios.listar({ page: 1, pageSize: 500, activo: 1 }),
    enabled: puedeUsuarios,
    staleTime: 30_000,
    retry: 1
  });
  const usuariosLista = usuariosQuery.data?.data || [];
  const usuariosPorRol = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const u of usuariosLista) {
      const rol = String(u.rol || 'SIN_ROL').toUpperCase();
      mapa.set(rol, (mapa.get(rol) || 0) + 1);
    }
    return Array.from(mapa.entries()).sort((a, b) => b[1] - a[1]);
  }, [usuariosLista]);
  const usuariosActivos = usuariosLista.filter((u) => Number(u.activo) === 1).length;

  /* KAJA APP: estado real del backend (no placeholder). */
  const appQuery = useQuery({
    queryKey: ['app', 'status'],
    queryFn: () => api.app.status(),
    enabled: !isGuest,
    staleTime: 30_000,
    retry: 1
  });
  const appStatus = appQuery.data;

  /* Productos ACTIVOS para inventario/gráficos (los inactivos no cuentan stock/valor). */
  const productosActivos = useMemo(() => productos.filter((p) => Number(p.activo) === 1), [productos]);

  const inventario = useMemo(() => {
    const activosProductos = productos.filter((p) => Number(p.activo) === 1);
    const total = activosProductos.length;
    const stock = activosProductos.reduce((sum, p) => sum + toNumber(p.stock), 0);
    /* valor a PRECIO DE VENTA */
    const valor = activosProductos.reduce((sum, p) => sum + toNumber(p.precio) * toNumber(p.stock), 0);
    /* valor a PRECIO DE COSTO (precio_compra) */
    const valorCosto = activosProductos.reduce((sum, p) => sum + toNumber(p.precio_compra ?? 0) * toNumber(p.stock), 0);
    /* disponibilidad = activos / total registrados */
    const disponibilidad = productos.length ? Math.round((activosProductos.length / productos.length) * 100) : 0;
    return { total, activos: activosProductos.length, totalRegistrados: productos.length, stock, valor, valorCosto, disponibilidad };
  }, [productos]);

  const kpis = data?.kpis;
  /* Salud del negocio (NO repite ventas/facturas/ticket del bloque de arriba). */
  const ventasPeriodo = toNumber(kpis?.ventas);
  const utilidadPeriodo = toNumber(kpis?.utilidad);
  const margenPct = ventasPeriodo > 0 ? (utilidadPeriodo / ventasPeriodo) * 100 : 0;
  const utilidadPorFactura = toNumber(kpis?.facturas) > 0 ? utilidadPeriodo / toNumber(kpis?.facturas) : 0;
  const deltaPct = (a: any, b: any) => {
    const x = Number(a); const y = Number(b);
    if (!Number.isFinite(x) || !Number.isFinite(y) || y === 0) return null;
    return ((x - y) / y) * 100;
  };
  const niveles = data?.stock_por_nivel;
  const nivelTotal = toNumber(niveles?.total) || inventario.total || 1;
  const porcentaje = (value: number) => `${Math.min(100, (value / nivelTotal) * 100)}%`;

  const actualizado = dashboardQuery.dataUpdatedAt
    ? new Date(dashboardQuery.dataUpdatedAt).toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit'
      })
    : '--';

  const cargando = dashboardQuery.isLoading || productsQuery.isLoading;

  return (
    <div className="space-y-5">
      {/* CABECERA PROPIA DEL DASHBOARD */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Dashboard General</h1>
          <p className="text-sm text-slate-400">Panel principal de gestion de inventario KAJA</p>
        </div>
        <div className="rounded-kaja border border-slate-700/60 bg-slate-900/50 px-3 py-1.5 text-sm font-semibold tabular-nums text-slate-200">
          <i className="fa-regular fa-clock mr-2 text-kaja-blue" aria-hidden="true" />
          {hora.toLocaleTimeString('es-CO')}
        </div>
      </div>

      {isGuest ? (
        <div className="rounded-kaja border border-kaja-yellow/40 bg-kaja-yellow/10 px-4 py-3 text-sm text-amber-100">
          <i className="fa-solid fa-eye mr-2" aria-hidden="true" />
          Estas en modo invitado. Inicia sesion para ver ventas, reportes e inventario en tiempo real.
        </div>
      ) : null}

      {cargando ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : null}

      {dashboardQuery.isError && !isGuest ? (
        <div className="rounded-kaja border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          No se pudo cargar el reporte: {String(dashboardQuery.error?.message || 'verifica permisos o la conexion con la API')}.
        </div>
      ) : null}

      {/* PERIODO ABIERTO — resumen calculado EN EL SERVIDOR desde el ultimo
          cierre, con delta contra el periodo anterior de igual duracion. */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-400">
            {resumenHoy?.periodo
              ? `Desde el último cierre · ${formatDate(resumenHoy.periodo.desde_dia || resumenHoy.periodo.desde)} → ${formatDate(resumenHoy.periodo.hasta_dia || resumenHoy.periodo.hasta)}`
              : 'Desde el último cierre'}
          </h2>
          <span className="text-[11px] text-slate-500">
            {resumenDiaQuery.isLoading
              ? 'Calculando…'
              : resumenHoy?.comparacion === 'periodo_anterior'
                ? 'Comparado con el periodo anterior'
                : resumenHoy?.ayer?.fecha
                  ? `Comparado con ayer (${formatDate(resumenHoy.ayer.fecha)})`
                  : 'Comparado con el periodo anterior'}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {resumenDiaQuery.isLoading ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)
          ) : (
            <>
              <KpiCard
                icono="fa-file-invoice"
                tono="gold"
                titulo="Facturas del periodo"
                valor={formatNumber(resumenHoy?.count)}
                delta={deltaPct(resumenHoy?.count, resumenHoy?.ayer?.count)}
                onClick={() => onNavigate('ventas')}
              />
              <KpiCard
                icono="fa-sack-dollar"
                tono="blue"
                titulo="Ventas del periodo"
                valor={formatMoney(resumenHoy?.total)}
                delta={deltaPct(resumenHoy?.total, resumenHoy?.ayer?.total)}
                onClick={() => onNavigate('ventas')}
              />
              <KpiCard
                icono="fa-receipt"
                tono="gold"
                titulo="Ticket promedio"
                valor={formatMoney(resumenHoy?.ticket_promedio)}
                delta={deltaPct(resumenHoy?.ticket_promedio, resumenHoy?.ayer?.ticket_promedio)}
                onClick={() => onNavigate('ventas')}
              />
              <KpiCard
                icono="fa-chart-line"
                tono="green"
                titulo="Utilidad del periodo"
                valor={formatMoney(resumenHoy?.utilidad)}
                delta={deltaPct(resumenHoy?.utilidad, resumenHoy?.ayer?.utilidad)}
                onClick={() => onNavigate('ventas')}
              />
            </>
          )}
        </div>
      </div>

      {/* SALUD DEL NEGOCIO — costo, margen y catalogo del periodo. Asi no se
          repiten Ventas/Facturas/Ticket/Utilidad del bloque "Desde el ultimo
          cierre" (esas cifras viven SOLO alli). */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-slate-400">Salud del negocio</h2>
          <span className="text-[11px] text-slate-500">Costo, rentabilidad y catalogo · periodo</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            icono="fa-coins"
            tono="red"
            titulo="Costo de ventas"
            valor={formatMoney(kpis?.costo_total)}
            onClick={() => onNavigate('ventas')}
          />
          <KpiCard
            icono="fa-percent"
            tono="green"
            titulo="Margen de utilidad"
            valor={`${margenPct.toFixed(1)}%`}
            onClick={() => onNavigate('ventas')}
          />
          <KpiCard
            icono="fa-hand-holding-dollar"
            tono="blue"
            titulo="Utilidad por factura"
            valor={formatMoney(utilidadPorFactura)}
            onClick={() => onNavigate('ventas')}
          />
          <KpiCard
            icono="fa-boxes-stacked"
            tono="gold"
            titulo="Productos activos"
            valor={formatNumber(inventario.activos)}
            onClick={() => onNavigate('inventario')}
          />
        </div>
      </div>

      {/* CENTRO ESTADISTICO */}
      <StatViewer
        data={data}
        productos={productosActivos}
        onOpenSales={() => onNavigate('ventas')}
      />

      {/* GRAFICO MIXTO: barras de VENTA + linea de FACTURAS (dos ejes). */}
      <GraficoMixto daily={data?.ventas_por_dia || []} />

      {/* INVENTARIO - seccion prominente */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel flex items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-blue/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-kaja-blue/15 text-kaja-blue">
            <i className="fa-solid fa-boxes-stacked" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">Productos</span>
            <strong className="block truncate text-lg font-bold text-white">{formatNumber(inventario.total)}</strong>
            <span className="block text-[10px] text-slate-500">{inventario.activos} activos</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel flex items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-blue/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
            <i className="fa-solid fa-cubes" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">Stock total</span>
            <strong className="block truncate text-lg font-bold text-white">{formatNumber(inventario.stock)}</strong>
            <span className="block text-[10px] text-slate-500">unidades</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel flex items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-blue/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-kaja-yellow/15 text-kaja-yellow">
            <i className="fa-solid fa-sack-dollar" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">Valor inventario</span>
            <strong className="block truncate text-lg font-bold text-white">{formatMoney(inventario.valor)}</strong>
            <span className="block text-[10px] text-slate-500">a precio de venta · costo {formatMoney(inventario.valorCosto)}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel flex items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-kaja-blue/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-400/15 text-red-300">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">Stock critico</span>
            <strong className="block truncate text-lg font-bold text-white">{formatNumber(toNumber(data?.stock_critico_total ?? data?.alertas?.length ?? 0))}</strong>
            <span className="block text-[10px] text-slate-500">productos a revisar</span>
          </span>
        </button>
      </div>

      {/* DISPONIBILIDAD + NIVELES */}
      <div className="grid gap-3 lg:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel flex items-center gap-5 p-4 text-left transition hover:border-kaja-blue/60"
        >
          <div
            className="grid h-24 w-24 shrink-0 place-items-center rounded-full"
            style={{
              background: `conic-gradient(#38bdf8 0 ${inventario.disponibilidad}%, #1f2937 ${inventario.disponibilidad}% 100%)`
            }}
          >
            <span className="grid h-[76px] w-[76px] place-items-center rounded-full bg-slate-950 text-lg font-bold text-white">
              {inventario.disponibilidad}%
            </span>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-white">Disponibilidad</h3>
            <p className="text-sm text-slate-400">
              {inventario.total === 0
                ? 'Sin productos'
                : inventario.disponibilidad >= 70
                  ? 'Inventario saludable'
                  : 'Requiere revision'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {inventario.activos} activos de {inventario.total} productos
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel p-4 text-left transition hover:border-kaja-blue/60"
        >
          <h3 className="mb-3 text-lg font-semibold text-white">Stock por nivel</h3>
          <LevelRow
            label="Alto"
            value={toNumber(niveles?.alto)}
            width={porcentaje(toNumber(niveles?.alto))}
          />
          <LevelRow
            label="Medio"
            value={toNumber(niveles?.medio)}
            width={porcentaje(toNumber(niveles?.medio))}
            tono="gold"
          />
          <LevelRow
            label="Bajo"
            value={toNumber(niveles?.bajo)}
            width={porcentaje(toNumber(niveles?.bajo))}
            tono="red"
          />
        </button>
      </div>

      {/* FILTROS */}
      <div className="kaja-panel flex flex-wrap items-end gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setDesde(''); setHasta(''); setFiltro({}); }}
            className="h-9 rounded-kaja border border-kaja-yellow/50 bg-kaja-yellow/10 px-3 text-xs font-semibold text-kaja-yellow hover:bg-kaja-yellow/20"
          >
            Desde último cierre
          </button>
          {[
            { label: 'Hoy', dias: 0 },
            { label: 'Ayer', dias: 1 },
            { label: '7 días', dias: 7 },
            { label: '30 días', dias: 30 }
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                const hoy = new Date();
                const desdeFecha = new Date(hoy);
                desdeFecha.setDate(hoy.getDate() - p.dias);
                const hastaFecha = p.label === 'Ayer' ? new Date(desdeFecha) : hoy;
                const desde = toISODate(desdeFecha);
                const hasta = toISODate(hastaFecha);
                setDesde(desde);
                setHasta(hasta);
                setFiltro({ desde, hasta });
              }}
              className="h-9 rounded-kaja border border-slate-600/70 bg-slate-900/50 px-3 text-xs font-semibold text-slate-200 hover:border-kaja-blue/60"
            >
              {p.label}
            </button>
          ))}
        </div>
          <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">Desde</span>
          <input
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">Hasta</span>
          <input
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white"
          />
        </label>
        <button
          type="button"
          onClick={() => setFiltro({ desde: desde || undefined, hasta: hasta || undefined })}
          className="h-10 rounded-kaja bg-kaja-yellow px-4 text-sm font-bold text-kaja-bg hover:bg-kaja-yellow-strong"
        >
          Filtrar
        </button>
        <div className="ml-auto flex items-center gap-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/60 px-3 py-1.5">
            <i className="fa-solid fa-clock text-kaja-blue" aria-hidden="true" />
            Actualizado: <b className="text-white">{actualizado}</b>
          </span>
        </div>
      </div>

      {/* ACTIVIDAD RECIENTE */}
      <Card>
        <PanelHeader titulo="Actividad reciente" tag="Ultimos movimientos registrados" />
        {ventas.length ? (
          <div className="divide-y divide-slate-800/70">
            {ventas.map((venta) => (
              <div key={venta.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <strong className="flex items-center gap-2 text-sm text-white">
                    <i className="fa-solid fa-file-invoice text-kaja-blue" aria-hidden="true" />
                    Factura {venta.numero_factura}
                  </strong>
                  <small className="text-xs text-slate-500">
                    {formatDateTime(venta.fecha_creacion)}
                    {venta.estado === 'ANULADA' ? ' · ANULADA' : ''}
                  </small>
                </div>
                <span className="shrink-0 text-sm font-semibold text-kaja-yellow">
                  {formatMoney(venta.total)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="Sin actividad registrada" description="Las ventas recientes apareceran aqui." />
        )}
      </Card>

      {/* TOP PRODUCTOS + STOCK CRITICO */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <PanelHeader titulo="Top productos" tag={data?.top_productos?.length ? 'Por ventas' : 'Por stock'} />
          {data?.top_productos?.length ? (
            <div className="divide-y divide-slate-800/70">
              {data.top_productos.slice(0, 4).map((p) => (
                <div key={p.producto_id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <strong className="block truncate text-sm text-white">{p.nombre}</strong>
                    <small className="text-xs text-slate-500">
                      {formatNumber(p.unidades)} und · {formatMoney(p.total)}
                    </small>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-kaja-blue">
                    {formatNumber(p.unidades)}
                  </span>
                </div>
              ))}
            </div>
          ) : productos.length ? (
            <div className="divide-y divide-slate-800/70">
              {[...productos]
                .sort((a, b) => toNumber(b.stock) - toNumber(a.stock))
                .slice(0, 4)
                .map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-white">{p.nombre}</strong>
                      <small className="text-xs text-slate-500">{p.codigo || 'Sin codigo'}</small>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-kaja-blue">
                      {formatNumber(p.stock)} und
                    </span>
                  </div>
                ))}
            </div>
          ) : (
            <EmptyState title="Sin productos" />
          )}
        </Card>

        <button
          type="button"
          onClick={() => onNavigate('inventario')}
          className="kaja-panel p-4 text-left transition hover:border-kaja-blue/60"
        >
          <PanelHeader titulo="Revision rapida" tag="Stock critico" />
          {data?.alertas?.length ? (
            <div className="divide-y divide-slate-800/70">
              {data.alertas.slice(0, 4).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <strong className="block truncate text-sm text-white">{p.nombre}</strong>
                    <small className="text-xs text-amber-300">{p.stock} unidades</small>
                  </div>
                  <Badge tone="gold">Revisar</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Sin alertas por stock" />
          )}
        </button>
      </div>

      {/* USUARIOS / RESUMEN */}
      <div className="grid gap-3 lg:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('usuarios')}
          className="kaja-panel p-4 text-left transition hover:border-kaja-blue/60"
        >
          <PanelHeader titulo="Usuarios por rol" tag={puedeUsuarios ? `${formatNumber(usuariosActivos)} activos` : 'Accesos activos'} />
          {puedeUsuarios ? (
            usuariosPorRol.length ? (
              <div className="space-y-1.5 text-sm">
                {usuariosPorRol.slice(0, 5).map(([rol, count]) => (
                  <div key={rol} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-400">{rol}</span>
                    <b className="tabular-nums text-white">{formatNumber(count)}</b>
                  </div>
                ))}
                <p className="pt-1 text-xs text-slate-500">Administra accesos en Usuarios.</p>
              </div>
            ) : (
              <p className="text-sm text-slate-400">Sin usuarios activos.</p>
            )
          ) : (
            <p className="text-sm text-slate-400">
              Administra los accesos del equipo y sus permisos desde la seccion Usuarios.
            </p>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ventas')}
          className="kaja-panel p-4 text-left transition hover:border-kaja-blue/60"
        >
          <PanelHeader titulo="Medios de pago del periodo" tag="Solo facturas emitidas" />

          {/* Desglose por medio de pago (solo facturas EMITIDA). */}
          <div className="mt-1">
            <span className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.15em] text-slate-500">
              Por medio de pago
            </span>
            {resumenHoy?.por_metodo?.length ? (
              <div className="space-y-1.5">
                {resumenHoy.por_metodo.map((m) => (
                  <div
                    key={m.metodo_pago}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="min-w-0 truncate text-slate-400">
                      <i
                        className="fa-solid fa-money-bill-wave mr-1.5 text-kaja-blue"
                        aria-hidden="true"
                      />
                      {m.metodo_pago}
                      <span className="text-slate-600"> · {formatNumber(m.count)}</span>
                    </span>
                    <b className="shrink-0 tabular-nums text-white">{formatMoney(m.total)}</b>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400">Sin ventas en el periodo.</p>
            )}
          </div>

          {/* Informacion complementaria (IVA, anuladas, devoluciones): NO
              repite los KPI del periodo. */}
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <ResumenItem label="IVA del periodo" valor={formatMoney(resumenHoy?.iva)} />
            <ResumenItem
              label="Anuladas del periodo"
              valor={`${formatNumber(resumenHoy?.anuladas?.count)} · ${formatMoney(resumenHoy?.anuladas?.total)}`}
            />
            <ResumenItem
              label="Devoluciones"
              valor={`${formatNumber(resumenHoy?.devoluciones?.count)} · ${formatMoney(resumenHoy?.devoluciones?.total)}`}
            />
          </div>
        </button>
      </div>

      <div className="kaja-panel border border-dashed border-kaja-blue/40 bg-gradient-to-r from-kaja-blue/10 to-kaja-yellow/10 p-4">
        <PanelHeader
          titulo="KAJA APP"
          tag={appQuery.isError ? 'Sin conexion' : appStatus ? 'Conectado' : 'Verificando'}
        />
        <p className="text-xs text-slate-300">
          {appQuery.isLoading
            ? 'Consultando /api/app/status...'
            : appQuery.isError
              ? 'No se pudo conectar con la API movil.'
              : `Puente backend /api/app/status y /api/app/sync listo${appStatus ? ` · ${String((appStatus as Record<string, unknown>).mensaje ?? (appStatus as Record<string, unknown>).status ?? 'OK')}` : ''}.`}
        </p>
      </div>

      <p className="text-center text-[11px] text-slate-600">
        Reporte del {formatDate(data?.periodo?.desde_dia || data?.periodo?.desde || filtro.desde)} al {formatDate(data?.periodo?.hasta_dia || data?.periodo?.hasta || filtro.hasta)}
      </p>
    </div>
  );
}

function KpiCard({
  icono,
  tono,
  titulo,
  valor,
  delta,
  onClick
}: {
  icono: string;
  tono: 'blue' | 'gold' | 'red' | 'green';
  titulo: string;
  valor: string;
  delta?: number | null;
  onClick: () => void;
}) {
  const tonos = {
    blue: {
      badge: 'bg-kaja-blue/15 text-kaja-blue border border-kaja-blue/30',
      borderTop: 'border-t-kaja-blue',
      glow: 'hover:shadow-[0_8px_24px_rgba(56,189,248,0.18)]'
    },
    gold: {
      badge: 'bg-kaja-yellow/15 text-kaja-yellow border border-kaja-yellow/30',
      borderTop: 'border-t-kaja-yellow',
      glow: 'hover:shadow-[0_8px_24px_rgba(250,204,21,0.18)]'
    },
    red: {
      badge: 'bg-red-400/15 text-red-300 border border-red-400/30',
      borderTop: 'border-t-red-400',
      glow: 'hover:shadow-[0_8px_24px_rgba(248,113,113,0.18)]'
    },
    green: {
      badge: 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/30',
      borderTop: 'border-t-emerald-400',
      glow: 'hover:shadow-[0_8px_24px_rgba(52,211,153,0.18)]'
    }
  } as const;

  const config = tonos[tono];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative overflow-hidden rounded-xl border border-slate-700/60 border-t-2 bg-gradient-to-b from-slate-900/90 to-slate-950/90 p-4 text-left transition-all duration-300 hover:-translate-y-1',
        config.borderTop,
        config.glow
      )}
    >
      <div className="flex items-center gap-3.5">
        <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-xl text-lg shadow-sm transition-transform duration-300 group-hover:scale-105', config.badge)}>
          <i className={`fa-solid ${icono}`} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block text-[10px] font-extrabold uppercase tracking-[0.15em] text-slate-400">
            {titulo}
          </span>
          <strong className="mt-0.5 block truncate text-xl font-black text-white">{valor}</strong>
          {delta != null && Number.isFinite(delta) ? (
            <span
              className={cn(
                'mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold',
                delta > 0
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : delta < 0
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    : 'bg-slate-800 text-slate-400'
              )}
            >
              <i className={`fa-solid ${delta > 0 ? 'fa-arrow-trend-up' : delta < 0 ? 'fa-arrow-trend-down' : 'fa-minus'}`} aria-hidden="true" />
              {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

function LevelRow({
  label,
  value,
  width,
  tono = 'blue'
}: {
  label: string;
  value: number;
  width: string;
  tono?: 'blue' | 'gold' | 'red';
}) {
  const barra = {
    blue: 'bg-kaja-blue',
    gold: 'bg-kaja-yellow',
    red: 'bg-red-400'
  } as const;

  return (
    <div className="mb-2 last:mb-0">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        <b className="text-white">{formatNumber(value)}</b>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${barra[tono]}`} style={{ width }} />
      </div>
    </div>
  );
}

function PanelHeader({ titulo, tag }: { titulo: string; tag: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-white">{titulo}</h3>
      <span className="text-[11px] uppercase tracking-wide text-slate-500">{tag}</span>
    </div>
  );
}

function ResumenItem({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-kaja border border-slate-800/80 bg-slate-950/50 px-3 py-2">
      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <strong className="block text-sm text-white">{valor}</strong>
    </div>
  );
}

/* =========================================================================
   GRAFICO MIXTO — barras (total vendido por dia) + linea (facturas
   emitidas) sobre los MISMOS dias. Eje izquierdo en dinero, derecho en
   conteo de facturas, para no confundir escalas. Chart.js se destruye en
   cada cambio para sobrevivir a StrictMode.
   ========================================================================= */

type VentaDia = { fecha: string; facturas: number | string; total: number | string };

function GraficoMixto({ daily }: { daily: VentaDia[] }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const labels = useMemo(() => daily.map((d) => String(d.fecha).slice(0, 10)), [daily]);

  useEffect(() => {
    chartRef.current?.destroy();
    chartRef.current = null;

    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    const opciones: any = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 }, padding: 12 }
        },
        tooltip: {
          backgroundColor: 'rgba(15,23,42,0.96)',
          titleColor: '#f8fafc',
          bodyColor: '#e2e8f0',
          borderColor: 'rgba(148,163,184,0.25)',
          borderWidth: 1,
          padding: 12,
          cornerRadius: 10,
          callbacks: {
            label: (item: any) => {
              const num = Number(item.parsed?.y);
              if (!Number.isFinite(num)) return '';
              return /venta/i.test(String(item.dataset?.label))
                ? `Ventas: ${formatMoney(num)}`
                : `Facturas: ${formatNumber(num)}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#94a3b8', font: { size: 11 }, maxRotation: 0, autoSkip: true },
          grid: { color: 'rgba(148,163,184,0.10)' },
          border: { color: 'rgba(148,163,184,0.18)' }
        },
        /* Eje IZQUIERDO: dinero (barras). */
        y: {
          position: 'left',
          beginAtZero: true,
          ticks: {
            color: '#38bdf8',
            font: { size: 11 },
            callback: (valor: any) => formatMoney(Number(valor))
          },
          grid: { color: 'rgba(148,163,184,0.10)' },
          border: { color: 'rgba(148,163,184,0.18)' }
        },
        /* Eje DERECHO: conteo de facturas (linea). */
        y1: {
          position: 'right',
          beginAtZero: true,
          ticks: { color: '#facc15', font: { size: 11 }, precision: 0 },
          grid: { drawOnChartArea: false },
          border: { color: 'rgba(148,163,184,0.18)' }
        }
      }
    };

    chartRef.current = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar',
            label: 'Ventas',
            data: daily.map((d) => toNumber(d.total)),
            backgroundColor: 'rgba(56,189,248,0.55)',
            borderColor: '#38bdf8',
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 34,
            yAxisID: 'y'
          },
          {
            type: 'line',
            label: 'Facturas',
            data: daily.map((d) => toNumber(d.facturas)),
            borderColor: '#facc15',
            backgroundColor: '#facc15',
            borderWidth: 2.5,
            tension: 0.35,
            pointRadius: 3,
            pointHoverRadius: 5,
            pointBackgroundColor: '#facc15',
            yAxisID: 'y1'
          }
        ]
      },
      options: opciones
    } as any);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [labels, daily]);

  return (
    <div className="kaja-panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">Ventas y facturas por día</h2>
          <p className="text-[11px] text-slate-500">
            Barras: total vendido · Línea: facturas emitidas (eje derecho)
          </p>
        </div>
        <span className="rounded-md border border-kaja-blue/30 bg-kaja-blue/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-kaja-blue">
          Mixto
        </span>
      </div>
      {daily.length ? (
        <div className="h-[300px]">
          <canvas ref={canvasRef} />
        </div>
      ) : (
        <EmptyState title="Sin datos para graficar" description="Registra ventas para ver la evolución diaria." />
      )}
    </div>
  );
}

/* =========================================================================
   VISOR ESTADISTICO — mismo comportamiento que el legacy:
   un grafico visible, selector manual y rotacion automatica cada 6 s.
   Chart.js se destruye en cada cambio para sobrevivir a StrictMode.
   ========================================================================= */

function StatViewer({
  data,
  productos,
  onOpenSales
}: {
  data?: DashboardData;
  productos: Producto[];
  onOpenSales: () => void;
}) {
  const [tipo, setTipo] = useState<ChartType>('barras');
  const [auto, setAuto] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const categorias = useMemo(() => data?.ventas_por_categoria || [], [data]);
  const daily = useMemo(() => data?.ventas_por_dia || [], [data]);
  const niveles = data?.stock_por_nivel;
  const top = useMemo(() => data?.top_productos || [], [data]);
  const sinDatos = !categorias.length && !daily.length && !top.length;

  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => {
      setTipo((actual) => TIPOS[(TIPOS.indexOf(actual) + 1) % TIPOS.length]);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [auto]);

  const boxplot = useMemo(() => {
    const stocks = productos.map((p) => toNumber(p.stock)).sort((a, b) => a - b);
    if (!stocks.length) return null;
    const q = (p: number) => {
      const index = (stocks.length - 1) * p;
      const lower = Math.floor(index);
      const upper = Math.ceil(index);
      const weight = index - lower;
      return stocks[lower] * (1 - weight) + stocks[upper] * weight;
    };
    return {
      min: stocks[0],
      q1: q(0.25),
      mediana: q(0.5),
      q3: q(0.75),
      max: stocks[stocks.length - 1]
    };
  }, [productos]);

  useEffect(() => {
    chartRef.current?.destroy();
    chartRef.current = null;

    if (tipo === 'caja' || !canvasRef.current) return;

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

const opciones: any = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400 },
      plugins: {
        legend: {
          display: tipo === 'pastel',
          labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 }, padding: 12 }
        },
        tooltip: {
          backgroundColor: 'rgba(15,23,42,0.96)',
          titleColor: '#f8fafc',
          bodyColor: '#e2e8f0',
          borderColor: 'rgba(148,163,184,0.25)',
          borderWidth: 1,
          padding: 12,
          cornerRadius: 10,
          displayColors: tipo === 'pastel',
          callbacks: {
            label: (ctx: any) => {
              const v = ctx.parsed?.y ?? ctx.parsed?.x ?? ctx.parsed;
              const num = Number(v);
              if (!Number.isFinite(num)) return ctx.label ?? '';
              const label = ctx.dataset?.label ?? ctx.label ?? '';
              const esMoneda = /vendid|total|ventas|valor|precio/i.test(String(label));
              const valor = esMoneda ? formatMoney(num) : formatNumber(num);
              return `${label}: ${valor}`;
            }
          }
        }
      },
      scales:
        tipo === 'pastel'
          ? undefined
          : {
              x: {
                ticks: { color: '#94a3b8', font: { size: 11 } },
                grid: { color: 'rgba(148,163,184,0.10)' },
                border: { color: 'rgba(148,163,184,0.18)' }
              },
              y: {
                ticks: { color: '#94a3b8', font: { size: 11 } },
                grid: { color: 'rgba(148,163,184,0.10)' },
                border: { color: 'rgba(148,163,184,0.18)' }
              }
            }
    };

    if (tipo === 'barras') {
      chartRef.current = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: categorias.map((c) => c.categoria),
          datasets: [
            {
              label: 'Ventas',
              data: categorias.map((c) => toNumber(c.total)),
              backgroundColor: '#38bdf8',
              borderRadius: 8,
              maxBarThickness: 40
            }
          ]
        },
        options: opciones
      });
    }

    if (tipo === 'linea') {
      chartRef.current = new Chart(ctx, {
        type: 'line',
        data: {
          labels: daily.map((d) => String(d.fecha).slice(0, 10)),
          datasets: [
            {
              label: 'Total vendido',
              data: daily.map((d) => toNumber(d.total)),
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56,189,248,0.18)',
              fill: true,
              tension: 0.4,
              borderWidth: 2.5,
              pointRadius: 4,
              pointHoverRadius: 6,
              pointBackgroundColor: '#38bdf8'
            }
          ]
        },
        options: opciones
      });
    }

    if (tipo === 'pastel') {
      chartRef.current = new Chart(ctx, {
        type: 'pie',
        data: {
          labels: categorias.map((c) => c.categoria),
          datasets: [
            {
              data: categorias.map((c) => toNumber(c.total)),
              backgroundColor: ['#facc15', '#38bdf8', '#22c55e', '#f97316', '#a78bfa', '#f43f5e', '#94a3b8'],
              borderColor: '#0f172a',
              borderWidth: 2
            }
          ]
        },
        options: opciones
      });
    }

    if (tipo === 'histograma') {
      chartRef.current = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: ['Alto', 'Medio', 'Bajo'],
          datasets: [
            {
              label: 'Productos',
              data: [toNumber(niveles?.alto), toNumber(niveles?.medio), toNumber(niveles?.bajo)],
              backgroundColor: ['#22c55e', '#facc15', '#f43f5e'],
              borderRadius: 8,
              maxBarThickness: 50
            }
          ]
        },
        options: opciones
      });
    }

    if (tipo === 'topProductos') {
      const labels = top.map((p) => p.nombre);
      chartRef.current = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Unidades vendidas',
              data: top.map((p) => toNumber(p.unidades)),
              backgroundColor: '#38bdf8',
              borderRadius: 6,
              barThickness: 12
            }
          ]
        },
        options: {
          ...opciones,
          indexAxis: 'y',
          scales: {
            x: {
              ticks: { color: '#94a3b8', font: { size: 11 } },
              grid: { color: 'rgba(148,163,184,0.08)' },
              border: { color: 'rgba(148,163,184,0.15)' }
            },
            y: {
              ticks: { color: '#cbd5e1', font: { size: 11 } },
              grid: { display: false },
              border: { color: 'rgba(148,163,184,0.15)' }
            }
          },
          plugins: {
            ...opciones.plugins,
            legend: { display: false }
          }
        }
      });
    }

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [tipo, categorias, daily, niveles, top]);

  const info = TITULOS[tipo];

  return (
    <div className="kaja-panel overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/40 p-0 shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 bg-slate-950/40 px-5 py-4">
        <div>
          <h2 className="text-lg font-bold text-white">Centro estadístico KAJA</h2>
          <p className="text-xs text-slate-400">
            Stock {formatNumber(productos.reduce((s, p) => s + toNumber(p.stock), 0))} · Valor {formatMoney(productos.reduce((s, p) => s + toNumber(p.precio) * toNumber(p.stock), 0))} · {productos.length} productos
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAuto((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
            auto
              ? 'border-kaja-blue bg-kaja-blue/20 text-kaja-blue shadow-[0_0_12px_rgba(56,189,248,0.25)]'
              : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-white hover:border-slate-600'
          }`}
        >
          <i className={`fa-solid ${auto ? 'fa-pause text-kaja-blue' : 'fa-play text-slate-400'} text-[10px]`} aria-hidden="true" />
          <span>{auto ? 'Rotación activa' : 'Auto rotar'}</span>
        </button>
      </div>

      <div className="border-b border-slate-800/80 bg-slate-950/30 px-5 py-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          {TIPOS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setAuto(false);
                setTipo(t);
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition-all ${
                tipo === t
                  ? 'bg-kaja-yellow text-kaja-bg font-bold shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5">
        <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-white">{info.titulo}</h3>
              <p className="text-[11px] text-slate-400">{info.desc}</p>
            </div>
            <span className="rounded-md border border-kaja-blue/30 bg-kaja-blue/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-kaja-blue">
              {info.tag}
            </span>
          </div>

          {sinDatos && tipo !== 'caja' ? (
            <EmptyState title="Sin datos para graficar" description="Registra ventas y productos para ver el analisis." />
          ) : tipo === 'caja' ? (
            <BoxPlot values={boxplot} />
          ) : (
            <button type="button" onClick={onOpenSales} className="block h-[320px] w-full cursor-pointer">
              <canvas ref={canvasRef} />
            </button>
          )}

          <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-800">
            <div
              key={`${tipo}-${auto}`}
              className="h-full bg-kaja-blue"
              style={auto ? { animation: 'kajaProgress 6s linear' } : { width: '100%', opacity: 0.25 }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function BoxPlot({ values }: { values: { min: number; q1: number; mediana: number; q3: number; max: number } | null }) {
  if (!values) return <EmptyState title="Sin inventario suficiente" />;
  const max = values.max || 1;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;

  return (
    <div className="py-10">
      <div className="relative mx-auto h-16 max-w-xl">
        <div className="absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 bg-slate-600" />
        <div
          className="absolute top-1/2 h-8 -translate-y-1/2 rounded-kaja border-2 border-kaja-blue bg-kaja-blue/20"
          style={{ left: pct(values.q1), width: `calc(${pct(values.q3)} - ${pct(values.q1)})` }}
        />
        <div
          className="absolute top-1/2 h-12 w-0.5 -translate-y-1/2 bg-kaja-yellow"
          style={{ left: pct(values.mediana) }}
        />
        <div className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-slate-500" style={{ left: '0%' }} />
        <div className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-slate-500" style={{ left: '100%' }} />
      </div>
      <div className="mt-4 grid grid-cols-5 gap-2 text-center text-[11px] text-slate-400">
        <span>Min<br /><b className="text-white">{formatNumber(values.min)}</b></span>
        <span>Q1<br /><b className="text-white">{formatNumber(values.q1)}</b></span>
        <span>Mediana<br /><b className="text-white">{formatNumber(values.mediana)}</b></span>
        <span>Q3<br /><b className="text-white">{formatNumber(values.q3)}</b></span>
        <span>Max<br /><b className="text-white">{formatNumber(values.max)}</b></span>
      </div>
    </div>
  );
}
