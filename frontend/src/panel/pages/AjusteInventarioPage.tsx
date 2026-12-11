import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { MovimientoInventario } from '../../lib/types';
import { formatDateTime, formatNumber, toNumber } from '../../lib/format';
import { useProducts } from '../hooks/useInventario';
import { useAuth } from '../store/auth';
import { Button, Card, Select, Spinner, useToast } from '../components/ui';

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

  /* Cambiar de empresa resetea el producto seleccionado. */
  useEffect(() => { setProductoId(''); }, [eid]);
  const productos = useMemo(() => productosQuery.data || [], [productosQuery.data]);

  const [productoId, setProductoId] = useState<number | ''>('');
  const [tipo, setTipo] = useState<'AUMENTAR' | 'DESCONTAR'>('AUMENTAR');
  const [cantidad, setCantidad] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);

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

  const aplicar = async () => {
    if (!puede) { toast.warn('Sin permiso INVENTARIO_AJUSTAR'); return; }
    if (productoId === '' || !producto) { toast.warn('Selecciona un producto'); return; }
    if (cantidadNum < 1) { toast.warn('La cantidad debe ser al menos 1'); return; }
    if (tipo === 'DESCONTAR' && stockResultante < 0) { toast.warn(`Stock insuficiente: hay ${stockActual}`); return; }

    const delta = tipo === 'AUMENTAR' ? cantidadNum : -cantidadNum;
    setEnviando(true);
    try {
      const r = await api.inventario.ajuste(Number(productoId), delta, motivo || undefined, eid);
      toast.ok(r.mensaje || 'Ajuste aplicado');
      setCantidad('1'); setMotivo('');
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
        <p className="text-sm text-slate-400">Aumentar o descontar unidades de un producto específico. Queda registrado como movimiento <b>AJUSTE</b>.</p>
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
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Producto</span>
            <Select value={productoId === '' ? '' : String(productoId)} onChange={(e) => setProductoId(e.target.value === '' ? '' : Number(e.target.value))}>
              <option value="">— selecciona —</option>
              {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.codigo}) · stock {toNumber(p.stock)}</option>)}
            </Select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Tipo</span>
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as 'AUMENTAR' | 'DESCONTAR')}>
              <option value="AUMENTAR">Aumentar stock</option>
              <option value="DESCONTAR">Descontar stock</option>
            </Select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Cantidad</span>
            <input type="number" min={1} step={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)}
              className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
          </label>

          <label className="block space-y-1.5 sm:col-span-2">
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">Motivo (opcional)</span>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. merma, conteo físico, corrección…"
              className="h-11 w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 text-white" />
          </label>
        </div>

        {producto ? (
          <div className="mt-3 rounded border border-slate-700 px-3 py-2 text-sm">
            Stock actual: <b className="text-white">{formatNumber(stockActual)}</b> → resultante:{' '}
            <b className={stockResultante < 0 ? 'text-red-300' : 'text-emerald-300'}>{formatNumber(stockResultante)}</b>
          </div>
        ) : null}

        <div className="mt-3">
          <Button variant="gold" loading={enviando} disabled={!productoId} onClick={() => void aplicar()}>Aplicar ajuste</Button>
        </div>
      </Card>

      {producto ? (
        <Card>
          <h3 className="mb-3 text-base font-semibold text-white">Kardex · {producto.nombre}</h3>
          {kardexQuery.isLoading ? <Spinner /> : movimientos.length === 0 ? (
            <p className="text-sm text-slate-500">Sin movimientos.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase tracking-[0.08em] text-slate-400"><th className="py-1">Fecha</th><th>Tipo</th><th>Cant.</th><th>Ref.</th></tr></thead>
                <tbody>
                  {movimientos.slice(0, 50).map((m) => (
                    <tr key={m.id} className="border-t border-slate-800">
                      <td className="py-1">{formatDateTime(m.fecha_creacion)}</td>
                      <td>{m.tipo}</td>
                      <td>{m.cantidad}</td>
                      <td className="text-slate-400">{m.referencia || '—'}</td>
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
