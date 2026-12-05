import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

/* Hooks compartidos de inventario.
   Centralizan las query keys para que cualquier mutación pueda invalidarlas
   y mantener sincronizados inventario, dashboard y reportes. */

export function useProducts(enabled = true, empresaId?: number | string | null) {
  return useQuery({
    /* empresa_id en la queryKey: cambiar de empresa recarga el inventario. */
    queryKey: ['products', 'all', empresaId ?? null],
    queryFn: () => api.productos.todos(empresaId ?? undefined),
    enabled,
    staleTime: 15_000,
    retry: 1
  });
}

export function useCategories(enabled = true, empresaId?: number | string | null) {
  return useQuery({
    queryKey: ['categories', 'active', empresaId ?? null],
    queryFn: () => api.categorias.listar(1, empresaId ?? undefined),
    enabled,
    staleTime: 30_000,
    retry: 1
  });
}
