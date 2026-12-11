/* Tipos del contrato de API.
   Los valores monetarios llegan como number o string segun el motor;
   se normalizan con Number() en los formateadores. */

export type Rol =
  | 'ADMINISTRADOR'
  | 'CAJERO'
  | 'INVENTARIO'
  | 'EDITOR'
  | 'DESARROLLADOR'
  | 'DEVELOPER'
  | 'INVITADO'
  | string;

interface EmpresaUsuario {
  id: number;
  usuario: string;
  nombre: string;
  rol: Rol;
}

export type ModulosEmpresa = Record<string, boolean> | null;

export interface Empresa {
  id: number;
  nombre: string;
  nit: string;
  activo?: number;
  plan?: 'FREE' | 'PRO';
  plan_vence?: string | null;
  limite_usuarios?: number;
  direccion?: string | null;
  telefono?: string | null;
  regimen?: string | null;
  resolucion?: string | null;
  prefijo?: string | null;
  iva_tasa?: number | string;
  modulos?: ModulosEmpresa;
  usuarios?: EmpresaUsuario[];
}

export interface MovimientoInventario {
  id: number;
  tipo: string;
  cantidad: number;
  referencia?: string | null;
  fecha_creacion?: string;
  usuario_id?: number;
  usuario?: string;
}

export interface Notificacion {
  id: number;
  empresa_id?: number;
  tipo: string;
  titulo: string;
  mensaje?: string | null;
  leida?: number;
  fecha_creacion?: string;
}

export interface SessionUser {
  id: number;
  usuario: string;
  username?: string;
  nombre?: string;
  email?: string | null;
  telefono?: string | null;
  rol: Rol;
  permisos?: string[];
  empresa?: Empresa | null;
}

export interface LoginResponse {
  mensaje: string;
  token: string;
  usuario: SessionUser;
}

export interface CompanyLoginResponse {
  mensaje: string;
  empresa: Empresa;
}

export interface MeResponse {
  usuario: SessionUser;
  plan?: { plan: 'FREE' | 'PRO'; plan_vence: string | null; limite_usuarios: number } | null;
  modulos?: Record<string, boolean> | null;
}

export interface Categoria {
  id: number;
  empresa_id?: number;
  nombre: string;
  icono?: string | null;
  activo: number;
  productos?: number | string;
  productos_count?: number | string;
}

export interface Producto {
  id: number;
  empresa_id?: number;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  categoria_id?: number | null;
  categoria_icono?: string | null;
  precio_compra: number | string;
  precio: number | string;
  precio_venta?: number | string;
  utilidad?: number | string;
  margen_utilidad?: number | string;
  stock: number;
  activo: number;
  /** Combo: producto que agrupa componentes; al vender descuenta componentes. */
  es_combo?: number | boolean;
  combo_items?: ComboItem[];
  fecha_creacion?: string;
  updated_at?: string;
}

export interface ComboItem {
  producto_id: number;
  cantidad: number;
  nombre?: string;
}

export interface ProductoInput {
  codigo?: string;
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  categoria_id?: number | null;
  precio_compra: number;
  precio: number;
  stock: number;
  activo?: number;
  es_combo?: number | boolean;
  combo_items?: ComboItem[];
}

export interface Paged<T> {
  data: T[];
  meta: {
    total: number;
    /** Conteos por estado del rango filtrado (badges del reporte). */
    emitidas?: number;
    anuladas?: number;
    page: number;
    pageSize: number;
    empresa_id?: number;
  };
}

export interface VentaDetalle {
  id: number;
  venta_id: number;
  producto_id: number | null;
  codigo: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number | string;
  subtotal: number | string;
}

export interface Venta {
  id: number;
  empresa_id: number;
  usuario_id: number | null;
  numero_factura: string;
  caja: string;
  metodo_pago: string;
  subtotal: number | string;
  iva: number | string;
  iva_tasa?: number | string;
  total: number | string;
  estado: 'EMITIDA' | 'ANULADA';
  fecha_creacion: string;
  fecha_anulacion?: string | null;
  cufe?: string | null;
  qr_data?: string | null;
  dian_estado?: string | null;
  usuario?: string | null;
  usuario_nombre?: string | null;
  detalles?: VentaDetalle[];
  pagos?: Array<{ metodo_pago: string; monto: number | string }>;
  /** IVA seleccionable usado en esta venta. */
  aplicar_iva?: number | boolean;
}

export interface VentaPago {
  metodo_pago: string;
  monto: number;
}

export interface VentaItemInput {
  producto_id: number;
  cantidad: number;
  precio_unitario?: number;
}

export interface Mesa {
  id: number;
  numero: number;
  nombre: string | null;
  activa: number;
  preventa_abierta?: {
    id: number;
    mesa_id: number;
    numero_preventa: string;
    total: number | string;
    fecha_creacion: string;
    cuentas_abiertas?: number;
  } | null;
}

export interface PreventaCuenta {
  id: number;
  numero: number;
  nombre?: string | null;
  estado: 'ABIERTA' | 'CERRADA';
  venta_id?: number | null;
  origen_mesa_numero?: number | null;
  fecha_creacion?: string;
  fecha_traslado?: string | null;
  fecha_cierre?: string | null;
}

export interface PreventaDetalle {
  id: number;
  producto_id: number | null;
  codigo: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number | string;
  subtotal: number | string;
  /** Sub-cuenta a la que pertenece la línea (1..50). */
  cuenta: number;
}

export interface Preventa {
  id: number;
  empresa_id: number;
  mesa_id: number;
  mesa_numero?: number;
  mesa_nombre?: string | null;
  usuario_id: number | null;
  numero_preventa: string;
  estado: 'ABIERTA' | 'CERRADA' | 'CANCELADA';
  subtotal: number | string;
  iva: number | string;
  iva_tasa?: number | string;
  /** IVA seleccionable: 1/true = aplica IVA; 0/false = sin IVA. */
  aplicar_iva?: number | boolean;
  total: number | string;
  venta_id?: number | null;
  notas?: string | null;
  fecha_creacion: string;
  fecha_actualizacion?: string;
  fecha_cierre?: string | null;
  cuentas?: PreventaCuenta[];
  detalles?: PreventaDetalle[];
}

export interface PreventaItemInput {
  producto_id: number;
  cantidad: number;
  precio_unitario?: number;
  cuenta?: number;
}

export interface FacturaCompraDetalle {
  id: number;
  factura_compra_id: number;
  producto_id: number | null;
  codigo: string;
  nombre_producto: string;
  cantidad: number;
  precio_compra: number | string;
  subtotal: number | string;
}

export interface FacturaCompraImpacto {
  producto_id: number;
  codigo?: string | null;
  nombre: string;
  cantidad: number;
  stock_antes: number;
  stock_despues: number;
  costo_antes: number;
  costo_despues: number;
}

export interface FacturaCompra {
  id: number;
  empresa_id: number;
  usuario_id: number | null;
  proveedor: string | null;
  numero_factura: string | null;
  fecha_compra: string | null;
  subtotal: number | string;
  iva: number | string;
  total: number | string;
  notas: string | null;
  fecha_creacion: string;
  unidades?: number;
  lineas?: number;
  detalles?: FacturaCompraDetalle[];
  impacto?: FacturaCompraImpacto[];
  notificados_cajeros?: number;
}

export interface Turno {
  id: number;
  empresa_id: number;
  nombre: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  usuario_id: number | null;
  estado: 'PROGRAMADO' | 'EN_CURSO' | 'CERRADO';
  notas?: string | null;
  fecha_creacion?: string;
  empleado?: string | null;
  cajero?: string | null;
  cajero_usuario?: string | null;
}

export interface EmpleadoTurno {
  id: number;
  usuario: string;
  nombre: string;
  rol: Rol;
}

export interface ResumenTurnos {
  mensaje: string;
  creados: number;
  actualizados: number;
  eliminados: number;
  omitidos: number;
}

export interface Usuario {
  id: number;
  usuario: string;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  empresa_id: number | null;
  empresa_nombre?: string | null;
  rol: Rol;
  rol_id?: number | null;
  activo: number;
  fecha_creacion?: string;
  updated_at?: string;
}

export interface RolSistema {
  id: number;
  nombre: string;
  descripcion: string | null;
  activo: number;
  /** MySQL legacy puede devolver GROUP_CONCAT (texto); React lo normaliza. */
  permisos: string[] | string;
}

export interface DashboardData {
  /* Periodo real usado por el backend (desde el ultimo cierre cuando no se
     envia un rango manual). `desde`/`hasta` son timestamps ISO exactos. */
  periodo?: {
    desde: string;
    hasta: string;
    desde_dia?: string;
    hasta_dia?: string;
  } | null;
  kpis: {
    facturas: number | string;
    ventas: number | string;
    ticket_promedio: number | string;
    utilidad: number | string;
    costo_total: number | string;
  };
  kpis_anterior?: {
    facturas: number | string;
    ventas: number | string;
    ticket_promedio: number | string;
    utilidad: number | string;
  } | null;
  ventas_por_dia: Array<{ fecha: string; facturas: number | string; total: number | string }>;
  top_productos: Array<{
    producto_id: number;
    nombre: string;
    unidades: number | string;
    total: number | string;
    utilidad: number | string;
  }>;
  stock_por_nivel: {
    alto: number | string | null;
    medio: number | string | null;
    bajo: number | string | null;
    total: number | string | null;
  };
  alertas: Array<{ id: number; codigo: string; nombre: string; stock: number }>;
  stock_critico_total?: number | string;
  ventas_por_categoria: Array<{ categoria: string; total: number | string }>;
}

/* RESUMEN DEL DÍA (reportes/resumen-dia). Los campos marcados "desde 2.x"
   son los nuevos del dashboard "Hoy"; los demás no cambian. */
export interface ResumenDia {
  fecha: string;
  /* Rango real calculado por el servidor y contra que se compara la delta. */
  periodo?: { desde: string; hasta: string; desde_dia?: string; hasta_dia?: string };
  comparacion?: 'dia_anterior' | 'periodo_anterior';
  total: number;
  count: number;
  por_metodo: Array<{ metodo_pago: string; count: number; total: number }>;
  iva?: number;
  ticket_promedio?: number;
  utilidad?: number;
  anuladas?: { count: number; total: number };
  devoluciones?: { count: number; total: number };
  ayer?: {
    fecha: string | null;
    total: number;
    count: number;
    iva?: number;
    ticket_promedio?: number;
    utilidad?: number;
    anuladas?: { count: number; total: number };
  };
}

/* CIERRE DE CAJA (cierres_caja). */
export interface CierreCaja {
  id: number;
  empresa_id: number;
  usuario_id?: number | null;
  fecha: string;
  /* Periodo cubierto por el cierre: desde el cierre anterior hasta el momento
     de cerrar (cierres nuevos); null en cierres legacy. */
  periodo_desde?: string | null;
  periodo_hasta?: string | null;
  total_efectivo: number | string;
  total_nequi: number | string;
  total_tarjeta: number | string;
  total_otros: number | string;
  total_general: number | string;
  ventas: number;
  estado: string;
  notas?: string | null;
  fecha_creacion: string;
  tipo: string;
  base_inicial: number | string;
  efectivo_contado?: number | string | null;
  esperado_efectivo: number | string;
  diferencia?: number | string | null;
  devoluciones: number | string;
  anuladas_total: number | string;
  anuladas_count: number;
  ingresos_efectivo: number | string;
  egresos_efectivo: number | string;
  detalle_denominaciones?: string | null;
  usuario_nombre?: string | null;
}

export interface CierreVenta {
  id: number;
  cierre_id: number;
  empresa_id: number;
  venta_id?: number | null;
  numero_factura: string;
  fecha_creacion?: string | null;
  usuario_id?: number | null;
  usuario_nombre?: string | null;
  caja?: string | null;
  metodo_pago?: string | null;
  subtotal: number | string;
  iva: number | string;
  total: number | string;
  estado: string;
  pagos_detalle?: string | null;
  detalle_items?: string | null;
  creado_en: string;
}

export interface CierreVentaItem {
  codigo?: string | null;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface CierreVentaItems {
  cierre_id: number;
  cierre_venta_id: number;
  venta_id: number | null;
  numero_factura: string;
  items: CierreVentaItem[];
}
