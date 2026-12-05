import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Producto } from '../../lib/types';
import { formatMoney, toNumber } from '../../lib/format';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Button, Card, useToast } from '../components/ui';

interface LineaCompra {
  producto_id: number;
  nombre: string;
  cantidad: number;
  precio_compra: number;
}

export function CompraPage() {
  const { empresa, isGuest, isPrivileged, role, isDeveloper } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const esAdmin = isPrivileged || String(role || '').toUpperCase() === 'ADMINISTRADOR';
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
  const productosQuery = useProducts(!isGuest, eid);
  const productos = useMemo(() => productosQuery.data || [], [productosQuery.data]);

  const [proveedor, setProveedor] = useState('');
  const [numero, setNumero] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [notas, setNotas] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [lineas, setLineas] = useState<LineaCompra[]>([]);
  const [enviando, setEnviando] = useState(false);

  const comprasQuery = useQuery({ queryKey: ['compras', eid ?? null], queryFn: () => api.compras.listar(eid), enabled: !isGuest, staleTime: 10_000 });

  const productosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = q ? productos.filter((p) => p.nombre.toLowerCase().includes(q) || (p.codigo || '').toLowerCase().includes(q)) : productos;
    return lista.slice(0, 30);
  }, [productos, busqueda]);

  const total = lineas.reduce((s, l) => s + l.precio_compra * l.cantidad, 0);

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
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['compras'] });
    queryClient.invalidateQueries({ queryKey: ['notificaciones'] });
  };

  const registrar = async () => {
    if (!esAdmin) { toast.warn('Solo un administrador puede generar una factura de compra'); return; }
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
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo registrar la factura de compra'); }
    finally { setEnviando(false); }
  };

  if (!esAdmin) return <div className="kaja-panel p-6 text-sm text-red-200">Solo un <b>ADMINISTRADOR</b> puede generar facturas de compra.</div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-white">Factura de compra</h1>
        <p className="text-sm text-slate-400">Agrega una factura de proveedor: <b>aumenta inventario</b>, actualiza precio de compra y <b>notifica al cajero</b>. Solo administrador.</p>
        {isDeveloper ? (
          <label className="mt-2 block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Empresa</span>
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

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Proveedor</span>
            <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
          <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-wide text-slate-400">N° factura proveedor</span>
            <input value={numero} onChange={(e) => setNumero(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
          <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Fecha</span>
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
          <label className="block space-y-1.5"><span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Notas</span>
            <input value={notas} onChange={(e) => setNotas(e.target.value)} className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" /></label>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card>
          <h3 className="mb-3 text-base font-semibold text-white">Productos</h3>
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar…" className="mb-3 h-10 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-sm text-white" />
          <div className="max-h-[40vh] space-y-1 overflow-y-auto">
            {productosFiltrados.map((p) => (
              <button key={p.id} type="button" onClick={() => agregar(p)} className="flex w-full items-center justify-between gap-2 rounded border border-slate-700/60 px-3 py-2 text-left text-sm hover:border-kaja-blue/60">
                <span className="truncate">{p.nombre}</span><span className="text-xs text-slate-400">costo {formatMoney(p.precio_compra)}</span>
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
                    <button type="button" onClick={() => quitar(l.producto_id)} className="text-red-300">✕</button></div>
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    <span className="text-slate-400">Cant.</span>
                    <input type="number" min={1} value={l.cantidad} onChange={(e) => cambiar(l.producto_id, 'cantidad', Number(e.target.value))} className="h-7 w-16 rounded border border-slate-600 bg-slate-950 px-1 text-center text-white" />
                    <span className="ml-auto flex items-center gap-1 text-slate-400">$ costo
                      <input type="number" min={0} value={l.precio_compra} onChange={(e) => cambiar(l.producto_id, 'precio_compra', Number(e.target.value))} className="h-7 w-20 rounded border border-slate-600 bg-slate-950 px-1 text-right text-white" /></span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex justify-between border-t border-slate-800 pt-2 text-sm font-bold text-white"><span>Total compra</span><span>{formatMoney(total)}</span></div>
          <div className="mt-3"><Button variant="gold" loading={enviando} disabled={lineas.length === 0} onClick={() => void registrar()}>Registrar factura de compra</Button></div>
        </Card>
      </div>

      {/* Historial */}
      <Card>
        <h3 className="mb-3 text-base font-semibold text-white">Facturas de compra recientes</h3>
        <div className="max-h-[30vh] overflow-y-auto text-sm">
          {((comprasQuery.data as { data?: Array<Record<string, unknown>> })?.data || []).map((c) => (
            <div key={String(c.id)} className="flex items-center justify-between border-t border-slate-800 py-1.5">
              <span className="truncate">{String(c.proveedor || '—')} · {String(c.numero_factura || '')}</span>
              <span className="text-slate-400">{formatMoney(Number(c.total || 0))}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
