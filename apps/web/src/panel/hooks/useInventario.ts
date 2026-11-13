import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

/* Hooks compartidos de inventario.
   Centralizan las query keys para que cualquier mutación pueda invalidarlas
   y mantener sincronizados inventario, dashboard y reportes. */

export function useProducts(enabled = true) {
  return useQuery({
    queryKey: ['products', 'all'],
    queryFn: api.productos.todos,
    enabled,
    staleTime: 15_000,
    retry: 1
  });
}

export function useCategories(enabled = true, soloActivas = true) {
  return useQuery({
    queryKey: ['categories', soloActivas ? 'active' : 'all'],
    queryFn: () => api.categorias.listar(soloActivas ? 1 : undefined),
    enabled,
    staleTime: 30_000,
    retry: 1
  });
}
