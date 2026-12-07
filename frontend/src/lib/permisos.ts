/* =========================================================================
   CATÁLOGO DE PERMISOS KAJA
   Espejo exacto de `backend/db/migrations/0002_seed.sql` (21 permisos).
   El panel legacy no expone GET /permisos, así que el editor de roles usa
   este catálogo para pintar los checkboxes y envía los códigos canónicos
   que el backend ya conoce (`PUT /roles/:id` acepta códigos o nombres).
   ========================================================================= */

interface PermisoKaja {
  codigo: string;
  nombre: string;
  grupo: string;
}

export const PERMISOS_KAJA: PermisoKaja[] = [
  { codigo: 'EMPRESA_VER', nombre: 'Ver empresas', grupo: 'Empresas' },
  { codigo: 'EMPRESA_CREAR', nombre: 'Crear empresas', grupo: 'Empresas' },
  { codigo: 'EMPRESA_EDITAR', nombre: 'Editar empresas', grupo: 'Empresas' },

  { codigo: 'USUARIO_VER', nombre: 'Ver usuarios', grupo: 'Usuarios' },
  { codigo: 'USUARIO_CREAR', nombre: 'Crear usuarios', grupo: 'Usuarios' },
  { codigo: 'USUARIO_EDITAR', nombre: 'Editar usuarios', grupo: 'Usuarios' },
  { codigo: 'USUARIO_DESACTIVAR', nombre: 'Desactivar usuarios', grupo: 'Usuarios' },

  { codigo: 'CATEGORIA_VER', nombre: 'Ver categorías', grupo: 'Inventario' },
  { codigo: 'CATEGORIA_CREAR', nombre: 'Crear categorías', grupo: 'Inventario' },
  { codigo: 'CATEGORIA_EDITAR', nombre: 'Editar categorías', grupo: 'Inventario' },
  { codigo: 'CATEGORIA_DESACTIVAR', nombre: 'Desactivar categorías', grupo: 'Inventario' },
  { codigo: 'PRODUCTO_VER', nombre: 'Ver productos', grupo: 'Inventario' },
  { codigo: 'PRODUCTO_CREAR', nombre: 'Crear productos', grupo: 'Inventario' },
  { codigo: 'PRODUCTO_EDITAR', nombre: 'Editar productos', grupo: 'Inventario' },
  { codigo: 'PRODUCTO_DESACTIVAR', nombre: 'Desactivar productos', grupo: 'Inventario' },

  { codigo: 'VENTA_CREAR', nombre: 'Registrar ventas', grupo: 'Ventas' },
  { codigo: 'VENTA_VER', nombre: 'Ver ventas', grupo: 'Ventas' },
  { codigo: 'VENTA_ANULAR', nombre: 'Anular o eliminar ventas', grupo: 'Ventas' },
  { codigo: 'VENTA_DEVOLUCION', nombre: 'Registrar devoluciones y notas crédito', grupo: 'Ventas' },
  { codigo: 'PREVENTA_VER', nombre: 'Ver facturas de preventa por mesa', grupo: 'Ventas' },
  { codigo: 'PREVENTA_CREAR', nombre: 'Crear/editar facturas de preventa por mesa', grupo: 'Ventas' },
  { codigo: 'PREVENTA_CERRAR', nombre: 'Cerrar/cobrar facturas de preventa', grupo: 'Ventas' },
  { codigo: 'INVENTARIO_AJUSTAR', nombre: 'Ajustar inventario (aumentar o descontar stock)', grupo: 'Inventario' },
  { codigo: 'COMPRA_CREAR', nombre: 'Registrar factura de compra (solo admin)', grupo: 'Compras' },
  { codigo: 'COMPRA_VER', nombre: 'Ver facturas de compra', grupo: 'Compras' },

  { codigo: 'TURNO_GESTIONAR', nombre: 'Gestionar turnos', grupo: 'Turnos' },
  { codigo: 'REPORTE_VER', nombre: 'Ver reportes', grupo: 'Reportes' },
  { codigo: 'REPORTE_EXPORTAR', nombre: 'Exportar reportes', grupo: 'Reportes' }
];

export const GRUPOS_PERMISO = Array.from(new Set(PERMISOS_KAJA.map((permiso) => permiso.grupo)));

/** Roles que el panel legacy ofrece al crear/editar usuarios. */
export const ROLES_USUARIO = ['ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR'] as const;

/** Roles reservados a la plataforma: solo un desarrollador los asigna. */
const ROLES_PLATAFORMA = ['DESARROLLADOR', 'DEVELOPER'] as const;

export function esRolPlataforma(rol: string | null | undefined): boolean {
  return ROLES_PLATAFORMA.includes(String(rol || '').toUpperCase() as (typeof ROLES_PLATAFORMA)[number]);
}

export function nombrePermiso(codigo: string): string {
  return PERMISOS_KAJA.find((permiso) => permiso.codigo === codigo)?.nombre || codigo;
}
