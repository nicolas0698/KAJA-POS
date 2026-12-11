import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Categoria, Empresa, Producto, Usuario } from '../../lib/types';
import { formatDate, formatMoney, toNumber } from '../../lib/format';
import { Badge, Modal, Spinner } from './ui';

/* =========================================================================
   OJITO DE EMPRESA  -  SOLO DESARROLLADOR.
   Vista de solo lectura de una empresa: datos + USUARIOS + LO QUE TIENE
   (inventario/categorias). Reutiliza `empresa_id` (backend `empresaObjetivo`
   solo lo honra para DESARROLLADOR/DEVELOPER). No modifica nada.
   ========================================================================= */
export function EmpresaDetalleModal({
  empresa,
  open,
  onClose,
  isDeveloper
}: {
  empresa: Empresa | null;
  open: boolean;
  onClose: () => void;
  isDeveloper: boolean;
}) {
  const empresaId = empresa?.id != null ? Number(empresa.id) : null;
  const habilitado = open && isDeveloper && empresaId != null;

  const usuariosQuery = useQuery({
    queryKey: ['empresa-ojito', 'usuarios', empresaId],
    queryFn: () => api.usuarios.listar({ empresa_id: empresaId ?? undefined, page: 1, pageSize: 100 }),
    enabled: habilitado,
    staleTime: 10_000
  });

  const productosQuery = useQuery({
    queryKey: ['empresa-ojito', 'productos', empresaId],
    queryFn: () => api.productos.todos(empresaId ?? undefined),
    enabled: habilitado,
    staleTime: 10_000
  });

  const categoriasQuery = useQuery({
    queryKey: ['empresa-ojito', 'categorias', empresaId],
    queryFn: () => api.categorias.listar(1, empresaId ?? undefined),
    enabled: habilitado,
    staleTime: 30_000
  });

  if (!isDeveloper) return null;

  const usuarios: Usuario[] = usuariosQuery.data?.data || [];
  const productos: Producto[] = productosQuery.data || [];
  const categorias: Categoria[] = categoriasQuery.data || [];

  const plan = String(empresa?.plan || 'FREE').toUpperCase();
  const activa = Number(empresa?.activo ?? 1) === 1;

  const totalUsuarios = usuariosQuery.data?.meta?.total ?? usuarios.length;
  const productosActivos = productos.filter((p) => Number(p.activo ?? 1) === 1).length;
  const stockTotal = productos.reduce((s, p) => s + toNumber(p.stock), 0);
  const stockBajo = productos.filter((p) => Number(p.activo ?? 1) === 1 && toNumber(p.stock) <= 10).length;
  const valorInventario = productos.reduce((s, p) => s + toNumber(p.precio) * toNumber(p.stock), 0);
  const topProductos = productos.slice(0, 8);

  return (
    <Modal open={open} onClose={onClose} size="lg" title={`Empresa - ${empresa?.nombre || ''}`}>
      <div className="space-y-4 text-sm">
        {/* DATOS DE LA EMPRESA */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={plan === 'PRO' ? 'gold' : 'slate'}>{plan}</Badge>
          <Badge tone={activa ? 'green' : 'red'}>{activa ? 'Activa' : 'Inactiva'}</Badge>
          <span className="font-mono text-xs text-slate-400">NIT {empresa?.nit || ' - '}</span>
          <span className="text-xs text-slate-400">Límite usuarios: {empresa?.limite_usuarios ?? ' - '}</span>
          <span className="text-xs text-slate-400">Vence: {empresa?.plan_vence ? formatDate(empresa.plan_vence) : 'Sin vencimiento'}</span>
        </div>

        {/* USUARIOS */}
        <section className="rounded-kaja border border-slate-800 bg-slate-950/40 p-3">
          <h3 className="mb-2 flex items-center justify-between gap-2 text-sm font-bold text-white">
            <span className="flex items-center gap-2"><i className="fa-solid fa-users text-kaja-blue" aria-hidden="true" /> Usuarios</span>
            <Badge tone="slate">{totalUsuarios}</Badge>
          </h3>
          {usuariosQuery.isLoading ? (
            <div className="flex items-center gap-2 py-3 text-slate-400"><Spinner className="h-4 w-4" /> Cargando usuarios...</div>
          ) : usuariosQuery.isError ? (
            <p className="py-2 text-red-300">No se pudieron cargar los usuarios.</p>
          ) : usuarios.length === 0 ? (
            <p className="py-2 text-slate-500">Esta empresa no tiene usuarios.</p>
          ) : (
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {usuarios.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1.5">
                  <span className="min-w-0">
                    <strong className="block truncate text-slate-100">{u.nombre || u.usuario}</strong>
                    <small className="block truncate text-xs text-slate-400">{u.usuario}{u.email ? ` - ${u.email}` : ''}</small>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Badge tone="slate">{String(u.rol || '').toUpperCase()}</Badge>
                    <Badge tone={Number(u.activo) === 1 ? 'green' : 'red'}>{Number(u.activo) === 1 ? 'Activo' : 'Inactivo'}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* LO QUE TIENE (INVENTARIO) */}
        <section className="rounded-kaja border border-slate-800 bg-slate-950/40 p-3">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-white">
            <i className="fa-solid fa-boxes-stacked text-kaja-blue" aria-hidden="true" /> Inventario
          </h3>
          {productosQuery.isLoading ? (
            <div className="flex items-center gap-2 py-3 text-slate-400"><Spinner className="h-4 w-4" /> Cargando inventario...</div>
          ) : productosQuery.isError ? (
            <p className="py-2 text-red-300">No se pudo cargar el inventario.</p>
          ) : (
            <>
              <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded border border-slate-800 px-2 py-1.5"><span className="block text-[10px] uppercase text-slate-500">Productos</span><b className="text-slate-100">{productos.length}</b></div>
                <div className="rounded border border-slate-800 px-2 py-1.5"><span className="block text-[10px] uppercase text-slate-500">Activos</span><b className="text-slate-100">{productosActivos}</b></div>
                <div className="rounded border border-slate-800 px-2 py-1.5"><span className="block text-[10px] uppercase text-slate-500">Stock total</span><b className="text-slate-100">{stockTotal}</b>{stockBajo ? <small className="block text-amber-300">{stockBajo} con stock bajo</small> : null}</div>
                <div className="rounded border border-slate-800 px-2 py-1.5"><span className="block text-[10px] uppercase text-slate-500">Valor inventario</span><b className="text-slate-100">{formatMoney(valorInventario)}</b></div>
              </div>
              <p className="mb-1 text-xs text-slate-400">Categorías: {categorias.length}{categorias.length ? ` (${categorias.slice(0, 6).map((c) => c.nombre).join(', ')}${categorias.length > 6 ? '...' : ''})` : ''}</p>
              {topProductos.length === 0 ? (
                <p className="py-2 text-slate-500">Sin productos.</p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {topProductos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1.5">
                      <span className="min-w-0">
                        <strong className="block truncate text-slate-100">{p.nombre}</strong>
                        <small className="block truncate text-xs text-slate-400">{p.codigo || 'sin código'}{p.categoria ? ` - ${p.categoria}` : ''}</small>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-xs">
                        <span className="text-slate-300">Stock {toNumber(p.stock)}</span>
                        <span className="font-mono text-kaja-yellow">{formatMoney(p.precio)}</span>
                        <Badge tone={Number(p.activo ?? 1) === 1 ? 'green' : 'slate'}>{Number(p.activo ?? 1) === 1 ? 'Activo' : 'Inactivo'}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}
