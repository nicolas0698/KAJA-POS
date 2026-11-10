window.KajaApi = (() => {
  const getApiCandidates = () => {
    /* Si index.html ya definio la lista (o una URL explicita), ESA es la
       lista: nunca se mezcla con orignes locales ni con dominios ajenos. */
    const configured = (window.KAJA_CONFIG && window.KAJA_CONFIG.apiCandidates) || [];
    if (configured.length) return configured;

    const fallback = [
      (window.KAJA_CONFIG && window.KAJA_CONFIG.apiBase) || window.__KAJA_API_BASE__ || '',
      window.location.protocol !== 'file:' ? `${window.location.origin}/api` : '',
      'http://localhost:3000/api'
    ].filter(Boolean).map((value) => String(value).replace(/\/+$/, ''));

    return [...new Set(fallback)];
  };

  const getApiBase = () => getApiCandidates()[0] || 'http://localhost:3000/api';

  const API_URL = getApiBase();

  const safeLocalData = (key, fallback = []) => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(raw) ? raw : fallback;
    } catch (error) {
      return fallback;
    }
  };

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('Content-Type', 'application/json');
    const token = localStorage.getItem('token');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let lastError = null;
    for (const base of getApiCandidates()) {
      try {
        const response = await fetch(`${base}${path}`, { ...options, headers });
        const contentType = response.headers.get('content-type') || '';
        const body = contentType.includes('application/json')
          ? await response.json().catch(() => ({}))
          : await response.blob();

        /* Si el servidor RESPONDE, su respuesta es la valida: no se prueban
           otros servidores (asi no se manda el token a produccion por error). */
        if (response.status === 401) {
          localStorage.removeItem('token');
          throw Object.assign(new Error(body?.mensaje || 'Sesion expirada'), { respuesta: true, status: 401, codigo: body?.codigo || null });
        }
        if (!response.ok) {
          /* Se conserva `codigo` (p.ej. PLAN_REQUIERE_PRO, LIMITE_USUARIOS)
             para que la interfaz pueda reaccionar de forma distinta. */
          throw Object.assign(new Error(body?.mensaje || 'No se pudo completar la solicitud'), {
            respuesta: true,
            status: response.status,
            codigo: body?.codigo || null
          });
        }
        return body;
      } catch (error) {
        /* Solo se reintenta con otro servidor si fallo la conexion */
        if (error?.respuesta) throw error;
        const message = String(error?.message || '').toLowerCase();
        lastError = /failed to fetch|network|load failed|fetch/i.test(message)
          ? new Error('No se pudo conectar con KAJA. Revisa que el backend este levantado en el puerto correcto.')
          : error;
      }
    }

    throw new Error(lastError?.message || 'No se pudo conectar con KAJA. Revisa que el backend esté levantado en el puerto correcto.');
  }

  const json = (path, method = 'GET', body) => request(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  const queryString = (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.set(key, value);
    });
    const result = query.toString();
    return result ? `?${result}` : '';
  };

  /*KAJA-MARK:KAJA-SESION-AVISA-FALLO-v1*/
  /* TRUE SOLO EN MODO INVITADO (SIN TOKEN). CON SESION, LOS DATOS VIENEN
     DE MySQL: SI LA API FALLA HAY QUE AVISAR (LANZAR EL ERROR). */
  const esModoInvitado = () => {
    try { return !localStorage.getItem('token'); }
    catch (error) { return false; }
  };
  const respaldoLocal = (key, fb) => safeLocalData(key, fb);
  async function download(path, filename, params = {}) {
    const blob = await request(`${path}${queryString(params)}`, { method: 'GET' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return {
    login: (usuario, password) => json('/auth/login', 'POST', { usuario, password }),
    companyLogin: (nit, password) => json('/auth/company-login', 'POST', { nit, password }),
    crearEmpresa: (payload) => json('/empresas', 'POST', payload),
    me: () => json('/auth/me'),
    changePassword: (password) => json('/auth/password', 'PATCH', { password }),

    empresas: (params) => json(`/empresas${queryString(params)}`),
    crearEmpresa: (payload) => json('/empresas', 'POST', payload),
    actualizarEmpresa: (id, payload) => json(`/empresas/${id}`, 'PUT', payload),
    cambiarEstadoEmpresa: (id, activo) => json(`/empresas/${id}/estado`, 'PATCH', { activo }),
    eliminarEmpresa: (id) => json(`/empresas/${id}`, 'DELETE'),

    usuarios: (params) => json(`/usuarios${queryString(params)}`),
    crearUsuario: (payload) => json('/usuarios', 'POST', payload),
    actualizarUsuario: (id, payload) => json(`/usuarios/${id}`, 'PUT', payload),
    cambiarEstadoUsuario: (id, activo) => json(`/usuarios/${id}/estado`, 'PATCH', { activo }),
    cambiarPasswordUsuario: (id, password) => json(`/usuarios/${id}/password`, 'PATCH', { password }),

    roles: () => json('/roles'),
    actualizarRol: (id, payload) => json(`/roles/${id}`, 'PUT', payload),

    categorias: async (params) => {
      try {
        const result = await json(`/categorias${queryString(params)}`);
        return result;
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const fallback = respaldoLocal('kajaCategorias', ['General', 'Panadería', 'Bebidas', 'Carnes', 'Limpieza', 'Abarrotes']);
        return fallback.map((categoria) => typeof categoria === 'string' ? { id: null, nombre: categoria, icono: '🏷️' } : categoria);
      }
    },
    crearCategoria: async (nombre, icono) => {
      try {
        return await json('/categorias', 'POST', { nombre, icono });
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const categorias = respaldoLocal('kajaCategorias', ['General']);
        const cleanName = String(nombre || '').trim();
        if (!cleanName) throw error;
        const next = [...new Set([...categorias, cleanName])];
        localStorage.setItem('kajaCategorias', JSON.stringify(next));
        return { id: Date.now(), nombre: cleanName, icono: icono || '🏷️' };
      }
    },
    actualizarCategoria: (id, nombre, icono) => json(`/categorias/${id}`, 'PUT', { nombre, icono }),
    cambiarEstadoCategoria: (id, activo) => json(`/categorias/${id}/estado`, 'PATCH', { activo }),

    productos: async (params) => {
      try {
        return await json(`/productos${queryString(params)}`);
      } catch (error) {
        if (!esModoInvitado()) throw error;
        return respaldoLocal('kajaProductos', []);
      }
    },
    crearProducto: async (payload) => {
      try {
        return await json('/productos', 'POST', payload);
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const productos = respaldoLocal('kajaProductos', []);
        const nuevoProducto = { id: Date.now(), ...payload, activo: Number(payload.activo ?? 1), precio: Number(payload.precio || 0), stock: Number(payload.stock || 0) };
        localStorage.setItem('kajaProductos', JSON.stringify([...productos, nuevoProducto]));
        return { ok: true, id: nuevoProducto.id, producto: nuevoProducto };
      }
    },
    actualizarProducto: async (id, payload) => {
      try {
        return await json(`/productos/${id}`, 'PUT', payload);
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const productos = respaldoLocal('kajaProductos', []);
        const next = productos.map((producto) => String(producto.id) === String(id) ? { ...producto, ...payload, precio: Number(payload.precio || producto.precio || 0), stock: Number(payload.stock || producto.stock || 0) } : producto);
        localStorage.setItem('kajaProductos', JSON.stringify(next));
        return { ok: true, producto: next.find((producto) => String(producto.id) === String(id)) };
      }
    },
    desactivarProducto: async (id) => {
      try {
        /* Sin ?forzar=1: el backend SOLO desactiva (soft delete) y conserva
           el historial de ventas. El borrado fisico es eliminarProductoDefinitivo. */
        return await json(`/productos/${id}`, 'DELETE');
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const productos = respaldoLocal('kajaProductos', []);
        const next = productos.map((producto) => String(producto.id) === String(id) ? { ...producto, activo: 0 } : producto);
        localStorage.setItem('kajaProductos', JSON.stringify(next));
        return { ok: true, desactivado: true };
      }
    },
    eliminarProductoDefinitivo: async (id) => {
      try {
        return await json(`/productos/${id}?forzar=1`, 'DELETE');
      } catch (error) {
        if (!esModoInvitado()) throw error;
        const productos = respaldoLocal('kajaProductos', []);
        const next = productos.filter((producto) => String(producto.id) !== String(id));
        localStorage.setItem('kajaProductos', JSON.stringify(next));
        return { ok: true, eliminado: true };
      }
    },

    ventas: (params) => json(`/ventas${queryString(params)}`),
    crearVenta: (payload) => json('/ventas', 'POST', payload),
    obtenerVenta: (id) => json(`/ventas/${id}`),
    anularVenta: (id) => json(`/ventas/${id}/anular`, 'PATCH'),
    eliminarVenta: (id) => json(`/ventas/${id}`, 'DELETE'),

    turnos: (params) => json(`/turnos${queryString(params)}`),
    crearTurno: (payload) => json('/turnos', 'POST', payload),
    cambiarEstadoTurno: (id, estado) => json(`/turnos/${id}/estado`, 'PATCH', { estado }),
    eliminarTurno: (id) => json(`/turnos/${id}`, 'DELETE'),
    empleadosTurno: () => json('/turnos/empleados'),
    asignarTurnos: (payload) => json('/turnos/asignar', 'POST', payload),

    dashboard: (params) => json(`/reportes/dashboard${queryString(params)}`),
    inventarioReporte: () => json('/reportes/inventario'),
    exportarVentas: (params) => download('/exportaciones/ventas.xlsx', 'kaja-ventas.xlsx', params),
    exportarInventario: () => download('/exportaciones/inventario.xlsx', 'kaja-inventario.xlsx'),
    exportarUsuarios: () => download('/exportaciones/usuarios.xlsx', 'kaja-usuarios.xlsx'),

    /* IMPORTACION DE INVENTARIO DESDE EXCEL.
       El archivo se lee en el navegador y se manda como base64 dentro del JSON. */
    importarInventario: (archivoBase64) => json('/productos/importar', 'POST', { archivo: archivoBase64 }),
    plantillaInventario: () => download('/productos/plantilla', 'plantilla-inventario-kaja.xlsx'),
    scannerCodigo: async (payload) => {
        return await json('/productos/scanner', 'POST', payload);
    }
  };
})();

/* PUENTE FRONTEND-BACKEND: VERIFICA SALUD DEL SERVIDOR Y SINCRONIZA PRODUCTOS Y CATEGORIAS AL CACHE LOCAL */
(() => {
  /* getApiBase vive dentro del cierre de window.KajaApi: aqui se replica la misma
     resolucion de candidatos (config explicita, origen del navegador, localhost). */
  const resolveApiBase = () => {
    const configured = (window.KAJA_CONFIG && window.KAJA_CONFIG.apiCandidates) || [];
    const explícita = (window.KAJA_CONFIG && window.KAJA_CONFIG.apiBase) || window.__KAJA_API_BASE__ || '';
    const candidatos = [
      ...configured,
      explícita,
      window.location.protocol !== 'file:' ? `${window.location.origin}/api` : ''
    ].filter(Boolean).map((value) => String(value).replace(/\/+$/, ''));
    return candidatos[0] || 'http://localhost:3000/api';
  };
  const API_BASE = resolveApiBase();
  async function health() {
    try {
      const r = await fetch(`${API_BASE}/health`);
      if (!r.ok) return { ok: false };
      return await r.json();
    } catch (e) { return { ok: false }; }
  }
  async function syncCache() {
    if (!window.KajaApi || !localStorage.getItem('token')) return { ok: false };
    const resumen = {};
    try {
      const prod = await window.KajaApi.productos({ page: 1, pageSize: 200 }).catch(() => null);
      const lista = Array.isArray(prod) ? prod : (prod && prod.data ? prod.data : null);
      if (lista) { localStorage.setItem('kajaProductos', JSON.stringify(lista)); resumen.productos = lista.length; }
    } catch (e) {}
    try {
      const cats = await window.KajaApi.categorias({ activo: 1 }).catch(() => null);
      const listaC = Array.isArray(cats) ? cats : (cats && cats.data ? cats.data : null);
      if (listaC) {
        const nombres = listaC.map((c) => (typeof c === 'string' ? c : c.nombre)).filter(Boolean);
        if (nombres.length) localStorage.setItem('kajaCategorias', JSON.stringify(nombres));
        resumen.categorias = nombres.length;
      }
    } catch (e) {}
    return { ok: true, resumen };
  }
  function ensureBadge() {
    let b = document.getElementById('kaja-conexion-badge');
    if (b) return b;
    b = document.createElement('div');
    b.id = 'kaja-conexion-badge';
    b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9999;font:12px Inter,system-ui;padding:7px 11px;border-radius:999px;background:#0f172a;color:#e2e8f0;border:1px solid rgba(148,163,184,.35);';
    b.textContent = 'KAJA: verificando servidor…';
    document.body.appendChild(b);
    return b;
  }
  async function pintarEstado() {
    const badge = ensureBadge();
    const h = await health();
    badge.textContent = (h && h.ok) ? '● KAJA servidor conectado' : '○ KAJA sin servidor (modo demo local)';
    return h;
  }
  if (window.KajaApi) { window.KajaApi.health = health; window.KajaApi.syncCache = syncCache; window.KajaApi.pintarEstado = pintarEstado; }
  let ultimo = localStorage.getItem('token') || '';
  setInterval(async () => {
    const t = localStorage.getItem('token') || '';
    if (t && t !== ultimo) { ultimo = t; try { await syncCache(); } catch (e) {} }
    if (!t) ultimo = '';
  }, 2500);
  document.addEventListener('DOMContentLoaded', () => {
    pintarEstado();
    setInterval(pintarEstado, 15000);
    setTimeout(() => { syncCache().catch(() => {}); }, 3000);
  });
})();
