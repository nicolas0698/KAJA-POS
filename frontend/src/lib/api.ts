import type {
  Categoria,
  CompanyLoginResponse,
  Empresa,
  DashboardData,
  EmpleadoTurno,
  LoginResponse,
  MeResponse,
  Paged,
  Producto,
  ProductoInput,
  ResumenTurnos,
  RolSistema,
  Turno,
  Usuario,
  Venta,
  VentaItemInput
} from './types';

/* =========================================================================
   CLIENTE HTTP
   - Base configurable con VITE_API_URL (por defecto `/api`).
   - Adjunta el JWT guardado en localStorage (`token`).
   - Traduce errores al contrato `{ mensaje, codigo }` del backend.
   - Emite `kaja:unauthorized` en 401 para que AuthContext cierre sesion.
   ========================================================================= */

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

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

export function getToken(): string | null {
  return localStorage.getItem('token');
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
  signal?: AbortSignal;
  raw?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers: extraHeaders, signal, raw } = options;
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
    const empresaRaw = localStorage.getItem('empresaSession');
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

  const res = await fetch(`${API_BASE}${finalPath}`, { method, headers, body: payload, signal }).catch(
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
export async function downloadFile(path: string, fallbackName = 'archivo.xlsx'): Promise<void> {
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
    login: (usuario: string, password: string) =>
      request<LoginResponse>('/auth/login', { method: 'POST', body: { usuario, password } }),
    me: () => request<MeResponse>('/auth/me'),
    changePassword: (password: string, passwordActual: string) =>
      request<{ mensaje: string }>('/auth/password', {
        method: 'PATCH',
        body: { password, password_actual: passwordActual }
      })
  },

  dashboard: (desde?: string, hasta?: string, opts?: { comparar?: boolean }) =>
    request<DashboardData>(`/reportes/dashboard${qs({ desde, hasta, comparar: opts?.comparar ? 'true' : undefined })}`),

  inventarioReporte: (page = 1, pageSize = 25) =>
    request<{ rows: Producto[]; total: number; page: number; pageSize: number }>(
      `/reportes/inventario${qs({ page, pageSize })}`
    ),

  /* P1.2: resumen del dia calculado EN EL SERVIDOR (total, conteo y
     desglose por metodo de pago solo de facturas EMITIDA). */
  resumenDia: (fecha?: string) =>
    request<{
      fecha: string;
      total: number;
      count: number;
      por_metodo: Array<{ metodo_pago: string; count: number; total: number }>;
    }>(`/reportes/resumen-dia${qs({ fecha })}`),

  productos: {
    listar: (params: Record<string, unknown> = {}) =>
      request<Producto[] | Paged<Producto>>(`/productos${qs(params)}`),
    todos: async (): Promise<Producto[]> => {
      const res = await request<Producto[] | Paged<Producto>>('/productos');
      return Array.isArray(res) ? res : res.data;
    },
    crear: (data: ProductoInput) =>
      request<{ mensaje: string; id: number; codigo: string }>('/productos', {
        method: 'POST',
        body: data
      }),
    actualizar: (id: number, data: Partial<ProductoInput>) =>
      request<{ mensaje: string }>(`/productos/${id}`, { method: 'PUT', body: data }),
    eliminar: (id: number, forzar = false) =>
      request<{ mensaje: string }>(`/productos/${id}${forzar ? '?forzar=1' : ''}`, {
        method: 'DELETE'
      }),
    importar: (archivoBase64: string) =>
      request<{
        mensaje: string;
        creados: number;
        actualizados: number;
        omitidos: number;
        errores: Array<{ fila: number | string; mensaje: string }>;
      }>('/productos/importar', { method: 'POST', body: { archivo: archivoBase64 } }),
    plantilla: () => downloadFile('/productos/plantilla', 'plantilla-productos.xlsx'),
    scanner: (codigo: string) =>
      request<Record<string, unknown>>('/productos/scanner', { method: 'POST', body: { codigo } })
  },

  categorias: {
    listar: (activo?: number) =>
      request<Categoria[] | { data: Categoria[] }>(`/categorias${qs({ activo })}`).then((res) =>
        Array.isArray(res) ? res : res?.data || []
      ),
    crear: (nombre: string, icono?: string) =>
      request<{ mensaje: string; data: Categoria }>('/categorias', {
        method: 'POST',
        body: { nombre, icono }
      }),
    actualizar: (id: number, nombre: string, icono?: string) =>
      request<{ mensaje: string }>(`/categorias/${id}`, {
        method: 'PUT',
        body: { nombre, icono }
      }),
    cambiarEstado: (id: number, activo: number) =>
      request<{ mensaje: string }>(`/categorias/${id}/estado`, {
        method: 'PATCH',
        body: { activo }
      })
  },

  ventas: {
    crear: (items: VentaItemInput[], metodo_pago: string, caja?: string) =>
      request<{ mensaje: string; data: Venta }>('/ventas', {
        method: 'POST',
        body: { items, metodo_pago, caja }
      }),
    listar: (params: Record<string, unknown> = {}) =>
      request<Paged<Venta>>(`/ventas${qs(params)}`),
    obtener: (id: number) => request<Venta>(`/ventas/${id}`),
    anular: (id: number) =>
      request<{ mensaje: string; data: Venta }>(`/ventas/${id}/anular`, { method: 'PATCH' }),
    eliminar: (id: number) =>
      request<{ mensaje: string; data: Venta }>(`/ventas/${id}`, { method: 'DELETE' })
  },

  turnos: {
    listar: (desde?: string, hasta?: string) =>
      request<{ data: Turno[] }>(`/turnos${qs({ desde, hasta })}`),
    crear: (data: Record<string, unknown>) =>
      request<{ mensaje: string; id: number }>('/turnos', { method: 'POST', body: data }),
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
    cambiarEstado: (id: number, activo: number) =>
      request<{ mensaje: string }>(`/usuarios/${id}/estado`, { method: 'PATCH', body: { activo } }),
    cambiarPassword: (id: number, password: string) =>
      request<{ mensaje: string }>(`/usuarios/${id}/password`, { method: 'PATCH', body: { password } })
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

  exportaciones: {
    ventas: (params: Record<string, unknown> = {}) =>
      downloadFile(`/exportaciones/ventas.xlsx${qs(params)}`, 'ventas.xlsx'),
    inventario: () => downloadFile('/exportaciones/inventario.xlsx', 'inventario.xlsx'),
    usuarios: () => downloadFile('/exportaciones/usuarios.xlsx', 'usuarios.xlsx')
  },

  health: () => request<{ ok: boolean; servicio: string; hora: string; esquema?: string }>('/health')
};

export { API_BASE };
