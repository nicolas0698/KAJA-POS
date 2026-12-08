import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { CierreCaja } from '../../lib/types';

/* =========================================================================
   HOOKS DE CIERRE DE CAJA
   - `useUltimoCierre`: Último CIERRE real (GET /caja?limit=1&tipo=CIERRE).
     Es la fuente de verdad del badge "Último cierre" y del periodo ABIERTO
     (desde `periodo_hasta` hasta ahora). Antes esto vivía en
     sessionStorage['kajaJornadaDesde'] y se perdía al cambiar de pestaña.
   - `useCierreCaja`: cerrar el periodo abierto (POST /caja) invalidando el
     historial y el dashboard.
   ========================================================================= */

export function useUltimoCierre() {
  return useQuery({
    queryKey: ['caja', 'ultimo-cierre'],
    queryFn: async () => {
      const r = await api.caja.ultimoCierre();
      const filas = (r.data || []) as unknown as CierreCaja[];
      return filas.length ? filas[0] : null;
    },
    staleTime: 15_000,
    retry: 1
  });
}

/* Cerrar caja. Lanza el error del backend (409: sin ventas o periodo ya
   cerrado) para que la pantalla lo muestre tal cual. */
export function useCierreCaja() {
  const queryClient = useQueryClient();
  return useCallback(async (notas?: string) => {
    const r = await api.caja.cierre(notas);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['caja'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['resumen-dia'] })
    ]);
    return r;
  }, [queryClient]);
}

/* Timestamp legible del último cierre (`periodo_hasta`, si no `fecha_creacion`). */
export function fechaUltimoCierre(cierre: CierreCaja | null | undefined): string | null {
  const bruto = cierre?.periodo_hasta || cierre?.fecha_creacion || null;
  return bruto ? String(bruto) : null;
}
