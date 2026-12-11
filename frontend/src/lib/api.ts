import type {
  Categoria,
  CompanyLoginResponse,
  Empresa,
  Mesa,
  Preventa,
  PreventaItemInput,
  DashboardData,
  EmpleadoTurno,
  LoginResponse,
  MeResponse,
  MovimientoInventario,
  Notificacion,
  Paged,
  Producto,
  ProductoInput,
  ResumenDia,
  ResumenTurnos,
  RolSistema,
  Turno,
  Usuario,
  Venta,
  VentaItemInput,
  FacturaCompra,
  FacturaCompraImpacto,
  CierreVentaItems
} from './types';
import { guardarSnapshotProductos } from './offline/snapshot';

/* =========================================================================
   CLIENTE HTTP
   - Base configurable con VITE_API_URL; por defecto `/api` (mismo origen).
   - En produccion el CDN proxya `/api/*` al backend via frontend/vercel.json,
     asi no depende de CORS ni de variables inyectadas en el build.
   - Adjunta el JWT guardado en localStorage (`token`).
   - Traduce errores al contrato `{ mensaje, codigo }` del backend.
   - Emite `kaja:unauthorized` en 401 para que AuthContext cierre sesion.
   ========================================================================= */

/* Base del API.
   - En produccion apunta directo al backend de Vercel (CORS ya habilitado para
     el dominio del panel). Asi no depende de rewrites ni de variables de
     entorno inyectadas en el build.
   - En desarrollo usa `/api` con el proxy de Vite (localhost:3001).
   - `VITE_API_URL` sigue mandando si esta definida; se normaliza para que
     siempre termine en `/api` (acepta el host o la ruta completa). */
const API_PRODUCCION = 'https://kaja-api.vercel.app/api';

function resolverApiBase(): string {
  const desdeEnv = String(import.meta.env.VITE_API_URL || '').trim();
  const absoluta = /^https?:\/\//i.test(desdeEnv);
  /* En produccion una base relativa (`/api`) solo funciona si existe un proxy;
     por eso se ignora y se usa la URL absoluta del backend. */
  const base = import.meta.env.PROD ? (absoluta ? desdeEnv : API_PRODUCCION) : desdeEnv || '/api';
  const sinSlashFinal = base.replace(/\/+$/, '');
  return /\/api$/i.test(sinSlashFinal) ? sinSlashFinal : `${sinSlashFinal}/api`;
}

const API_BASE = resolverApiBase();

export class ApiError extends Error {
  readonly status: number;
  readonly codigo?: string;
  readonly payload: unknown;

  constructor(mensaje: string, status: number, codigo?: string, payload?: unknown) {
    super(mensaje);
    this.name = 'ApiError';
    this.status = status;
    this.codigo = codigo;
    this.payload = payload;
  }
}

function getToken(): string | null {
  /* Si el navegador no deja leer (disco lleno / SecurityError), seguir sin token. */
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
}

function buildHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init || {});
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

async function parseBody(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return await res.text();
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
  raw?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers: extraHeaders, raw } = options;
  const headers = buildHeaders(extraHeaders);

  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }

  /* Si hay una empresa simulada en localStorage (desarrollador probando PRO),
     se envía empresa_id automáticamente para que el backend la use.
     EXCEPCION (P1.7): las rutas públicas de autenticación NUNCA la llevan;
     el login se resuelve por usuario/NIT y arrastrar la empresa simulada
     podia contaminar la peticion (p.ej. company-login validando otra NIT). */
  let finalPath = path;
  const RUTAS_PUBLICAS_AUTH = ['/auth/login', '/auth/company-login', '/auth/forgot-password', '/auth/reset-password'];
  const esRutaPublicaAuth = RUTAS_PUBLICAS_AUTH.some((ruta) => finalPath.startsWith(ruta));
  try {
    const empresaRaw = localStorage.getItem('empresaSession') ?? null;
    if (empresaRaw && !esRutaPublicaAuth) {
      const empresa = JSON.parse(empresaRaw);
      if (empresa?.id) {
        const separator = finalPath.includes('?') ? '&' : '?';
        if (!finalPath.includes('empresa_id=')) {
          finalPath = `${finalPath}${separator}empresa_id=${empresa.id}`;
        }
      }
    }
  } catch {
    // Ignorar errores de parseo
  }

  const res = await fetch(`${API_BASE}${finalPath}`, { method, headers, body: payload }).catch(
    () => null
  );

  /* Sin respuesta: el backend no esta corriendo o el proxy de desarrollo
     no lo alcanzo. Mensaje claro en vez de un "Error 500" criptico. */
  if (!res) {
    throw new ApiError(
      'No hay conexión con la API. Levanta el backend: en otra terminal, `cd backend` y `pnpm dev` (puerto 3001).',
      0,
      'API_NO_DISPONIBLE'
    );
  }

  if (raw) {
    if (!res.ok) {
      const data = await parseBody(res);
      const mensaje = extractMessage(data) || `Error ${res.status}`;
      if (res.status === 401) window.dispatchEvent(new CustomEvent('kaja:unauthorized'));
      throw new ApiError(mensaje, res.status, extractCodigo(data), data);
    }
    return res as unknown as T;
  }

  const data = await parseBody(res);

  if (!res.ok) {
    let mensaje = extractMessage(data);
    if (!mensaje && res.status === 500 && typeof data === 'string') {
      /* El proxy de Vite responde 500 con texto plano cuando el backend
         esta caido (ECONNREFUSED). */
      mensaje = 'La API no está disponible: el backend no responde en :3001. Ejecuta `cd backend` y `pnpm dev`.';
    } else if (!mensaje) {
      mensaje = `Error ${res.status}`;
    }
    if (res.status === 401) window.dispatchEvent(new CustomEvent('kaja:unauthorized'));
    throw new ApiError(mensaje, res.status, extractCodigo(data), data);
  }

  return data as T;
}

function extractMessage(data: unknown): string | undefined {
  if (data && typeof data === 'object' && 'mensaje' in data) {
    return String((data as { mensaje?: unknown }).mensaje || '');
  }
  return undefined;
}

function extractCodigo(data: unknown): string | undefined {
  if (data && typeof data === 'object' && 'codigo' in data) {
    return String((data as { codigo?: unknown }).codigo || '') || undefined;
  }
  return undefined;
}

function qs(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Descarga un archivo binario (Excel) respetando el JWT. */
async function downloadFile(path: string, fallbackName = 'archivo.xlsx'): Promise<void> {
  const res = await request<Response>(path, { raw: true });
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)"?/i.exec(disposition);
  const filename = match ? decodeURIComponent(match[1]) : fallbackName;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* =========================================================================
   ENDPOINTS
   ========================================================================= */

export const api = {
  auth: {
    companyLogin: (nit: string, password: string) =>
      request<CompanyLoginResponse>('/auth/company-login', {
        method: 'POST',
        body: { nit, password }
      }),
    login: (usuario: string, password: string, mfa_code?: string) =>
      request<LoginResponse>('/auth/login', { method: 'POST', body: { usuario, password, mfa_code } }),
    me: () => request<MeResponse>('/auth/me'),
    forgotPassword: (usuario: string) =>
      request<{ mensaje: string }>('/auth/forgot-password', { method: 'POST', body: { usuario } }),
    resetPassword: (token: string, password: string) =>
      request<{ mensaje: string }>('/auth/reset-password', { method: 'POST', body: { token, password } }),
    mfaStatus: () => request<{ enabled: boolean }>('/auth/mfa/status'),
    mfaSetup: () => request<{ secret: string; otpauth_url: string; mensaje: string }>('/auth/mfa/setup', { method: 'POST' }),
    mfaVerify: (code: string) =>
      request<{ mensaje: string; recovery_codes: string[] }>('/auth/mfa/verify', { method: 'POST', body: { code } }),
    mfaDisable: (code: string) =>
      request<{ mensaje: string }>('/auth/mfa/disable', { method: 'POST', body: { code } })
  },

  dashboard: (desde?: string, hasta?: string, opts?: { comparar?: boolean }) =>
    request<DashboardData>(`/reportes/dashboard${qs({ desde, hasta, comparar: opts?.comparar ? 'true' : undefined })}`),

  /* P1.2: resumen del dia calculado EN EL SERVIDOR (total, conteo y
     desglose por metodo de pago solo de facturas EMITIDA).
     Los campos nuevos (IVA, ticket, utilidad, anuladas, devoluciones,
     ayer) alimentan el dashboard; los viejos no cambian. */
  resumenDia: (fecha?: string, extra?: { desde_ts?: string; hasta_ts?: string; empresa_id?: number | string | null }) =>
    request<ResumenDia>(`/reportes/resumen-dia${qs({ fecha, ...extra })}`),

  productos: {
    /* empresa_id opcional: SOLO el desarrollador puede apuntar a otra empresa
       (backend empresaObjetivo); para el resto se ignora. */
    todos: async (empresaId?: number | string | null): Promise<Producto[]> => {
      const res = await request<Producto[] | Paged<Producto>>(`/productos${qs({ empresa_id: empresaId ?? undefined })}`);
      const lista = Array.isArray(res) ? res : res.data;
      /* Respado local para que el SW sirva el catalogo cuando no haya red.
         NO se sobrescribe si se apunta a otra empresa (desarrollador). */
      if (empresaId == null) void guardarSnapshotProductos(`${API_BASE}/productos`, lista);
      return lista;
    },
    crear: (data: ProductoInput, empresaId?: number | string | null) =>
      request<{ mensaje: string; id: number; codigo: string }>('/productos', {
        method: 'POST',
        body: { ...data, empresa_id: empresaId ?? undefined }
      }),
    actualizar: (id: number, data: Partial<ProductoInput>, empresaId?: number | string | null) =>
      request<{ mensaje: string }>(`/productos/${id}`, { method: 'PUT', body: { ...data, empresa_id: empresaId ?? undefined } }),
    eliminar: (id: number, forzar = false, empresaId?: number | string | null) =>
      request<{ mensaje: string }>(`/productos/${id}${qs({ forzar: forzar ? 1 : undefined, empresa_id: empresaId ?? undefined })}`, {
        method: 'DELETE'
      }),
    eliminarMasivo: (opciones: { ids?: number[]; definitivo?: boolean; todos?: boolean; confirmar?: string }, empresaId?: number | string | null) =>
      request<{ mensaje: string; procesados?: number; noEncontrados?: number }>('/productos/eliminar-masivo', {
        method: 'POST',
        body: { ...opciones, empresa_id: empresaId ?? undefined }
      }),
    importar: (archivoBase64: string, empresaId?: number | string | null) =>
      request<{
        mensaje: string;
        creados: number;
        actualizados: number;
        omitidos: number;
        errores: Array<{ fila: number | string; mensaje: string }>;
      }>('/productos/importar', { method: 'POST', body: { archivo: archivoBase64, empresa_id: empresaId ?? undefined } }),
    movimientos: (id: number, empresaId?: number | string | null) =>
      request<{ data: MovimientoInventario[] }>(`/productos/${id}/movimientos${qs({ empresa_id: empresaId ?? undefined })}`),
    plantilla: (empresaId?: number | string | null) => downloadFile(`/productos/plantilla${qs({ empresa_id: empresaId ?? undefined })}`, 'plantilla-productos.xlsx'),
    scanner: (codigo: string, empresaId?: number | string | null) =>
      request<Record<string, unknown>>('/productos/scanner', { method: 'POST', body: { codigo, empresa_id: empresaId ?? undefined } })
  },

  categorias: {
    listar: (activo?: number, empresaId?: number | string | null) =>
      request<Categoria[] | { data: Categoria[] }>(`/categorias${qs({ activo, empresa_id: empresaId ?? undefined })}`).then((res) =>
        Array.isArray(res) ? res : res?.data || []
      ),
    crear: (nombre: string, icono?: string, empresaId?: number | string | null) =>
      request<{ mensaje: string; data: Categoria }>('/categorias', {
        method: 'POST',
        body: { nombre, icono, empresa_id: empresaId ?? undefined }
      }),
    actualizar: (id: number, nombre: string, icono?: string, empresaId?: number | string | null) =>
      request<{ mensaje: string }>(`/categorias/${id}`, {
        method: 'PUT',
        body: { nombre, icono, empresa_id: empresaId ?? undefined }
      }),
    cambiarEstado: (id: number, activo: number, empresaId?: number | string | null) =>
      request<{ mensaje: string }>(`/categorias/${id}/estado`, {
        method: 'PATCH',
        body: { activo, empresa_id: empresaId ?? undefined }
      })
  },

  ventas: {
    /* client_uuid: id generado POR EL CLIENTE al encolar la venta offline.
       El backend lo usa como idempotencia: reenviar la cola nunca duplica
       la factura. Opcional para mantener compatibilidad con llamadas viejas. */
    crear: (
      items: VentaItemInput[],
      metodo_pago: string,
      caja?: string,
      pagos?: Array<{ metodo_pago: string; monto: number }>,
      client_uuid?: string,
      /* IVA seleccionable / no automatico: si no se envia, no se aplica. */
      aplicar_iva?: boolean,
      iva_tasa?: number
    ) =>
      request<{ mensaje: string; data: Venta; duplicada?: boolean }>('/ventas', {
        method: 'POST',
        body: { items, metodo_pago, caja, pagos, client_uuid, aplicar_iva, iva_tasa }
      }),
    listar: (params: Record<string, unknown> = {}) =>
      request<Paged<Venta>>(`/ventas${qs(params)}`),
    obtener: (id: number) => request<Venta>(`/ventas/${id}`),
    anular: (id: number) =>
      request<{ mensaje: string; data: Venta }>(`/ventas/${id}/anular`, { method: 'PATCH' }),
    eliminar: (id: number) =>
      request<{ mensaje: string; data: Venta }>(`/ventas/${id}`, { method: 'DELETE' }),
    purgar: (id: number) =>
      request<{ mensaje: string; data: Venta }>(`/ventas/${id}/purgar`, { method: 'DELETE' }),
    devolucion: (id: number, items: Array<{ producto_id: number; cantidad: number }>, motivo?: string) =>
      request<{ mensaje: string; data: { id: number; numero_nota: string; total: number } }>(
        `/ventas/${id}/devolucion`,
        { method: 'POST', body: { items, motivo } }
      ),
    devoluciones: (id: number) =>
      request<{ data: Array<{ id: number; numero_nota: string; total: number; motivo?: string }> }>(
        `/ventas/${id}/devoluciones`
      )
  },

  /* FACTURAS DE PREVENTA POR MESA (hasta 12 mesas por empresa). */
  preventas: {
    mesas: () => request<{ data: Mesa[]; max_mesas: number }>('/preventas/mesas'),
    renombrarMesa: (mesaNumero: number, nombre: string) =>
      request<{ mensaje: string; data: Mesa }>(`/preventas/mesas/${mesaNumero}`, {
        method: 'PATCH',
        body: { nombre }
      }),
    abrirMesa: (mesaNumero: number) =>
      request<{ mensaje: string; data: Preventa }>(`/preventas/mesas/${mesaNumero}/abrir`, { method: 'POST' }),
    obtener: (id: number) => request<Preventa>(`/preventas/${id}`),
    editar: (id: number, body: { items?: PreventaItemInput[]; notas?: string | null; aplicar_iva?: boolean }) =>
      request<{ mensaje: string; data: Preventa }>(`/preventas/${id}`, { method: 'PUT', body }),
    crearCuenta: (id: number) =>
      request<{ mensaje: string; data: Preventa }>(`/preventas/${id}/cuentas`, { method: 'POST', body: {} }),
    eliminarCuenta: (id: number, cuenta: number) =>
      request<{ mensaje: string; data: Preventa }>(`/preventas/${id}/cuentas/${cuenta}`, { method: 'DELETE' }),
    cerrarCuenta: (id: number, cuenta: number, body: { metodo_pago?: string; pagos?: Array<{ metodo_pago: string; monto: number }>; caja?: string; aplicar_iva?: boolean }) =>
      request<{ mensaje: string; data: Preventa; venta: Venta; facturacion?: unknown }>(
        `/preventas/${id}/cuentas/${cuenta}/cerrar`, { method: 'POST', body }
      ),
    trasladarCuenta: (id: number, cuenta: number, mesaDestino: number) =>
      request<{ mensaje: string; data: Preventa; destino: Preventa; cuenta_destino: number }>(
        `/preventas/${id}/cuentas/${cuenta}/trasladar`,
        { method: 'POST', body: { mesa_destino: mesaDestino } }
      ),
    cerrar: (id: number, body: { metodo_pago?: string; pagos?: Array<{ metodo_pago: string; monto: number }>; caja?: string; aplicar_iva?: boolean }) =>
      request<{ mensaje: string; data: Preventa; venta: Venta; facturacion?: unknown }>(
        `/preventas/${id}/cerrar`, { method: 'POST', body }
      ),
    cancelar: (id: number) => request<{ mensaje: string; data: Preventa }>(`/preventas/${id}/cancelar`, { method: 'POST' })
  },

  /* FACTURA DE COMPRA (solo admin registra; COMPRA_VER cajero/admin ve detalle + inventario aumentado). */
  compras: {
    crear: (data: {
      proveedor?: string;
      numero_factura?: string;
      fecha_compra?: string;
      notas?: string;
      items: Array<{ producto_id: number; cantidad: number; precio_compra?: number }>;
      empresa_id?: number | string | null;
    }) => request<{ mensaje: string; data: FacturaCompra & { impacto?: FacturaCompraImpacto[]; notificados_cajeros?: number } }>('/compras', { method: 'POST', body: data }),
    listar: (empresaId?: number | string | null) => request<{ data: FacturaCompra[] }>(`/compras${qs({ empresa_id: empresaId ?? undefined })}`),
    obtener: (id: number, empresaId?: number | string | null) => request<FacturaCompra>(`/compras/${id}${qs({ empresa_id: empresaId ?? undefined })}`)
  },

  /* AJUSTE DE INVENTARIO: aumentar o descontar N unidades de un producto. */
  inventario: {
    ajuste: (producto_id: number, delta: number, motivo?: string, empresa_id?: number | string | null) =>
      request<{ mensaje: string; data: unknown }>('/inventario/ajuste', {
        method: 'POST',
        body: { producto_id, delta, motivo, empresa_id: empresa_id ?? undefined }
      }),
    ajusteMasivo: (items: Array<{ producto_id: number; delta?: number; tipo?: 'AUMENTAR' | 'DESCONTAR'; cantidad?: number; motivo?: string }>, motivo?: string, empresa_id?: number | string | null) =>
      request<{ mensaje: string; data: { aplicados: number; items: Array<{ productoId: number; stockAnterior: number; stockNuevo: number; delta: number }> } }>('/inventario/ajuste-masivo', {
        method: 'POST',
        body: { items, motivo, empresa_id: empresa_id ?? undefined }
      })
  },

  turnos: {
    listar: (desde?: string, hasta?: string) =>
      request<{ data: Turno[] }>(`/turnos${qs({ desde, hasta })}`),
    actualizar: (id: number, data: Record<string, unknown>) =>
      request<{ mensaje: string }>(`/turnos/${id}`, { method: 'PUT', body: data }),
    cambiarEstado: (id: number, estado: string) =>
      request<{ mensaje: string }>(`/turnos/${id}/estado`, { method: 'PATCH', body: { estado } }),
    eliminar: (id: number) => request<{ mensaje: string }>(`/turnos/${id}`, { method: 'DELETE' }),
    asignar: (data: Record<string, unknown>) =>
      request<ResumenTurnos>('/turnos/asignar', { method: 'POST', body: data }),
    empleados: () => request<{ data: EmpleadoTurno[] }>('/turnos/empleados')
  },

  empresas: {
    listar: () => request<Empresa[]>('/empresas'),
    crear: (
      empresa: {
        nombre: string;
        nit: string;
        direccion?: string;
        telefono?: string;
        regimen?: string;
        resolucion?: string;
        prefijo?: string;
      },
      administrador: Record<string, unknown>
    ) =>
      request<{
        mensaje: string;
        empresa: Empresa;
        administrador: { id?: number; usuario?: string; nombre?: string; rol?: string };
      }>('/empresas', {
        method: 'POST',
        body: { empresa, administrador }
      }),
    actualizar: (id: number, data: Record<string, unknown>) =>
      request<{ mensaje: string }>(`/empresas/${id}`, { method: 'PUT', body: data }),
    cambiarEstado: (id: number, activo: number) =>
      request<{ mensaje: string }>(`/empresas/${id}/estado`, { method: 'PATCH', body: { activo } }),
    eliminar: (id: number) => request<{ mensaje: string }>(`/empresas/${id}`, { method: 'DELETE' })
  },

  usuarios: {
    listar: (params: Record<string, unknown> = {}) =>
      request<Paged<Usuario>>(`/usuarios${qs(params)}`),
    crear: (data: Record<string, unknown>) =>
      request<{ mensaje: string; data: Usuario }>('/usuarios', { method: 'POST', body: data }),
    actualizar: (id: number, data: Record<string, unknown>) =>
      request<{ mensaje: string; data: Usuario }>(`/usuarios/${id}`, { method: 'PUT', body: data }),
    cambiarEstado: (id: number, activo: number, empresa_id?: number | string | null) =>
      request<{ mensaje: string }>(`/usuarios/${id}/estado`, { method: 'PATCH', body: { activo, empresa_id: empresa_id ?? undefined } }),
    cambiarPassword: (id: number, password: string, empresa_id?: number | string | null) =>
      request<{ mensaje: string }>(`/usuarios/${id}/password`, { method: 'PATCH', body: { password, empresa_id: empresa_id ?? undefined } }),
    eliminar: (id: number, empresaId?: number) =>
      request<{ mensaje: string }>(`/usuarios/${id}`, {
        method: 'DELETE',
        body: empresaId ? { empresa_id: empresaId } : undefined
      })
  },

  roles: {
    listar: () => request<RolSistema[]>('/roles'),
    actualizar: (
      id: number,
      data: { nombre: string; descripcion?: string | null; permisos: string[] }
    ) =>
      request<{ mensaje: string; permisos?: string[] }>(`/roles/${id}`, {
        method: 'PUT',
        body: data
      })
  },

  app: {
    status: () => request<Record<string, unknown>>('/app/status')
  },

  caja: {
    cierre: (notas?: string) => request<{ mensaje: string; data: Record<string, unknown> }>('/caja', { method: 'POST', body: { notas } }),
    historial: (limit?: number) => request<{ data: Array<Record<string, unknown>> }>(`/caja${qs({ limit })}`),
    /* Último CIERRE (no arqueo): badge "Último cierre" y periodo abierto. */
    ultimoCierre: () => request<{ data: Array<Record<string, unknown>> }>(`/caja${qs({ limit: 1, tipo: 'CIERRE' })}`),
    detalle: (id: number | string) => request<{ data: Record<string, unknown> }>(`/caja/${id}`),
    ventasCierre: (id: number | string) => request<{ data: Array<Record<string, unknown>> }>(`/caja/${id}/ventas`),
    /* Items (productos/cantidades) de UNA venta del cierre. */
    ventaItems: (cierreId: number | string, ventaId: number | string) =>
      request<{ data: CierreVentaItems }>(`/caja/${cierreId}/ventas/${ventaId}/items`),
    arqueo: (params: { fecha?: string; base_inicial?: number; ingresos_efectivo?: number; egresos_efectivo?: number } = {}) =>
      request<{ data: Record<string, unknown> }>(`/caja/arqueo${qs(params)}`),
    guardarArqueo: (body: Record<string, unknown>) =>
      request<{ mensaje: string; data: Record<string, unknown> }>('/caja/arqueo', { method: 'POST', body }),
    /* ELIMINAR cierre/arqueo: SOLO admin (backend soloAdmin); CAJERO 403. */
    eliminar: (id: number | string) =>
      request<{ mensaje: string; data: Record<string, unknown> }>(`/caja/${id}`, { method: 'DELETE' })
  },

  exportaciones: {
    ventas: (params: Record<string, unknown> = {}) =>
      downloadFile(`/exportaciones/ventas.xlsx${qs(params)}`, 'ventas.xlsx'),
    inventario: () => downloadFile('/exportaciones/inventario.xlsx', 'inventario.xlsx'),
    usuarios: () => downloadFile('/exportaciones/usuarios.xlsx', 'usuarios.xlsx')
  },

  notificaciones: {
    listar: () => request<{ data: Notificacion[] }>('/notificaciones'),
    contar: () => request<{ total: number }>('/notificaciones/count'),
    marcarLeida: (id: number) =>
      request<{ mensaje: string }>(`/notificaciones/${id}/leida`, { method: 'PATCH' }),
    marcarTodas: () => request<{ mensaje: string }>('/notificaciones/leer-todas', { method: 'PATCH' }),
    eliminar: (id: number) => request<{ mensaje: string }>(`/notificaciones/${id}`, { method: 'DELETE' }),
    eliminarTodas: () => request<{ mensaje: string; eliminadas?: number }>('/notificaciones', { method: 'DELETE' })
  }
};
