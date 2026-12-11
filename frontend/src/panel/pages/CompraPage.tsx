import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { FacturaCompra, FacturaCompraImpacto, Producto } from '../../lib/types';
import { formatMoney, toNumber } from '../../lib/format';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Button, Card, Modal, useToast } from '../components/ui';

interface LineaCompra {
  producto_id: number;
  nombre: string;
  cantidad: number;
  precio_compra: number;
}

function fechaCorta(valor: unknown): string {
  const s = String(valor ?? '').trim();
  if (!s) return ' - ';
  return s.slice(0, 10);
}

/* Detalle completo de una factura de compra (se reutiliza al registrarla y al
   verla desde el historial). `impacto` solo existe en la respuesta del POST:
   stock/costo antes -> después de cada producto. */
function DetalleFacturaCompra({
  factura,
  impacto,
  mostrarImpacto = false
}: {
  factura: FacturaCompra;
  impacto?: FacturaCompraImpacto[];
  mostrarImpacto?: boolean;
}) {
  const detalles = factura.detalles || [];
  const unidades = detalles.reduce((s, d) => s + (Number(d.cantidad) || 0), 0);

  return (
    <div className="space-y-4 text-sm">
      <div className="grid gap-2 sm:grid-cols-2">
        <div><span className="text-slate-400">Proveedor:</span> <b>{factura.proveedor || ' - '}</b></div>
        <div><span className="text-slate-400">N° factura:</span> <b>{factura.numero_factura || ' - '}</b></div>
        <div><span className="text-slate-400">Fecha compra:</span> <b>{fechaCorta(factura.fecha_compra)}</b></div>
        <div><span className="text-slate-400">Fecha registro:</span> <b>{fechaCorta(factura.fecha_creacion)}</b></div>
        <div><span className="text-slate-400">Subtotal:</span> <b>{formatMoney(Number(factura.subtotal || 0))}</b></div>
        <div><span className="text-slate-400">IVA:</span> <b>{formatMoney(Number(factura.iva || 0))}</b></div>
        <div><span className="text-slate-400">Total:</span> <b>{formatMoney(Number(factura.total || 0))}</b></div>
        <div><span className="text-slate-400">Unidades:</span> <b>{unidades || factura.unidades || 0}</b></div>
        <div className="sm:col-span-2"><span className="text-slate-400">Notas:</span> <b>{factura.notas || ' - '}</b></div>
      </div>

      <div>
        <h4 className="mb-2 font-semibold text-white">Qué se compró</h4>
        <div className="overflow-x-auto rounded border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/95 text-slate-300">
              <tr>
                <th className="px-2 py-2">Producto</th>
                <th className="px-2 py-2">Código</th>
                <th className="px-2 py-2 text-right">Cantidad</th>
                <th className="px-2 py-2 text-right">Precio compra</th>
                <th className="px-2 py-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {detalles.map((d) => (
                <tr key={d.id} className="border-t border-slate-800">
                  <td className="px-2 py-2 text-white">{d.nombre_producto}{d.producto_id == null ? <span className="text-slate-500"> (histórico)</span> : null}</td>
                  <td className="px-2 py-2">{d.codigo}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{d.cantidad}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(Number(d.precio_compra || 0))}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(Number(d.subtotal || 0))}</td>
                </tr>
              ))}
              {detalles.length ? (
                <tr className="border-t border-slate-700 bg-slate-900/50 font-semibold text-white">
                  <td className="px-2 py-2" colSpan={2}>Total</td>
                  <td className="px-2 py-2 text-right tabular-nums">{unidades}</td>
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(Number(factura.total || 0))}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {detalles.length === 0 ? <p className="mt-2 text-slate-500">Sin detalle registrado.</p> : null}
      </div>

      {mostrarImpacto && impacto?.length ? (
        <div>
          <h4 className="mb-2 font-semibold text-white">Impacto en inventario</h4>
          <div className="overflow-x-auto rounded border border-emerald-500/30 bg-emerald-500/5">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/95 text-slate-300">
                <tr>
                  <th className="px-2 py-2">Producto</th>
                  <th className="px-2 py-2 text-right">Cantidad</th>
                  <th className="px-2 py-2 text-right">Stock</th>
                  <th className="px-2 py-2 text-right">Costo unitario</th>
                </tr>
              </thead>
              <tbody>
                {impacto.map((i, idx) => (
                  <tr key={`${i.producto_id}-${idx}`} className="border-t border-slate-800">
                    <td className="px-2 py-2 text-white">{i.nombre}</td>
                    <td className="px-2 py-2 text-right tabular-nums">+{i.cantidad}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {i.stock_antes} <span className="text-emerald-300">{'->'} {i.stock_despues}</span>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatMoney(i.costo_antes)} <span className="text-emerald-300">{'->'} {formatMoney(i.costo_despues)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <p className="text-xs text-slate-400">
        Inventario: al registrar la factura, cada cantidad aumenta `stock` de la empresa y se registra movimiento `ENTRADA` referencia `COMPRA {factura.numero_factura || ''}`. No se toca precio de venta.
      </p>
    </div>
  );
}

export function CompraPage() {
  const { empresa, isGuest, role, isDeveloper, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const rol = String(role || '').toUpperCase();
  const esAdmin = !isGuest && (isDeveloper || rol === 'ADMINISTRADOR');
  const puedeCrearCompra = esAdmin;
  const puedeVerCompras = !isGuest && (can('COMPRA_VER') || esAdmin);

  /* DESARROLLADOR TOTAL: factura de compra en otra empresa (empresa_id). */
  const [empresaSel, setEmpresaSel] = useState<number | null>(null);
  const empresasQuery = useQuery({
    queryKey: ['empresas', 'lista'],
    queryFn: api.empresas.listar,
    enabled: isDeveloper && !isGuest,
    staleTime: 60_000,
    retry: 1
  });
  const empresas = empresasQuery.data || [];
  const empresaPropia = empresa?.id != null ? Number(empresa.id) : null;
  const eid = isDeveloper ? (empresaSel ?? empresaPropia ?? undefined) : undefined;
  const productosQuery = useProducts(puedeCrearCompra && !isGuest, eid);
  const productos = useMemo(() => productosQuery.data || [], [productosQuery.data]);

  const [proveedor, setProveedor] = useState('');
  const [numero, setNumero] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [notas, setNotas] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [lineas, setLineas] = useState<LineaCompra[]>([]);
  const [enviando, setEnviando] = useState(false);

  /* Factura recien creada: se muestra al instante (con impacto de stock). */
  const [facturaCreada, setFacturaCreada] = useState<(FacturaCompra & { impacto?: FacturaCompraImpacto[] }) | null>(null);

  const comprasQuery = useQuery({
    queryKey: ['compras', eid ?? null],
    queryFn: () => api.compras.listar(eid),
    enabled: puedeVerCompras && !isGuest,
    staleTime: 10_000
  });
  const compras = comprasQuery.data?.data || [];

  /* Ver qué se compró: GET /api/compras/:id devuelve factura + factura_compra_detalles. */
  const [compraSeleccionadaId, setCompraSeleccionadaId] = useState<number | null>(null);
  const compraDetalleQuery = useQuery({
    queryKey: ['compras', 'detalle', compraSeleccionadaId ?? null, eid ?? null],
    queryFn: () => api.compras.obtener(compraSeleccionadaId as number, eid),
    enabled: compraSeleccionadaId != null && puedeVerCompras && !isGuest
  });
  const compraDetalle = compraDetalleQuery.data;

  const productosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = q ? productos.filter((p) => p.nombre.toLowerCase().includes(q) || (p.codigo || '').toLowerCase().includes(q)) : productos;
    return lista.slice(0, 30);
  }, [productos, busqueda]);

  const total = lineas.reduce((s, l) => s + l.precio_compra * l.cantidad, 0);
  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0);

  const agregar = (p: Producto) => {
    const id = Number(p.id);
    setLineas((prev) => {
      const ex = prev.find((l) => l.producto_id === id);
      if (ex) return prev.map((l) => (l.producto_id === id ? { ...l, cantidad: l.cantidad + 1 } : l));
      return [...prev, { producto_id: id, nombre: p.nombre, cantidad: 1, precio_compra: toNumber(p.precio_compra) }];
    });
  };

  const cambiar = (id: number, campo: 'cantidad' | 'precio_compra', valor: number) =>
    setLineas((prev) => prev.map((l) => (l.producto_id === id ? { ...l, [campo]: campo === 'cantidad' ? Math.max(1, Math.trunc(valor || 1)) : Math.max(0, valor || 0) } : l)));
  const quitar = (id: number) => setLineas((prev) => prev.filter((l) => l.producto_id !== id));

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['productos'] });
    queryClient.invalidateQueries({ queryKey: ['inventario'] });
    queryClient.invalidateQueries({ queryKey: ['movimientos'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['reportes'] });
    queryClient.invalidateQueries({ queryKey: ['reporte'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['compras'] });
    queryClient.invalidateQueries({ queryKey: ['notificaciones'] });
  };

  const registrar = async () => {
    if (!puedeCrearCompra) { toast.warn('Solo un administrador puede generar una factura de compra'); return; }
    if (lineas.length === 0) { toast.warn('Agrega al menos un producto'); return; }
    setEnviando(true);
    try {
      const r = await api.compras.crear({
        proveedor: proveedor || undefined,
        numero_factura: numero || undefined,
        fecha_compra: fecha || undefined,
        notas: notas || undefined,
        items: lineas.map((l) => ({ producto_id: l.producto_id, cantidad: l.cantidad, precio_compra: l.precio_compra })),
        empresa_id: eid ?? undefined
      });
      toast.ok(r.mensaje || 'Factura de compra registrada');
      setLineas([]); setProveedor(''); setNumero(''); setNotas('');
      invalidar();
      /* Abrir el detalle de la factura recien creada con el impacto en stock. */
      if (r.data?.id) setFacturaCreada(r.data);
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo registrar la factura de compra'); }
    finally { setEnviando(false); }
  };

  if (!puedeVerCompras) return <div className="kaja-panel p-6 text-sm text-red-200">No tienes permiso para ver facturas de compra.</div>;

  return (
    <div className="space-y-5 pb-24">
      <div>
        <h1 className="text-2xl font-semibold text-white">Factura de compra</h1>
        <p className="text-sm text-slate-400">
          {puedeCrearCompra
            ? <>Administrador registra factura de proveedor: <b>aumenta inventario</b>, actualiza precio de compra y <b>notifica al cajero</b>.</>
            : <>Cajero puede <b>visualizar</b> la factura, <b>qué se compró</b> y el <b>aumento de inventario</b>. Solo administrador registra facturas de compra.</>}
        </p>
        {isDeveloper ? (
          <label className="mt-2 block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-kaja-yellow/80">Empresa</span>
            <select
              value={eid ?? ''}
              onChange={(e) => setEmpresaSel(e.target.value ? Number(e.target.value) : null)}
              className="h-9 rounded-kaja border border-slate-600/70 bg-slate-950/60 px-2 text-sm text-white"
            >
              {empresaPropia != null ? <option value={empresaPropia}>{empresa?.nombre || 'Empresa propia'} (propia)</option> : null}
              {empresas.filter((emp) => Number(emp.id) !== empresaPropia).map((emp) => (
                <option key={emp.id} value={Number(emp.id)}>{emp.nombre || `Empresa ${emp.id}`}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {puedeCrearCompra ? (
        <>
          <Card>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Proveedor</span>
                <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
              <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">N° factura proveedor</span>
                <input value={numero} onChange={(e) => setNumero(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
              <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Fecha</span>
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
              <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Notas</span>
                <input value={notas} onChange={(e) => setNotas(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <Card>
              <h3 className="mb-3 text-base font-semibold text-white">Productos</h3>
              <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar..." className="mb-3 h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white" />
              <div className="max-h-[40vh] space-y-1 overflow-y-auto">
                {productosFiltrados.map((p) => (
                  <button key={p.id} type="button" onClick={() => agregar(p)} className="flex w-full items-center justify-between gap-2 rounded border border-slate-700/60 px-3 py-2 text-left text-sm hover:border-kaja-blue/60">
                    <span className="min-w-0">
                      <span className="block truncate">{p.nombre}</span>
                      <span className="block text-[10px] text-slate-500">stock {Number(p.stock)}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">costo {formatMoney(p.precio_compra)}</span>
                  </button>
                ))}
              </div>
            </Card>

            <Card>
              <h3 className="mb-3 text-base font-semibold text-white">Ítems de la compra</h3>
              {lineas.length === 0 ? <p className="text-sm text-slate-500">Sin ítems.</p> : (
                <ul className="space-y-2">
                  {lineas.map((l) => (
                    <li key={l.producto_id} className="rounded border border-slate-700/60 px-3 py-2">
                      <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold text-white">{l.nombre}</span>
                        <button type="button" onClick={() => quitar(l.producto_id)} className="text-red-300">âœ•</button></div>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <span className="text-slate-400">Cant.</span>
                        <input type="number" min={1} value={l.cantidad} onChange={(e) => cambiar(l.producto_id, 'cantidad', Number(e.target.value))} className="h-7 w-16 rounded border border-slate-600 bg-slate-950 px-1 text-center text-white" />
                        <span className="ml-auto flex items-center gap-1 text-slate-400">$ costo
                          <input type="number" min={0} value={l.precio_compra} onChange={(e) => cambiar(l.producto_id, 'precio_compra', Number(e.target.value))} className="h-7 w-20 rounded border border-slate-600 bg-slate-950 px-1 text-right text-white" /></span>
                      </div>
                      <div className="mt-1 text-right text-[11px] text-slate-400">
                        Subtotal: <b className="text-slate-200">{formatMoney(l.precio_compra * l.cantidad)}</b>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2 text-xs text-slate-400">
                <span>{lineas.length} línea(s) - {unidades} unidad(es)</span>
                <span>Total <b className="text-sm text-white">{formatMoney(total)}</b></span>
              </div>
              <div className="mt-3"><Button variant="gold" loading={enviando} disabled={lineas.length === 0} onClick={() => void registrar()}>Registrar factura de compra</Button></div>
            </Card>
          </div>
        </>
      ) : null}

      {/* Historial + detalle qué se compró */}
      <Card className="pb-6">
        <h3 className="mb-3 text-base font-semibold text-white">Facturas de compra recientes</h3>
        <div className="max-h-[34vh] overflow-y-auto text-sm">
          {compras.map((c) => {
            const unidadesFactura = Number(c.unidades) || 0;
            const lineasFactura = Number(c.lineas) || 0;
            return (
              <div key={String(c.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 py-2">
                <div className="min-w-0">
                  <div className="truncate text-white">
                    <b>{c.proveedor || 'Sin proveedor'}</b>
                    {c.numero_factura ? <span className="text-slate-400"> - {c.numero_factura}</span> : null}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {fechaCorta(c.fecha_compra || c.fecha_creacion)}
                    {unidadesFactura ? ` - ${unidadesFactura} und` : ''}
                    {lineasFactura ? ` - ${lineasFactura} línea(s)` : ''}
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-kaja-yellow">{formatMoney(Number(c.total || 0))}</span>
                  <Button size="sm" variant="secondary" className="relative z-50" onClick={() => setCompraSeleccionadaId(Number(c.id))}>Ver</Button>
                </span>
              </div>
            );
          })}
          {compras.length === 0 ? <p className="text-sm text-slate-500">Sin facturas de compra.</p> : null}
        </div>
      </Card>

      {/* Confirmacion inmediata tras registrar: factura + impacto en stock. */}
      <Modal open={facturaCreada != null} title="Factura de compra registrada" onClose={() => setFacturaCreada(null)} size="lg">
        {facturaCreada ? (
          <div className="space-y-4">
            <div className="rounded-kaja border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
              <i className="fa-solid fa-circle-check mr-2" aria-hidden="true" />
              Inventario actualizado. Revisa el impacto por producto.
            </div>
            <DetalleFacturaCompra factura={facturaCreada} impacto={facturaCreada.impacto} mostrarImpacto />
          </div>
        ) : null}
      </Modal>

      {/* Detalle desde el historial. */}
      <Modal open={compraSeleccionadaId != null} title="Factura de compra" onClose={() => setCompraSeleccionadaId(null)} size="lg">
        {compraDetalleQuery.isLoading ? <p className="text-sm text-slate-400">Cargando factura...</p> : null}
        {compraDetalleQuery.isError ? <p className="text-sm text-red-200">No se pudo cargar la factura de compra.</p> : null}
        {compraDetalle ? <DetalleFacturaCompra factura={compraDetalle} /> : null}
      </Modal>
    </div>
  );
}


