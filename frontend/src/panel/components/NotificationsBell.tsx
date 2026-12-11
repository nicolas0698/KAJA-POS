import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Notificacion } from '../../lib/types';
import { formatDateTime } from '../../lib/format';

/** Campana de notificaciones de la empresa (STOCK_BAJO, PLAN, etc.). */
export function NotificationsBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  // Tiempo real ligero: SSE envia una señal de "hay cambios" y refrescamos.
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const token = localStorage.getItem('token');
    const empresa = localStorage.getItem('empresaSession');
    let empresaId = '';
    try { empresaId = JSON.parse(empresa || '{}')?.id || ''; } catch { /* ignore */ }
    const fuente = new EventSource(`/api/notificaciones/stream${token ? `?token=${encodeURIComponent(token)}&empresa_id=${empresaId}` : ''}`);
    const alCambiar = () => queryClient.invalidateQueries({ queryKey: ['notificaciones'] });
    fuente.addEventListener('cambios', alCambiar);
    fuente.onmessage = alCambiar;
    return () => {
      fuente.removeEventListener('cambios', alCambiar);
      fuente.close();
    };
  }, [queryClient]);

  const count = useQuery({
    queryKey: ['notificaciones', 'count'],
    queryFn: api.notificaciones.contar,
    staleTime: 15_000,
    refetchInterval: 30_000
  });

  const listado = useQuery({
    queryKey: ['notificaciones', 'list'],
    queryFn: api.notificaciones.listar,
    enabled: open,
    staleTime: 15_000
  });

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['notificaciones'] });
  };

  const marcar = useMutation({
    mutationFn: (id: number) => api.notificaciones.marcarLeida(id),
    onSuccess: invalidar
  });

  const marcarTodas = useMutation({
    mutationFn: api.notificaciones.marcarTodas,
    onSuccess: invalidar
  });

  const eliminar = useMutation({
    mutationFn: (id: number) => api.notificaciones.eliminar(id),
    onSuccess: invalidar
  });

  const eliminarTodas = useMutation({
    mutationFn: api.notificaciones.eliminarTodas,
    onSuccess: invalidar
  });

  const total = Number(count.data?.total || 0);
  const items: Notificacion[] = listado.data?.data || [];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-md p-2 text-slate-300 hover:bg-white/5 hover:text-white"
        aria-label={`Notificaciones${total ? `, ${total} sin leer` : ''}`}
        aria-expanded={open}
      >
        <i className="fa-regular fa-bell" aria-hidden="true" />
        {total > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-kaja-yellow px-1 text-[9px] font-bold text-kaja-bg">
            {total > 9 ? '9+' : total}
          </span>
        ) : null}
      </button>

      {open ? createPortal(
        <div className="fixed right-4 top-16 z-[150] w-[min(90vw,340px)] overflow-hidden rounded-kaja border border-slate-700/60 bg-slate-950 shadow-kaja-soft" role="dialog" aria-label="Notificaciones">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-300">Notificaciones</span>
            <span className="flex items-center gap-3">
              {total > 0 ? (
                <button
                  type="button"
                  className="text-[11px] text-kaja-blue hover:underline"
                  onClick={() => marcarTodas.mutate()}
                >
                  Marcar leídas
                </button>
              ) : null}
              {items.length > 0 ? (
                <button
                  type="button"
                  className="text-[11px] text-red-300 hover:underline"
                  onClick={() => {
                    if (window.confirm('¿Borrar TODAS las notificaciones? Esta acción no se puede deshacer.')) {
                      eliminarTodas.mutate();
                    }
                  }}
                >
                  Borrar todas
                </button>
              ) : null}
            </span>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {listado.isLoading ? (
              <p className="px-4 py-4 text-xs text-slate-400">Cargando...</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-4 text-xs text-slate-400">No hay notificaciones.</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start gap-2 border-b border-slate-800/70 px-4 py-3 hover:bg-white/5 ${
                    item.leida ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => marcar.mutate(item.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block text-xs font-semibold text-white">{item.titulo}</span>
                    {item.mensaje ? <span className="mt-0.5 block text-[11px] text-slate-400">{item.mensaje}</span> : null}
                    <span className="mt-1 block text-[10px] text-slate-500">
                      {item.fecha_creacion ? formatDateTime(item.fecha_creacion) : item.tipo}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Borrar notificación ${item.titulo}`}
                    title="Borrar"
                    onClick={() => eliminar.mutate(item.id)}
                    className="shrink-0 rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-red-300"
                  >
                    <i className="fa-solid fa-trash text-[11px]" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>,
        document.body
      ) : null}
    </div>
  );
}
