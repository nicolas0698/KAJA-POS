import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { MovimientoInventario } from '../../lib/types';
import { formatDateTime, formatNumber, toNumber } from '../../lib/format';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Button, Card, Select, Spinner, useToast } from '../components/ui';

interface ItemAjuste {
  producto_id: number;
  nombre: string;
  codigo?: string;
  stockActual: number;
  tipo: 'AUMENTAR' | 'DESCONTAR';
  cantidad: number;
}

export function AjusteInventarioPage() {
  const { empresa, isGuest, isPrivileged, can, isDeveloper } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const puede = !isGuest && (isPrivileged || can('INVENTARIO_AJUSTAR'));

  /* DESARROLLADOR TOTAL: ajustar inventario de otra empresa (empresa_id). */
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

  /* Cambiar de empresa resetea selección/lista. */
  useEffect(() => { setProductoId(''); setItems([]); }, [eid]);

  const [productoId, setProductoId] = useState<number | ''>('');
  const [tipo, setTipo] = useState<'AUMENTAR' | 'DESCONTAR'>('AUMENTAR');
  const [cantidad, setCantidad] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [items, setItems] = useState<ItemAjuste[]>([]);

  const producto = productos.find((p) => Number(p.id) === Number(productoId));
  const stockActual = toNumber(producto?.stock);
  const cantidadNum = Math.max(1, Math.trunc(Number(cantidad || 1)));
  const stockResultante = tipo === 'AUMENTAR' ? stockActual + cantidadNum : stockActual - cantidadNum;

  const kardexQuery = useQuery({
    queryKey: ['products', 'movimientos', productoId, eid ?? null],
    queryFn: () => api.productos.movimientos(Number(productoId), eid),
    enabled: puede && productoId !== '',
    staleTime: 5_000
  });
  const movimientos: MovimientoInventario[] = kardexQuery.data?.data || [];

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['sales'] });
  };

  const agregarItem = () => {
    if (!productoId || !producto) { toast.warn('Selecciona un producto'); return; }
    if (cantidadNum < 1) { toast.warn('La cantidad debe ser al menos 1'); return; }
    if (tipo === 'DESCONTAR' && stockResultante < 0) { toast.warn(`Stock insuficiente: hay ${stockActual}`); return; }
    if (items.some((i) => i.producto_id === Number(productoId))) { toast.warn('Ese producto ya está en la lista. Quítalo para cambiarlo.'); return; }

    setItems((prev) => [...prev, {
      producto_id: Number(productoId),
      nombre: producto.nombre,
      codigo: producto.codigo || undefined,
      stockActual,
      tipo,
      cantidad: cantidadNum,
    }]);
    setProductoId('');
    setCantidad('1');
  };

  const quitarItem = (producto_id: number) => {
    setItems((prev) => prev.filter((i) => i.producto_id !== producto_id));
  };

  const aplicar = async () => {
    if (!puede) { toast.warn('Sin permiso INVENTARIO_AJUSTAR'); return; }
    if (items.length === 0) { toast.warn('Agrega al menos un producto a la lista'); return; }

    // Validación final contra stock actual cargado
    for (const item of items) {
      if (item.tipo === 'DESCONTAR') {
        const actual = toNumber(productos.find((p) => Number(p.id) === item.producto_id)?.stock ?? item.stockActual);
        if (actual - item.cantidad < 0) {
          toast.warn(`Stock insuficiente para ${item.nombre}: hay ${actual}`);
          return;
        }
      }
    }

    setEnviando(true);
    try {
      const r = await api.inventario.ajusteMasivo(
        items.map((i) => ({
          producto_id: i.producto_id,
          cantidad: i.cantidad,
          tipo: i.tipo,
        })),
        motivo || undefined,
        eid
      );
      toast.ok(r.mensaje || `Ajuste aplicado a ${items.length} producto(s)`);
      setItems([]);
      setCantidad('1');
      setMotivo('');
      invalidar();
      kardexQuery.refetch();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo ajustar el inventario'); }
    finally { setEnviando(false); }
  };

  if (!puede) return <div className="kaja-panel p-6 text-sm text-red-200">Sin permiso <b>INVENTARIO_AJUSTAR</b>.</div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-white">Ajuste de inventario</h1>
        <p className="text-sm text-slate-400">Aumenta o descuenta unidades de uno o varios productos en un solo ajuste. Cada cambio queda registrado como movimiento <b>AJUSTE</b>.</p>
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

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Producto</span>
            <Select value={productoId === '' ? '' : String(productoId)} onChange={(e) => setProductoId(e.target.value === '' ? '' : Number(e.target.value))}>
              <option value="">-- Selecciona un producto --</option>
              {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.codigo}) - stock {toNumber(p.stock)}</option>)}
            </Select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Tipo</span>
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as 'AUMENTAR' | 'DESCONTAR')}>
              <option value="AUMENTAR">Aumentar stock</option>
              <option value="DESCONTAR">Descontar stock</option>
            </Select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Cantidad</span>
            <input type="number" min={1} step={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)}
              className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
          </label>

          <label className="block space-y-1.5 sm:col-span-2">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">Motivo (opcional, aplica a todos)</span>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. merma, conteo físico, corrección..."
              className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
          </label>
        </div>

        {producto ? (
          <div className="mt-3 rounded border border-slate-700 px-3 py-2 text-sm">
            Stock actual: <b className="text-white">{formatNumber(stockActual)}</b>{' -> '}resultante:{' '}
            <b className={stockResultante < 0 ? 'text-red-300' : 'text-emerald-300'}>{formatNumber(stockResultante)}</b>
          </div>
        ) : null}

        <div className="mt-3">
          <Button variant="secondary" disabled={!productoId} onClick={agregarItem}>Agregar producto a la lista</Button>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">Productos a ajustar ({items.length})</h3>
          {items.length > 0 ? <Button variant="ghost" size="sm" onClick={() => setItems([])}>Limpiar lista</Button> : null}
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-slate-500">Agrega uno o varios productos para aplicar el ajuste en un solo paso.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/30">
            <table className="w-full text-sm">
              <thead className="bg-slate-900/95">
                <tr className="text-[11px] uppercase tracking-[0.12em] text-kaja-yellow/90">
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Producto</th>
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Tipo</th>
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-right font-semibold">Cantidad</th>
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-right font-semibold">Stock actual</th>
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-right font-semibold">Resultante</th>
                  <th className="border-b border-kaja-yellow/25 px-3 py-3 text-right font-semibold">Acción</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const resultante = item.tipo === 'AUMENTAR' ? item.stockActual + item.cantidad : item.stockActual - item.cantidad;
                  return (
                    <tr key={item.producto_id} className="border-t border-slate-800/70">
                      <td className="px-3 py-2 text-white">{item.nombre} <span className="text-slate-500">{item.codigo ? `(${item.codigo})` : ''}</span></td>
                      <td className="px-3 py-2">{item.tipo === 'AUMENTAR' ? <span className="text-emerald-300">Aumentar</span> : <span className="text-amber-300">Descontar</span>}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(item.cantidad)}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(item.stockActual)}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${resultante < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{formatNumber(resultante)}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" className="text-xs text-red-300 hover:text-red-200" onClick={() => quitarItem(item.producto_id)}>Quitar</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex items-center gap-3">
          <Button variant="gold" loading={enviando} disabled={items.length === 0} onClick={() => void aplicar()}>
            Aplicar ajuste ({items.length})
          </Button>
          {items.length > 0 ? <span className="text-xs text-slate-400">Se aplicará en una sola transacción.</span> : null}
        </div>
      </Card>

      {producto ? (
        <Card>
          <h3 className="mb-3 text-base font-semibold text-white">Kardex - {producto.nombre}</h3>
          {kardexQuery.isLoading ? <Spinner /> : movimientos.length === 0 ? (
            <p className="text-sm text-slate-500">Sin movimientos.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-900/95">
                  <tr className="text-[11px] uppercase tracking-[0.12em] text-kaja-yellow/90">
                    <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Fecha</th>
                    <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Tipo</th>
                    <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Cant.</th>
                    <th className="border-b border-kaja-yellow/25 px-3 py-3 text-left font-semibold">Ref.</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientos.slice(0, 50).map((m) => (
                    <tr key={m.id} className="border-t border-slate-800/70">
                      <td className="px-3 py-2">{formatDateTime(m.fecha_creacion)}</td>
                      <td className="px-3 py-2">{m.tipo}</td>
                      <td className="px-3 py-2">{m.cantidad}</td>
                      <td className="px-3 py-2 text-slate-400">{m.referencia || '?'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
