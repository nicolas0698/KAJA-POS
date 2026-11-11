/**
 * KAJA - PANEL INTERNO (FRONTEND).
 * FUNCIONES PEQUENAS, NOMBRES CLAROS Y SIN CODIGO DUPLICADO.
 * - LOGIN EMPRESA + LOGIN USUARIO CON JWT (VER JS/API.JS Y KAJA-SERVER).
 * - DASHBOARD CON 4 KPIS + VISOR ESTADISTICO (BARRAS, LINEA, PASTEL, HISTOGRAMA, DISPERSION, CAJA).
 * - VENTAS, INVENTARIO, EMPRESAS, USUARIOS Y ROLES CONSUMEN LA API REAL.
 * - LOGO UNICO EN TODOS LOS LOGINS CON TAMANO RESPONSIVE.
 */
const app = document.getElementById('app');
/* BASE DE LA API DEL BACKEND KAJA */
function getApiBase() {
  const configured = (window.KAJA_CONFIG && window.KAJA_CONFIG.apiBase) || window.__KAJA_API_BASE__ || '';
  if (configured) {
    return String(configured).replace(/\/+$/, '');
  }
  if (window.location.protocol !== 'file:') {
    return `${window.location.origin}/api`;
  }
  return 'http://localhost:3000/api';
}

const state = {
  companyValidated: false,
  usuariosEmpresa: [],
  token: null,
  user: null,
  role: null,
  loginMode: 'select'
};

const DEFAULT_NIT = '900000001-1';
const DEFAULT_COMPANY_NAME = 'Sin empresa activa';

function getActiveCompanyLabel() {
  try {
    const empresaSession = JSON.parse(localStorage.getItem('empresaSession') || 'null');
    const nombre = empresaSession && (empresaSession.nombre || empresaSession.nit) ? (empresaSession.nombre || 'Empresa activa') : '';
    return String(nombre || '').trim() || DEFAULT_COMPANY_NAME;
  } catch (error) {
    return DEFAULT_COMPANY_NAME;
  }
}
const DEFAULT_CATEGORIES = ['Panadería', 'Bebidas', 'Carnes', 'Limpieza', 'Abarrotes', 'General'];

/* NOMBRE DEL USUARIO EN SESION (CAJERO QUE ATIENDE LA VENTA) */
function getActiveUserLabel() {
  try {
    const ses = JSON.parse(localStorage.getItem('kajaSessionUser') || '{}');
    return String(ses.nombre || ses.username || ses.usuario || state.user || '').trim() || 'Usuario KAJA';
  } catch (error) {
    return 'Usuario KAJA';
  }
}

/* ESCAPA TEXTO ANTES DE METERLO EN innerHTML (XSS).
   Cualquier dato que venga de la API o del usuario (nombres de producto,
   categoria, empresa, usuario, factura...) debe pasar por aqui. */
function escapeHtml(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ==========================================================
   PLAN DE LA EMPRESA EN SESION (fase 3 — plan PRO).
   Lo guarda el login en empresaSession. Si no hay plan guardado
   se asume FREE: nunca se asume PRO por seguridad.
   ========================================================== */
function getPlanEmpresa() {
  try {
    const empresaSession = JSON.parse(localStorage.getItem('empresaSession') || 'null');
    const plan = String((empresaSession && empresaSession.plan) || 'FREE').toUpperCase();
    return plan === 'PRO' ? 'PRO' : 'FREE';
  } catch (error) {
    return 'FREE';
  }
}

function esPlanPro() {
  return !isGuestSession() && getPlanEmpresa() === 'PRO';
}

function getLimiteUsuariosEmpresa() {
  try {
    const empresaSession = JSON.parse(localStorage.getItem('empresaSession') || '{}');
    const limite = Number(empresaSession?.limite_usuarios);
    return Number.isFinite(limite) && limite > 0 ? limite : 3;
  } catch (error) {
    return 3;
  }
}

function limpiarInventarioDemo() {
  const demoKeys = ['kajaProductosGuest', 'kajaProductos'];
  demoKeys.forEach((key) => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(raw)) return;
      const tieneDemo = raw.some((item) => item && (
        String(item.codigo || '').startsWith('INV-') ||
        String(item.nombre || '').includes('Muestra') ||
        String(item.descripcion || '').includes('ejemplo')
      ));
      if (tieneDemo) localStorage.setItem(key, JSON.stringify([]));
    } catch (error) {
      console.warn('No se pudo limpiar demo inventario:', error);
    }
  });
}

function isGuestSession() {
  const role = String(state.role || localStorage.getItem('kajaSessionRole') || '').toUpperCase();
  return role === 'INVITADO' || localStorage.getItem('kajaGuestMode') === '1';
}

/* ACCIONES EXCLUSIVAS DEL DESARROLLADOR.
   Crear, editar, activar/desactivar y eliminar empresas quedan reservadas
   a este rol: el resto de usuarios solo consulta la lista. */
function esDesarrollador() {
  const sesion = JSON.parse(localStorage.getItem('kajaSessionUser') || '{}');
  const rol = String(state.role || sesion.rol || localStorage.getItem('kajaSessionRole') || '').toUpperCase();
  return rol === 'DESARROLLADOR' || rol === 'DEVELOPER';
}

/* ID DE LA EMPRESA DEL USUARIO ACTUAL.
   Se lee del JWT firmado (no de datos del cliente) para que coincida
   exactamente con lo que valida el backend. */
function getMiEmpresaId() {
  try {
    const token = localStorage.getItem('token') || state.token || '';
    const parte = String(token).split('.')[1];
    if (!parte) return null;
    let base64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';
    const bin = atob(base64);
    let json = '';
    for (let i = 0; i < bin.length; i++) {
      json += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
    }
    const datos = JSON.parse(decodeURIComponent(json));
    return datos.empresa_id === undefined ? null : datos.empresa_id;
  } catch (error) {
    return null;
  }
}

/* El administrador solo gestiona SU empresa; el desarrollador, todas. */
function puedeGestionarEmpresa(empresaId) {
  if (esDesarrollador()) return true;
  const mio = getMiEmpresaId();
  if (mio === null || mio === undefined) return false;
  return String(mio) === String(empresaId);
}

function setGuestSession() {
  state.role = 'INVITADO';
  state.user = 'Invitado';
  state.token = null;
  localStorage.setItem('kajaSessionRole', 'INVITADO');
  localStorage.setItem('kajaGuestMode', '1');
  localStorage.setItem('kajaSessionUser', JSON.stringify({ username: 'invitado', nombre: 'Invitado', rol: 'INVITADO' }));
  localStorage.removeItem('token');
}

const STORAGE_KEYS = {
  categorias: 'kajaCategorias'
};

function getStorageCollection(key, fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch (error) {
    console.warn(`No se pudo leer ${key}:`, error);
  }

  localStorage.setItem(key, JSON.stringify(fallback));
  return JSON.parse(JSON.stringify(fallback));
}

function setStorageCollection(key, items) {
  const normalized = Array.isArray(items) ? items : [];
  localStorage.setItem(key, JSON.stringify(normalized));
  return normalized;
}

function getCategoriasDisponibles() {
  return getStorageCollection(STORAGE_KEYS.categorias, DEFAULT_CATEGORIES);
}

function normalizeCategoriaRecords(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw && raw.data)
      ? raw.data
      : Array.isArray(raw && raw.rows)
        ? raw.rows
        : [];

  return list
    .map((categoria) => {
      if (typeof categoria === 'string') {
        const nombre = String(categoria).trim();
        return nombre ? { id: null, nombre, icono: inferCategoryIcon(nombre) } : null;
      }
      if (categoria && typeof categoria === 'object') {
        const nombre = String(categoria.nombre || categoria.categoria || categoria.label || '').trim();
        return nombre ? { id: categoria.id || null, nombre, icono: categoria.icono || inferCategoryIcon(nombre) } : null;
      }
      return null;
    })
    .filter(Boolean);
}

function guardarCategorias(categorias) {
  const limpia = [...new Set((categorias || []).map((categoria) => String(categoria).trim()).filter(Boolean))];
  const finalCategorias = limpia.length ? limpia : [...DEFAULT_CATEGORIES];
  return setStorageCollection(STORAGE_KEYS.categorias, finalCategorias);
}

/* LEE UN ARCHIVO DEL DISCO COMO BASE64 (para mandarlo dentro del JSON) */
function leerComoBase64(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = () => reject(new Error('No se pudo leer el archivo'));
    lector.onload = () => {
      const resultado = String(lector.result || '');
      /* Se quita el prefijo data URL si el navegador lo agrega */
      resolve(resultado.includes(',') ? resultado.split(',')[1] : resultado);
    };
    lector.readAsDataURL(archivo);
  });
}

function getLastInvoice() {
  try {
    const invoice = JSON.parse(sessionStorage.getItem('kajaFacturaActual') || 'null');
    return invoice && typeof invoice === 'object' ? invoice : null;
  } catch (error) {
    return null;
  }
}

function saveLastInvoice(factura) {
  if (!factura) {
    sessionStorage.removeItem('kajaFacturaActual');
    return;
  }
  sessionStorage.setItem('kajaFacturaActual', JSON.stringify(factura));
}

function getInventoryProducts() {
  try {
    const productos = JSON.parse(localStorage.getItem('kajaProductos') || '[]');
    return Array.isArray(productos) ? productos : [];
  } catch (error) {
    return [];
  }
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });
}

/* TOASTS KAJA: REEMPLAZA ALERT BLOQUEANTE, SIEMPRE COMPLETO Y SIN DEJAR A MEDIAS */
function toastKaja(msg, tipo = 'ok') {
  let wrap = document.getElementById('kajaToasts');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'kajaToasts';
    wrap.style.cssText = 'position:fixed;top:16px;right:16px;z-index:9999;display:flex;flex-direction:column;gap:8px;';
    document.body.appendChild(wrap);
    const st = document.createElement('style');
    st.textContent = '.kaja-toast{background:#0f172a;border:1px solid rgba(250,204,21,.5);color:#f8fafc;padding:10px 14px;border-radius:12px;font-size:.82rem;box-shadow:0 12px 24px rgba(0,0,0,.4);animation:kajaIn .25s ease;max-width:320px;}.kaja-toast.ok{border-color:rgba(52,211,153,.6);}.kaja-toast.err{border-color:rgba(248,113,113,.7);background:#1a0f14;}.kaja-toast.warn{border-color:rgba(250,204,21,.7);}@keyframes kajaIn{from{opacity:0;transform:translateX(20px);}to{opacity:1;transform:none;}}';
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'kaja-toast ' + tipo;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* CONFIRMACION NATIVA (mantiene el comportamiento actual de confirm()) */
function confirmKaja(mensaje) { return window.confirm(mensaje); }

/* AVISO SIN BLOQUEAR: sustituye al aviso nativo bloqueante */
function alertKaja(mensaje) { toastKaja(String(mensaje || ''), 'warn'); }

/* INPUT MODAL QUE DEVUELVE UNA PROMESA (sustituye al prompt nativo).
   Devuelve el texto escrito o null si se cancela. */
function promptKaja(titulo, valorPorDefecto = '') {
  return new Promise((resolver) => {
    const overlay = document.createElement('div');
    overlay.className = 'prompt-kaja-overlay';
    overlay.innerHTML = `
      <div class="prompt-kaja-card" role="dialog" aria-modal="true">
        <h3 class="prompt-kaja-titulo">${escapeHtml(titulo)}</h3>
        <input class="prompt-kaja-input" type="text" value="${escapeHtml(valorPorDefecto)}" />
        <div class="prompt-kaja-acciones">
          <button type="button" class="prompt-kaja-cancelar">Cancelar</button>
          <button type="button" class="prompt-kaja-aceptar">Aceptar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const input = overlay.querySelector('.prompt-kaja-input');
    const cerrar = (valor) => {
      document.removeEventListener('keydown', alPulsarTecla, true);
      overlay.remove();
      resolver(valor);
    };
    const alPulsarTecla = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); cerrar(null); }
      if (event.key === 'Enter') { event.preventDefault(); cerrar(input.value); }
    };

    overlay.querySelector('.prompt-kaja-cancelar')?.addEventListener('click', () => cerrar(null));
    overlay.querySelector('.prompt-kaja-aceptar')?.addEventListener('click', () => cerrar(input.value));
    overlay.addEventListener('click', (event) => { if (event.target === overlay) cerrar(null); });
    document.addEventListener('keydown', alPulsarTecla, true);

    input.focus();
    input.select();
  });
}

function getEmpresaLabel() {
  return getActiveCompanyLabel();
}

function startClock() {
  const clockEl = document.getElementById('clock');
  if (!clockEl) return;

  const update = () => {
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
  };

  update();
  setInterval(update, 30000);
}

/* ICONO DE CATEGORIA: devuelve una clase de Font Awesome segun el nombre.
   Antes usaba emojis con un fallback aleatorio por hash, que ponia iconos sin
   sentido (una categoria "Lacteos" podia recibir un carro o una pesa). Ahora
   todo es Font Awesome (consistente en todos los sistemas) con fallback fijo. */
function inferCategoryIcon(nombre = '') {
  const clean = String(nombre || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase();
  if (!clean) return 'fa-solid fa-tag';

  /* Orden importa: lo mas especifico primero para evitar falsas coincidencias. */
  const iconMap = [
    { keys: ['cafe', 'cafeteria', 'coffee', 'espresso', 'teteria', 'bebida caliente'], icon: 'fa-solid fa-mug-hot' },
    { keys: ['cerveza', 'licor', 'bar', 'cerveceria'], icon: 'fa-solid fa-beer-mug-empty' },
    { keys: ['vino'], icon: 'fa-solid fa-wine-glass' },
    { keys: ['bebida', 'gaseosa', 'jugo', 'refresco', 'energizante', 'soda'], icon: 'fa-solid fa-bottle-water' },
    { keys: ['agua'], icon: 'fa-solid fa-droplet' },
    { keys: ['lacteo', 'leche', 'queso', 'yogur', 'mantequilla'], icon: 'fa-solid fa-cheese' },
    { keys: ['pollo', 'carne', 'carniceria', 'cerdo', 'parrilla', 'pescado', 'embutido'], icon: 'fa-solid fa-drumstick-bites' },
    { keys: ['pizza'], icon: 'fa-solid fa-pizza-slice' },
    { keys: ['hamburguesa', 'sandwich', 'perro caliente'], icon: 'fa-solid fa-burger' },
    { keys: ['pan', 'panaderia', 'pasteleria', 'reposteria', 'galleta'], icon: 'fa-solid fa-bread-slice' },
    { keys: ['helado', 'postre', 'dulce', 'confiteria', 'chocolate'], icon: 'fa-solid fa-ice-cream' },
    { keys: ['comida', 'restaurante', 'alimento', 'snack', 'cocinado'], icon: 'fa-solid fa-utensils' },
    { keys: ['fruta', 'verdura', 'hortaliza', 'vegetal', 'ensalada'], icon: 'fa-solid fa-carrot' },
    { keys: ['arroz', 'grano', 'cereal', 'harina', 'pasta'], icon: 'fa-solid fa-wheat-awn' },
    { keys: ['limpieza', 'aseo', 'detergente', 'lavanderia', 'desinfectante'], icon: 'fa-solid fa-pump-soap' },
    { keys: ['higiene', 'shampoo', 'jabon', 'cuidado personal'], icon: 'fa-solid fa-soap' },
    { keys: ['papel', 'libreria', 'papeleria', 'escritorio', 'oficina', 'utiles'], icon: 'fa-solid fa-book' },
    { keys: ['electronica', 'tecnologia', 'computador', 'celular', 'audio', 'tv', 'monitor', 'informatica', 'software'], icon: 'fa-solid fa-laptop' },
    { keys: ['herramienta', 'ferreteria', 'construccion', 'tornillo'], icon: 'fa-solid fa-screwdriver-wrench' },
    { keys: ['hogar', 'muebles', 'decoracion', 'dormitorio', 'menaje'], icon: 'fa-solid fa-couch' },
    { keys: ['salud', 'medicamento', 'farmacia', 'vitamina', 'drogueria'], icon: 'fa-solid fa-pills' },
    { keys: ['juguete', 'nino', 'bebe', 'infantil'], icon: 'fa-solid fa-baby-carriage' },
    { keys: ['deporte', 'fitness', 'gym', 'gimnasio', 'bicicleta'], icon: 'fa-solid fa-dumbbell' },
    { keys: ['balon', 'futbol', 'deportivo'], icon: 'fa-solid fa-futbol' },
    { keys: ['automotriz', 'auto', 'vehiculo', 'moto', 'llanta', 'repuesto'], icon: 'fa-solid fa-car' },
    { keys: ['gasolina', 'combustible', 'aceite motor'], icon: 'fa-solid fa-gas-pump' },
    { keys: ['perfumeria', 'cosmetico', 'belleza', 'maquillaje'], icon: 'fa-solid fa-spray-can-sparkles' },
    { keys: ['animal', 'mascota', 'perro', 'gato', 'veterinaria'], icon: 'fa-solid fa-paw' },
    { keys: ['ropa', 'vestido', 'camisa', 'pantalon', 'moda', 'textil', 'confeccion'], icon: 'fa-solid fa-shirt' },
    { keys: ['calzado', 'zapato', 'tenis', 'bota'], icon: 'fa-solid fa-shoe-prints' },
    { keys: ['agricola', 'semilla', 'abono', 'plaguicida'], icon: 'fa-solid fa-seedling' },
    { keys: ['general', 'varios', 'base', 'principal', 'otros'], icon: 'fa-solid fa-box' }
  ];

  const matched = iconMap.find((entry) => entry.keys.some((key) => clean.includes(key)));
  return matched ? matched.icon : 'fa-solid fa-tag';
}

/* Pinta el badge de categoria. Acepta tanto clases Font Awesome (fa-...)
   como valores viejos en texto/emoji, para no romper categorias ya creadas. */
function renderCategoryBadge(icono, nombre = '') {
  const etiqueta = String(nombre || 'Categoria').replace(/"/g, '&quot;');
  let value = String(icono || '').trim();
  if (!value) value = inferCategoryIcon(nombre);
  if (/^fa[srlb]?\s+fa-|^fa-/.test(value)) {
    return `<span class="category-badge-icon" aria-label="${etiqueta}"><i class="${escapeHtml(value)}" aria-hidden="true"></i></span>`;
  }
  return `<span class="category-badge-icon" aria-label="${etiqueta}">${escapeHtml(value)}</span>`;
}

/* TITULOS DE CADA SECCION.
   Antes el encabezado decia siempre "Panel KAJA", repetido justo debajo del
   logo KAJA de la barra lateral. Ahora el titulo muestra la seccion activa,
   asi el nombre de la marca aparece una sola vez (en el logo). */
const TITULOS_SECCION = {
  dashboard: 'Dashboard',
  ventas: 'Ventas',
  inventario: 'Inventario',
  turnos: 'Turnos',
  empresas: 'Empresas',
  usuarios: 'Usuarios',
  roles: 'Roles',
  developer: 'Desarrollador web'
};

function marcarSeccionActiva(seccion) {
  document.querySelectorAll('.menu-item').forEach((btn) => {
    const activa = btn.getAttribute('data-section') === seccion;
    btn.classList.toggle('active', activa);
    btn.setAttribute('aria-selected', String(activa));
  });
  const titulo = document.getElementById('seccionTitulo');
  const subtitulo = document.getElementById('seccionSubtitulo');
  const top = document.getElementById('globalTopBar');
  const guestMode = isGuestSession();
  const infoSeccion = {
    dashboard: ['Dashboard', guestMode ? 'Vista limitada para invitado' : 'Control central de operación, seguridad y negocio'],
    ventas: ['Punto de venta', 'Venta rápida con facturación y reportes por caja'],
    inventario: ['Inventario', 'Productos registrados en la empresa'],
    turnos: ['Turnos', 'Gestión de turnos del equipo'],
    empresas: ['Empresas', 'Gestión de compañías'],
    usuarios: ['Usuarios', 'Accesos y permisos del sistema'],
    roles: ['Roles', 'Permisos por perfil'],
    developer: ['Desarrollador web', 'Acceso total y configuración avanzada']
  };
  const [tit, sub] = infoSeccion[seccion] || [TITULOS_SECCION[seccion] || 'Panel', ''];
  if (titulo) titulo.textContent = tit;
  if (subtitulo) subtitulo.textContent = sub;
  // Ventas, inventario, turnos, empresas, usuarios, roles y developer usan encabezado unificado dentro del contenido
  if (top) top.classList.toggle('is-hidden', ['ventas', 'inventario', 'turnos', 'empresas', 'usuarios', 'roles', 'developer'].includes(seccion));
}

function renderDashboard() {
  const guestMode = isGuestSession();
  /* NAVEGACION CON TECLADO: cada seccion del menu es un boton real, para
     poder recorrerla con TAB y activarla con Enter o Espacio.
     El menu va en grupos con icono para escanearlo rapido de un vistazo. */
  const item = (seccion, icono, texto, activa, soloPro = false) => `
      <li>
        <button type="button" class="menu-item${activa ? ' active' : ''}" data-section="${seccion}" role="tab" aria-selected="${activa ? 'true' : 'false'}">
          <i class="fa-solid ${icono}"></i><span>${texto}</span>${soloPro ? '<span class="menu-pro-badge" title="Disponible en el plan PRO">PRO</span>' : ''}
        </button>
      </li>`;

  const grupo = (titulo, items) => `
      <li class="menu-group" role="presentation">
        <span class="menu-group-title">${titulo}</span>
        <ul class="menu-group-list">${items}</ul>
      </li>`;

  const menuItems = guestMode
    ? `<ul class="menu" role="tablist" aria-label="Secciones del panel">
        ${grupo('Consulta', item('dashboard', 'fa-chart-pie', 'Dashboard', true) + item('inventario', 'fa-boxes-stacked', 'Inventario', false))}
      </ul>
      <ul class="menu menu-foot"><li><button type="button" id="logout"><i class="fa-solid fa-right-from-bracket"></i><span>Cerrar sesión</span></button></li></ul>`
    : `<ul class="menu" role="tablist" aria-label="Secciones del panel">
        ${grupo('Operación', item('dashboard', 'fa-chart-pie', 'Dashboard', true) + item('ventas', 'fa-cash-register', 'Ventas', false) + item('inventario', 'fa-boxes-stacked', 'Inventario', false) + item('turnos', 'fa-calendar-days', 'Turnos', false, !esPlanPro()))}
        ${grupo('Administración', item('empresas', 'fa-building', 'Empresas', false) + item('usuarios', 'fa-users', 'Usuarios', false) + item('roles', 'fa-user-shield', 'Roles', false))}
        ${grupo('Sistema', item('developer', 'fa-code', 'Desarrollador web', false))}
      </ul>
      <ul class="menu menu-foot"><li><button type="button" id="logout"><i class="fa-solid fa-right-from-bracket"></i><span>Cerrar sesión</span></button></li></ul>`;

  app.innerHTML = `
    <section class="dashboard">
      <aside class="sidebar">
        <div class="sidebar-brand">
          <img src="../landing/assets/logo-kaja.png" alt="Logo KAJA" class="sidebar-logo" style="width: 130px; height: auto; object-fit: contain; filter: brightness(0) invert(1);" />
        </div>

        <div class="empresa-indicator" title="Empresa con la que estás trabajando">
          <div class="empresa-indicator-row">
            <div class="mini-brand-mark neutral"><i class="fa-solid fa-building" style="color: #ffffff;"></i></div>
            <strong>${escapeHtml(getEmpresaLabel())}</strong>
          </div>
        </div>

        ${menuItems}
      </aside>

      <main class="main">
        <div class="top" id="globalTopBar">
          <div>
            <h1 id="seccionTitulo">Panel</h1>
            <p id="seccionSubtitulo">${guestMode ? 'Vista limitada para invitado' : 'Control central de operación, seguridad y negocio'}</p>
          </div>

          <div class="top-actions">
            <div class="developer-badge" title="Sesión activa">
              <i class="fa-solid fa-circle-user"></i>
              <div>
                <span>${escapeHtml(guestMode ? 'Invitado' : (state.role || 'USUARIO'))}</span>
                <strong>${escapeHtml(getActiveUserLabel())}</strong>
              </div>
            </div>
          </div>
        </div>
        <div id="content"></div>
      </main>
    </section>
  `;

  document.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      const section = item.getAttribute('data-section');
      marcarSeccionActiva(section);
      loadSection(section);
    });
  });

  /* FLECHAS del teclado: suben y bajan por el menu sin usar el mouse. */
  const menuButtons = Array.from(document.querySelectorAll('.menu-item'));
  menuButtons.forEach((item, indice) => {
    item.addEventListener('keydown', (event) => {
      let destino = null;
      if (event.key === 'ArrowDown') destino = menuButtons[(indice + 1) % menuButtons.length];
      if (event.key === 'ArrowUp') destino = menuButtons[(indice - 1 + menuButtons.length) % menuButtons.length];
      if (event.key === 'Home') destino = menuButtons[0];
      if (event.key === 'End') destino = menuButtons[menuButtons.length - 1];
      if (!destino) return;
      event.preventDefault();
      destino.focus();
    });
  });

  document.getElementById('logout')?.addEventListener('click', () => {
    localStorage.removeItem('token');
    localStorage.removeItem('kajaGuestMode');
    localStorage.removeItem('kajaSessionRole');
    state.companyValidated = false;
    state.token = null;
    state.user = null;
    state.role = null;
    renderLogin();
  });

  loadSection('dashboard');
}

/* VISOR ESTADISTICO: UN GRAFICO VISIBLE CON SELECTOR MANUAL Y ROTACION AUTOMATICA CON BARRA DE TIEMPO */
let kajaStatActual = 'barras'; let kajaStatTimer = null; let kajaStatProg = 0;
/* PALETA SUIZA: un solo acento (amarillo KAJA) + grises neutros, sin degradados ni sombras.
   Se declara a nivel de modulo para que todas las graficas usen exactamente los mismos tonos. */
const KAJA_PALETA = {
  acento: '#facc15',
  acentoSuave: 'rgba(250,204,21,.14)',
  acentoHover: 'rgba(250,204,21,.26)',
  neutro: 'rgba(148,163,184,.34)',
  neutroHover: 'rgba(203,213,225,.62)',
  texto: '#cbd5e1',
  tinta: '#0b1220'
};
const KAJA_STAT_META = { barras: ['Barras por categoría', 'Comparar valores', 'Barras rectangulares para comparar valores entre categorías.'], linea: ['Línea en el tiempo', 'Tendencia', 'Puntos unidos por líneas: cambio numérico en el tiempo.'], pastel: ['Circular / Pastel', 'Proporción', 'Porciones del total por categoría.'], histograma: ['Histograma precios', 'Intervalos', 'Barras juntas por intervalos de precio.'], dispersion: ['Dispersión', 'Stock vs Precio', 'Puntos en plano cartesiano: relación stock-precio.'], caja: ['Caja / Boxplot precios', 'Mediana y cuartiles', 'Mediana, cuartiles y extremos.'] };
function dibujarEstadisticasKaja(report) {
  if (!window.Chart) return;
  const porCat = (report && report.ventas_por_categoria) || [];
  const porDia = (report && report.ventas_por_dia) || [];
  const top = (report && report.top_productos) || [];
  const kpis = (report && report.kpis) || {};
  const inv = JSON.parse(localStorage.getItem('kajaProductos') || '[]');
  /* GUARDA DATOS IMPORTANTES PARA EL VISOR: INGRESOS, TENDENCIA Y TOP */
  window._kajaStats = { porCat, porDia, inv, top, kpis };
  mostrarStatKaja(kajaStatActual);
  activarBotonesStatKaja();
}
function mostrarStatKaja(tipo) {
  kajaStatActual = tipo;
  const datos = window._kajaStats || { porCat: [], porDia: [], inv: [], top: [], kpis: {} };
  const meta = KAJA_STAT_META[tipo] || KAJA_STAT_META.barras;
  const titulo = document.getElementById('statViewerTitle'); const tag = document.getElementById('statViewerTag'); const desc = document.getElementById('statViewerDesc');
  if (titulo) titulo.textContent = meta[0]; if (tag) tag.textContent = meta[1]; if (desc) desc.textContent = meta[2];
  document.querySelectorAll('.kaja-viewer-nav [data-stat]').forEach((b) => b.classList.toggle('active', b.dataset.stat === tipo));
  const canvas = document.getElementById('statViewer'); const box = document.getElementById('statBoxplot'); const txt = document.getElementById('statBoxplotTxt');
  const esCaja = tipo === 'caja';
  if (canvas) canvas.style.display = esCaja ? 'none' : 'block';
  if (box) box.style.display = esCaja ? 'flex' : 'none';
  if (txt) txt.style.display = esCaja ? 'block' : 'none';
  if (desc) desc.style.display = esCaja ? 'none' : 'block';
  if (esCaja) { dibujarCajaKaja(datos.inv); return; }
  if (!canvas || !window.Chart) return;
  if (canvas._chart) canvas._chart.destroy();
  /* PALETA SUIZA (ver KAJA_PALETA arriba): un acento y grises, sin degradados */
  const ACENTO = KAJA_PALETA.acento;
  const ACENTO_SUAVE = KAJA_PALETA.acentoSuave;
  const gradAzul = ACENTO_SUAVE;
  const gradOro = ACENTO_SUAVE;
  const gradVerde = 'transparent';
  /* ESTILO "SUIZO": paleta monocroma, sin degradados ni sombras, rejilla minima,
   trazo fino y mucho aire. Tipografia pequena, mayusculas espaciadas y mucho blanco. */
const base = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 420, easing: 'easeOutQuart' },
  layout: { padding: { top: 8, right: 12, bottom: 0, left: 4 } },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: 'rgba(2,6,23,.96)',
      borderColor: 'rgba(148,163,184,.28)',
      borderWidth: 1,
      cornerRadius: 4,
      titleColor: '#f8fafc',
      titleFont: { size: 11, weight: '600', family: 'Inter, system-ui, sans-serif' },
      bodyColor: '#cbd5e1',
      bodyFont: { size: 11, weight: '400', family: 'Inter, system-ui, sans-serif' },
      padding: 10,
      displayColors: false,
      callbacks: { label: (c) => ' ' + formatMoney(c.parsed.y ?? c.parsed ?? c.raw) }
    }
  },
  scales: {
    x: {
      grid: { display: false },
      border: { color: 'rgba(148,163,184,.22)' },
      ticks: { color: '#cbd5e1', font: { size: 10, weight: '500', letterSpacing: '.08em' }, padding: 6, maxRotation: 0, autoSkip: true }
    },
    y: {
      beginAtZero: true,
      grid: { color: 'rgba(148,163,184,.10)', drawTicks: false },
      border: { display: false, dash: [2, 3] },
      ticks: { color: '#cbd5e1', font: { size: 10, weight: '500' }, padding: 8, maxTicksLimit: 5, callback: (v) => v >= 1000000 ? (v / 1000000).toFixed(1) + 'M' : v >= 1000 ? (v / 1000) + 'k' : v }
    }
  }
};
  let cfg = null;
  if (tipo === 'barras') {
    const hayVentas = (datos.top && datos.top.length && datos.top.some((t) => Number(t.total || 0) > 0)) ||
                      (datos.porCat && datos.porCat.length && datos.porCat.some((c) => Number(c.total || 0) > 0));
    let items = [];
    let dsLabel = 'INGRESOS POR PRODUCTO';
    if (hayVentas) {
      items = (datos.top && datos.top.length ? datos.top : datos.porCat.map((c) => ({ nombre: c.categoria, total: c.total }))).slice(0, 8);
    } else if (datos.inv && datos.inv.length) {
      dsLabel = 'STOCK POR PRODUCTO (INVENTARIO)';
      items = [...datos.inv].sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0)).slice(0, 8).map((p) => ({ nombre: p.nombre, total: Number(p.stock || 0) }));
    }
    cfg = {
      type: 'bar',
      data: {
        labels: items.length ? items.map((c) => (c.nombre || '').slice(0, 16)) : ['Sin productos'],
        datasets: [{
          label: dsLabel,
          data: items.length ? items.map((c) => Number(c.total || 0)) : [0],
          backgroundColor: gradAzul,
          borderColor: ACENTO,
          borderWidth: 1,
          borderRadius: 0,
          hoverBackgroundColor: 'rgba(250,204,21,.26)',
          maxBarThickness: 26
        }]
      },
      options: {
        ...base,
        plugins: {
          ...base.plugins,
          tooltip: {
            ...base.plugins.tooltip,
            callbacks: {
              label: (c) => ' ' + (dsLabel.includes('STOCK') ? (c.parsed.y + ' unidades') : formatMoney(c.parsed.y ?? c.parsed ?? c.raw))
            }
          }
        }
      }
    };
  }
  if (tipo === 'linea') {
    const dias = (datos.porDia && datos.porDia.length) ? datos.porDia : [
      { fecha: 'Hoy', total: Number(datos.kpis?.ventas || 0) }
    ];
    cfg = {
      type: 'line',
      data: {
        labels: dias.map((d) => String(d.fecha).slice(5) || d.fecha),
        datasets: [{
          label: 'VENTAS DIARIAS',
          data: dias.map((d) => Number(d.total || 0)),
          borderColor: ACENTO,
          backgroundColor: gradVerde,
          fill: false,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointBackgroundColor: ACENTO,
          pointBorderColor: '#0f172a',
          borderWidth: 2
        }]
      },
      options: base
    };
  }
  if (tipo === 'pastel') {
    const hayCatVentas = datos.porCat && datos.porCat.length && datos.porCat.some((c) => Number(c.total || 0) > 0);
    let labels = [];
    let vals = [];
    let dsLabel = 'PARTICIPACION EN VENTAS';
    if (hayCatVentas) {
      labels = datos.porCat.map((c) => c.categoria);
      vals = datos.porCat.map((c) => Number(c.total || 0));
    } else if (datos.inv && datos.inv.length) {
      dsLabel = 'STOCK POR CATEGORIA';
      const catMap = {};
      datos.inv.forEach((p) => {
        const c = p.categoria || 'General';
        catMap[c] = (catMap[c] || 0) + Number(p.stock || 1);
      });
      labels = Object.keys(catMap);
      vals = Object.values(catMap);
    } else {
      labels = ['Sin categorias'];
      vals = [1];
    }
    cfg = {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          label: dsLabel,
          data: vals,
          backgroundColor: [KAJA_PALETA.acento, KAJA_PALETA.neutro, 'rgba(250,204,21,.45)', 'rgba(148,163,184,.22)', 'rgba(148,163,184,.14)', 'rgba(148,163,184,.30)', 'rgba(250,204,21,.30)'],
          borderColor: 'rgba(2,6,23,1)',
          borderWidth: 2,
          hoverOffset: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        animation: { animateRotate: true, duration: 480 },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#cbd5e1', boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'rect', padding: 14, font: { size: 10, weight: '500', letterSpacing: '.06em' } }
          },
          tooltip: {
            backgroundColor: 'rgba(2,6,23,.96)',
            borderColor: 'rgba(148,163,184,.28)',
            borderWidth: 1,
            cornerRadius: 4,
            displayColors: false,
            padding: 10,
            callbacks: {
              label: (c) => ' ' + c.label + ': ' + (dsLabel.includes('STOCK') ? (c.parsed + ' und') : formatMoney(c.parsed))
            }
          }
        }
      }
    };
  }
  if (tipo === 'histograma') {
    const precios = (datos.inv || []).map((p) => Number(p.precio || 0)).filter((v) => v > 0);
    if (!precios.length) {
      cfg = { type: 'bar', data: { labels: ['Sin inventario'], datasets: [{ label: 'PRODUCTOS POR RANGO DE PRECIO', data: [0], backgroundColor: gradOro, borderRadius: 0 }] }, options: base };
    } else {
      const min = Math.min(...precios);
      const max = Math.max(...precios);
      const n = Math.min(6, precios.length > 3 ? 5 : Math.max(1, precios.length));
      const w = Math.max(1, (max - min) / n);
      const labels = [];
      const counts = [];
      for (let i = 0; i < n; i++) {
        const a = Math.round(min + i * w);
        const b = Math.round(min + (i + 1) * w);
        const labelA = a >= 1000 ? (a / 1000).toFixed(0) + 'k' : String(a);
        const labelB = b >= 1000 ? (b / 1000).toFixed(0) + 'k' : String(b);
        labels.push('$' + labelA + '-$' + labelB);
        counts.push(precios.filter((v) => v >= a && (i === n - 1 ? v <= b : v < b)).length);
      }
      cfg = { type: 'bar', data: { labels, datasets: [{ label: 'PRODUCTOS POR RANGO DE PRECIO', data: counts, backgroundColor: gradOro, borderRadius: 0, maxBarThickness: 30 }] }, options: base };
    }
  }
  if (tipo === 'dispersion') {
    const pts = (datos.inv || []).slice(0, 80).map((p) => ({ x: Number(p.stock || 0), y: Number(p.precio || 0), nombre: p.nombre }));
    cfg = {
      type: 'bubble',
      data: {
        datasets: [{
          label: 'STOCK VS PRECIO (TAMAÑO = VALOR EN INVENTARIO)',
          data: pts.length ? pts.map((p) => ({ x: p.x, y: p.y, r: Math.max(4, Math.min(14, ((p.x * p.y) / 1000000) * 3 + 4)) })) : [{ x: 0, y: 0, r: 0 }],
          backgroundColor: 'rgba(250,204,21,.42)',
          borderColor: ACENTO,
          borderWidth: 1
        }]
      },
      options: {
        ...base,
        scales: {
          x: {
            beginAtZero: true,
            title: { display: true, text: 'STOCK DISPONIBLE', color: '#cbd5e1', font: { size: 10, weight: '500', letterSpacing: '.12em' } },
            ticks: { color: '#cbd5e1', font: { size: 10 } },
            grid: { display: false },
            border: { color: 'rgba(148,163,184,.22)' }
          },
          y: {
            beginAtZero: true,
            title: { display: true, text: 'PRECIO UNITARIO', color: '#cbd5e1', font: { size: 10, weight: '500', letterSpacing: '.12em' } },
            ticks: { color: '#cbd5e1', font: { size: 10 }, callback: (v) => '$' + (v / 1000) + 'k' },
            grid: { color: 'rgba(148,163,184,.10)', drawTicks: false },
            border: { display: false }
          }
        }
      }
    };
  }
  if (cfg) canvas._chart = new Chart(canvas, cfg);
}
function dibujarCajaKaja(inv) {
  const precios = (inv || []).map((p) => Number(p.precio || 0)).filter((v) => v > 0);
  const box = document.getElementById('statBoxplot'); const txt = document.getElementById('statBoxplotTxt');
  if (!precios.length || !box) return;
  const s = [...precios].sort((a, b) => a - b); const q = (p) => s[Math.floor((s.length - 1) * p)];
  const min = s[0]; const max = s[s.length - 1]; const q1 = q(.25), med = q(.5), q3 = q(.75);
  const iqr = Math.max(1, q3 - q1); const lo = Math.max(min, q1 - 1.5 * iqr); const hi = Math.min(max, q3 + 1.5 * iqr);
  const pct = (v) => Math.max(0, Math.min(100, ((v - min) / Math.max(1, max - min)) * 100));
  box.innerHTML = '<div class="kaja-boxplot-track"><div class="kaja-boxplot-whisker" style="left:' + pct(lo) + '%;width:' + (pct(hi) - pct(lo)) + '%"></div><div class="kaja-boxplot-box" style="left:' + pct(q1) + '%;width:' + Math.max(4, pct(q3) - pct(q1)) + '%"></div><div class="kaja-boxplot-median" style="left:' + pct(med) + '%"></div></div>';
  if (txt) txt.textContent = 'Min ' + Math.round(lo).toLocaleString('es-CO') + ' · Q1 ' + Math.round(q1).toLocaleString('es-CO') + ' · Med ' + Math.round(med).toLocaleString('es-CO') + ' · Q3 ' + Math.round(q3).toLocaleString('es-CO') + ' · Max ' + Math.round(hi).toLocaleString('es-CO');
}
function activarBotonesStatKaja() {
  document.querySelectorAll('.kaja-viewer-nav [data-stat]').forEach((b) => {
    if (b._kaja) return; b._kaja = true;
    b.addEventListener('click', () => { detenerAutoStatKaja(); mostrarStatKaja(b.dataset.stat); });
  });
  const auto = document.getElementById('statAutoBtn');
  if (auto && !auto._kaja) { auto._kaja = true; auto.addEventListener('click', () => { if (kajaStatTimer) detenerAutoStatKaja(); else iniciarAutoStatKaja(); }); }
}
function iniciarAutoStatKaja() {
  detenerAutoStatKaja();
  const orden = ['barras', 'linea', 'pastel', 'histograma', 'dispersion', 'caja'];
  const btn = document.getElementById('statAutoBtn'); if (btn) btn.textContent = 'Pausar ⏸';
  kajaStatProg = 0;
  kajaStatTimer = setInterval(() => {
    kajaStatProg += 1;
    const bar = document.getElementById('statRotateBar'); if (bar) bar.style.width = Math.min(100, kajaStatProg) + '%';
    if (kajaStatProg >= 100) { kajaStatProg = 0; const i = orden.indexOf(kajaStatActual); mostrarStatKaja(orden[(i + 1) % orden.length]); }
  }, 150);
}
function detenerAutoStatKaja() {
  if (kajaStatTimer) clearInterval(kajaStatTimer); kajaStatTimer = null;
  const btn = document.getElementById('statAutoBtn'); if (btn) btn.textContent = 'Auto ▶';
  const bar = document.getElementById('statRotateBar'); if (bar) bar.style.width = '0%';
}

/* OBTIENE PRODUCTOS NORMALIZADOS COMO ARREGLO DESDE LA API */
async function fetchProductosApi() {
  limpiarInventarioDemo();

  if (isGuestSession()) {
    const stored = JSON.parse(localStorage.getItem('kajaProductosGuest') || 'null');
    if (Array.isArray(stored) && stored.length) {
      localStorage.setItem('kajaProductosGuest', JSON.stringify([]));
      return [];
    }
    localStorage.setItem('kajaProductosGuest', JSON.stringify([]));
    return [];
  }

  if (!localStorage.getItem('token')) throw new Error('No hay sesión activa');
  const resp = await KajaApi.productos();
  if (Array.isArray(resp)) return resp;
  if (resp && Array.isArray(resp.data)) return resp.data;
  if (resp && Array.isArray(resp.rows)) return resp.rows;
  return [];
}

async function openCategoryManagerApi() {
  let categorias = [];
  try {
    categorias = normalizeCategoriaRecords(await KajaApi.categorias({ activo: 1 }));
  } catch (error) {
    categorias = normalizeCategoriaRecords(getCategoriasDisponibles());
  }
  if (!categorias.length) categorias = normalizeCategoriaRecords(getCategoriasDisponibles());

  const modalHtml = `
    <div class="modal fade show" tabindex="-1" style="display:block; background: rgba(15,23,42,0.72);">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content" style="background:#0f172a; color:#f8fafc; border:1px solid rgba(250,204,21,0.35); border-radius:18px;">
          <div class="modal-header" style="border-bottom:1px solid rgba(148,163,184,0.18);">
            <h5 class="modal-title">Categorías</h5>
            <button type="button" class="btn-close btn-close-white" data-close-api-category="true" aria-label="Cerrar"></button>
          </div>
          <div class="modal-body">
            <div class="category-input-wrap mb-3">
              <div id="newApiCategoryIconPreview" class="category-preview-icon" aria-live="polite">🏷️</div>
              <input id="newApiCategoryInput" type="text" class="form-control" placeholder="Nueva categoría" maxlength="80">
              <button type="button" class="btn btn-kaja" id="addApiCategoryBtn">Agregar</button>
            </div>
            <div class="table-responsive">
              <table class="table table-dark table-striped table-hover align-middle">
                <thead><tr><th>Nombre</th><th>Productos</th><th>Acciones</th></tr></thead>
                <tbody>
                  ${categorias.map((categoria) => `
                    <tr>
                      <td>
                        <div class="category-name-cell">
                          <span class="category-list-icon">${renderCategoryBadge(categoria.icono || inferCategoryIcon(categoria.nombre), categoria.nombre)}</span>
                          <span>${escapeHtml(categoria.nombre)}</span>
                        </div>
                      </td>
                      <td>${categoria.productos_count || 0}</td>
                      <td>
                        <div class="d-flex gap-2">
                          <button type="button" class="btn btn-sm btn-outline-light" data-api-category-action="edit" data-category-id="${categoria.id}" data-category-name="${escapeHtml(categoria.nombre)}">Editar</button>
                          <button type="button" class="btn btn-sm btn-outline-danger" data-api-category-action="disable" data-category-id="${categoria.id}">Desactivar</button>
                        </div>
                      </td>
                    </tr>
                  `).join('') || '<tr><td colspan="3">No se encontraron registros</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
          <div class="modal-footer" style="border-top:1px solid rgba(148,163,184,0.18);">
            <button type="button" class="btn btn-secondary" data-close-api-category="true">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.querySelector('.modal.show')?.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = document.querySelector('.modal.show');
  const close = () => modal?.remove();
  modal?.querySelectorAll('[data-close-api-category="true"]').forEach((button) => button.addEventListener('click', close));

  const preview = document.getElementById('newApiCategoryIconPreview');
  const input = document.getElementById('newApiCategoryInput');
  const syncPreview = () => {
    if (!preview || !input) return;
    const nombre = input.value.trim();
    preview.innerHTML = renderCategoryBadge(inferCategoryIcon(nombre), nombre || 'Categoría');
  };
  input?.addEventListener('input', syncPreview);
  syncPreview();

  document.getElementById('addApiCategoryBtn')?.addEventListener('click', async () => {
    const nombre = input?.value.trim();
    if (!nombre) return;
    try {
      const icono = inferCategoryIcon(nombre);
      await KajaApi.crearCategoria(nombre, icono);
      close();
      await openCategoryManagerApi();
    } catch (error) { toastKaja(error.message || 'No se pudo completar la acción', 'err'); }
  });

  modal?.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-api-category-action]');
    if (!target) return;
    try {
      if (target.dataset.apiCategoryAction === 'edit') {
        const nombre = await promptKaja('Editar categoría:', target.dataset.categoryName);
        if (nombre?.trim()) {
          const icono = inferCategoryIcon(nombre.trim());
          await KajaApi.actualizarCategoria(target.dataset.categoryId, nombre.trim(), icono);
        }
      } else if (target.dataset.apiCategoryAction === 'disable') {
        if (!confirmKaja('¿Deseas desactivar esta categoría?')) return;
        await KajaApi.cambiarEstadoCategoria(target.dataset.categoryId, false);
      }
      close();
      await openCategoryManagerApi();
    } catch (error) { toastKaja(error.message || 'No se pudo completar la acción', 'err'); }
  });
}

async function openProductModal(producto = null) {
  const editing = Boolean(producto && producto.id);
  let categorias = [];
  let productosExistentes = [];
  /* Se usan los REGISTROS de categoria (id + nombre), no solo los nombres:
     el select debe enviar categoria_id porque es la FK que guarda la agrupacion real. */
  try {
    categorias = normalizeCategoriaRecords(await KajaApi.categorias({ activo: 1 }));
  } catch (error) {
    categorias = normalizeCategoriaRecords(getCategoriasDisponibles());
  }
  if (!categorias.length) categorias = normalizeCategoriaRecords(getCategoriasDisponibles());
  /* "General" como categoria real de la BD duplica la opcion "sin categoria":
     se quita del desplegable para que el usuario no vea dos opciones iguales. */
  categorias = categorias.filter((categoria) => String(categoria.nombre || '').trim().toLowerCase() !== 'general');

  try {
    productosExistentes = await fetchProductosApi();
  } catch (e) {
    productosExistentes = [];
  }

  // Calcular el siguiente número correlativo para el código del producto
  let maxId = 0;
  productosExistentes.forEach((p) => {
    const idNum = Number(p.id || 0);
    if (idNum > maxId) maxId = idNum;
    const match = String(p.codigo || '').match(/PRD-(\d+)/i);
    if (match) {
      const codeNum = parseInt(match[1], 10);
      if (codeNum > maxId) maxId = codeNum;
    }
  });
  const siguienteNum = maxId + 1;
  const generatedProductCode = editing ? (producto?.codigo || '') : `PRD-${String(siguienteNum).padStart(5, '0')}`;

  /* El option guarda el id en value y el nombre en data-nombre.
     Al editar se marca la categoria real del producto (por id y, si no hay, por nombre). */
  const nombreActual = String(producto?.categoria || '').trim().toLowerCase();
  const idActual = Number(producto?.categoria_id || 0) || null;
  const categoriaOptions = [
    '<option value="" data-nombre="General">General (sin categoría)</option>',
    ...categorias.map((categoria) => {
      const id = Number(categoria.id || 0) || '';
      const nombre = categoria.nombre;
      const seleccionada = (idActual && id === idActual) || (!idActual && nombre.toLowerCase() === nombreActual);
      return `<option value="${id}" data-nombre="${escapeHtml(nombre)}" ${seleccionada ? 'selected' : ''}>${escapeHtml(nombre)}</option>`;
    })
  ].join('');

  const modalHtml = `
    <div class="modal fade show" tabindex="-1" style="display:block; background: rgba(15, 23, 42, 0.72);">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content" style="background:#0f172a; color:#f8fafc; border:1px solid rgba(250,204,21,0.35); border-radius:18px;">
          <div class="modal-header" style="border-bottom:1px solid rgba(148,163,184,0.18);">
            <h5 class="modal-title">${editing ? 'Editar producto' : 'Nuevo producto'}</h5>
            <button type="button" class="btn-close btn-close-white" data-close-modal="true" aria-label="Cerrar"></button>
          </div>
          <form id="productForm">
            <div class="modal-body">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label">Código</label>
                  <input type="text" class="form-control" name="codigo" value="${escapeHtml(generatedProductCode)}" ${editing ? 'required' : 'readonly'}>
                </div>
                <div class="col-md-6">
                  <label class="form-label">Nombre</label>
                  <input type="text" class="form-control" name="nombre" value="${escapeHtml(producto?.nombre || '')}" required>
                </div>
                <div class="col-md-6">
                  <label class="form-label d-flex justify-content-between align-items-center">
                    <span>Categoría</span>
                    <button type="button" class="btn btn-link btn-sm p-0 text-warning text-decoration-none" id="clearCategoryBtn" style="font-size:12px;">Quitar / General</button>
                  </label>
                  <select class="form-control" name="categoria">
                    ${categoriaOptions}
                  </select>
                  <input type="text" class="form-control mt-2" name="categoria_manual" placeholder="Agrupar o escribir categoría nueva..." />
                </div>
                <div class="col-md-6">
                  <label class="form-label">Estado</label>
                  <div class="form-check mt-2">
                    <input class="form-check-input" type="checkbox" name="activo" ${Number(producto?.activo ?? 1) === 1 ? 'checked' : ''}>
                    <label class="form-check-label">Activo</label>
                  </div>
                </div>
                <div class="col-12">
                  <label class="form-label">Descripción</label>
                  <textarea class="form-control" name="descripcion" rows="3">${escapeHtml(producto?.descripcion || '')}</textarea>
                </div>
                <div class="col-md-4">
                  <label class="form-label">Precio compra</label>
                  <input type="number" class="form-control" name="precio_compra" min="0" step="0.01" value="${Number(producto?.precio_compra || producto?.precioCompra || 0)}" required>
                </div>
                <div class="col-md-4">
                  <label class="form-label">Precio venta</label>
                  <input type="number" class="form-control" name="precio" min="0" step="0.01" value="${Number(producto?.precio || producto?.precioVenta || 0)}" required>
                </div>
                <div class="col-md-4">
                  <label class="form-label">Stock</label>
                  <input type="number" class="form-control" name="stock" min="0" step="1" value="${Number(producto?.stock || 0)}" required>
                </div>
                <div class="col-md-6">
                  <label class="form-label">Utilidad / Margen</label>
                  <input type="text" class="form-control bg-dark text-warning fw-bold" id="utilidadPreviewCalc" value="$0 (0%)" readonly>
                </div>
                <div class="col-md-6">
                  <label class="form-label">Empresa</label>
                  <input type="text" class="form-control" value="${escapeHtml(getEmpresaLabel())}" readonly>
                </div>
              </div>
            </div>
            <div class="modal-footer" style="border-top:1px solid rgba(148,163,184,0.18);">
              <button type="button" class="btn btn-secondary" data-close-modal="true">Cancelar</button>
              <button type="submit" class="btn btn-kaja">Guardar</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = document.querySelector('.modal.show');
  const close = () => modal?.remove();

  modal.querySelectorAll('[data-close-modal="true"]').forEach((button) => button.addEventListener('click', close));

  modal.querySelector('#clearCategoryBtn')?.addEventListener('click', () => {
    const sel = modal.querySelector('select[name="categoria"]');
    const man = modal.querySelector('input[name="categoria_manual"]');
    if (sel) sel.value = '';
    if (man) man.value = '';
  });

  const calcUtilidad = () => {
    const pc = Number(modal.querySelector('input[name="precio_compra"]')?.value || 0);
    const pv = Number(modal.querySelector('input[name="precio"]')?.value || 0);
    const diff = pv - pc;
    const pct = pv > 0 ? ((diff / pv) * 100).toFixed(1) : '0';
    const utilInput = modal.querySelector('#utilidadPreviewCalc');
    if (utilInput) {
      utilInput.value = `$${diff.toLocaleString('es-CO')} (${pct}%)`;
      utilInput.style.color = diff >= 0 ? '#34d399' : '#f87171';
    }
  };
  modal.querySelector('input[name="precio_compra"]')?.addEventListener('input', calcUtilidad);
  modal.querySelector('input[name="precio"]')?.addEventListener('input', calcUtilidad);
  calcUtilidad();

  modal.querySelector('#productForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const manualCategory = String(form.categoria_manual.value || '').trim();
    const seleccion = form.categoria;
    const selectedId = Number(seleccion.value || 0) || null;
    const selectedName = String(seleccion.selectedOptions?.[0]?.dataset.nombre || '').trim();

    /* Categoria definitiva: la escrita a mano tiene prioridad sobre la del desplegable */
    const normalizedCategory = manualCategory || selectedName;
    const esGeneral = !normalizedCategory || normalizedCategory.toLowerCase() === 'general';

    let categoriaId = selectedId;
    if (manualCategory) {
      /* Categoria nueva escrita a mano: se registra en la BD y se reutiliza */
      const nextCategories = [...new Set([...getCategoriasDisponibles(), manualCategory])];
      guardarCategorias(nextCategories);
      try {
        const createdCategory = await KajaApi.crearCategoria(manualCategory, inferCategoryIcon(manualCategory));
        categoriaId = Number(createdCategory?.id || 0) || categoriaId;
      } catch (error) {
        /* Si la categoria ya existe, el backend la resuelve por nombre */
      }
    }

    const payload = {
      codigo: form.codigo.value.trim() || (editing ? '' : `PRD-${String(siguienteNum).padStart(5, '0')}`),
      nombre: form.nombre.value.trim(),
      categoria_id: esGeneral ? null : categoriaId,
      categoria: esGeneral ? 'General' : normalizedCategory,
      descripcion: form.descripcion.value.trim(),
      precio_compra: Number(form.precio_compra.value || 0),
      precio: Number(form.precio.value || 0),
      stock: Number(form.stock.value || 0),
      activo: form.activo.checked ? 1 : 0
    };

    if (!payload.nombre) {
      toastKaja('ESCRIBE EL NOMBRE DEL PRODUCTO', 'warn');
      return;
    }

    const botonGuardar = form.querySelector('button[type="submit"]');
    if (botonGuardar) { botonGuardar.disabled = true; botonGuardar.textContent = 'Guardando…'; }

    try {
      if (editing) {
        await KajaApi.actualizarProducto(producto.id, payload);
        toastKaja('PRODUCTO ACTUALIZADO CORRECTAMENTE', 'ok');
      } else {
        await KajaApi.crearProducto(payload);
        toastKaja('PRODUCTO REGISTRADO CORRECTAMENTE', 'ok');
      }

      close();
      /* SIEMPRE se relee desde la BD: asi lo agregado aparece y lo borrado desaparece. */
      try {
        const frescos = await fetchProductosApi();
        localStorage.setItem('kajaProductos', JSON.stringify(Array.isArray(frescos) ? frescos : []));
      } catch (errorSync) {
        localStorage.setItem('kajaProductos', '[]');
      }
      loadSection('inventario');
    } catch (error) {
      if (botonGuardar) { botonGuardar.disabled = false; botonGuardar.textContent = 'Guardar'; }
      toastKaja(error.message || 'ERROR AL GUARDAR EL PRODUCTO', 'err');
    }
  });
}

/* ACCIONES DE INVENTARIO: AGREGAR, EDITAR Y ELIMINAR FUNCIONALES CONTRA LA API */
function bindInventoryActions() {
  /* IMPORTANTE: se usa onclick (y no addEventListener) porque estos botones se recrean
     cada vez que loadSection('inventario') vuelve a pintar el contenido. Con addEventListener
     el boton nuevo quedaba sin evento (no se podia agregar producto) y ademas se acumulaban
     listeners duplicados en el mismo boton. onclick reemplaza siempre: nunca duplica ni se pierde. */
  const agregar = document.getElementById('addProductBtn');
  if (agregar) agregar.onclick = () => openProductModal().catch((error) => toastKaja(error.message || 'No se pudo abrir el formulario', 'err'));
  const categorias = document.getElementById('manageCategoriesBtn');
  if (categorias) categorias.onclick = () => openCategoryManagerApi().catch((error) => toastKaja(error.message || 'No se pudieron abrir las categorías', 'err'));
  const exportar = document.getElementById('exportInventoryBtn');
  if (exportar) exportar.onclick = () => KajaApi.exportarInventario().catch((error) => toastKaja(error.message || 'No se pudo exportar', 'err'));

  /* PLANTILLA: descarga un .xlsx vacio con las columnas que espera la importacion */
  const plantillaBtn = document.getElementById('templateInventoryBtn');
  if (plantillaBtn) plantillaBtn.onclick = () => KajaApi.plantillaInventario()
    .catch((error) => toastKaja(error.message || 'No se pudo descargar la plantilla', 'err'));

  /* IMPORTAR INVENTARIO DESDE EXCEL.
     El archivo se lee con FileReader, se pasa a base64 y lo procesa el backend
     (services/inventarioImportService.js), que crea o actualiza segun el codigo. */
  const selectorArchivo = document.getElementById('importInventoryFile');
  const importarBtn = document.getElementById('importInventoryBtn');
  if (selectorArchivo && importarBtn) {
    importarBtn.onclick = () => selectorArchivo.click();
    selectorArchivo.onchange = async () => {
      const archivo = selectorArchivo.files?.[0];
      selectorArchivo.value = '';
      if (!archivo) return;

      const confirmar = confirmKaja(
        `¿Cargar "${archivo.name}"?\n\nLos productos cuyo código ya exista se actualizarán; los demás se crearán.`
      );
      if (!confirmar) return;

      const boton = importarBtn;
      const textoOriginal = boton.innerHTML;
      boton.disabled = true;
      boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cargando...';
      try {
        const base64 = await leerComoBase64(archivo);
        const respuesta = await KajaApi.importarInventario(base64);
        const creados = Number(respuesta.creados || 0);
        const actualizados = Number(respuesta.actualizados || 0);
        const omitidos = Number(respuesta.omitidos || 0);

        toastKaja(`CARGA COMPLETA: ${creados} nuevo(s) y ${actualizados} actualizado(s)`, 'ok');
        if (omitidos) {
          const detalle = (respuesta.errores || []).slice(0, 3).map((e) => `fila ${e.fila}: ${e.mensaje}`).join(' | ');
          toastKaja(`${omitidos} fila(s) omitidas. ${detalle}`, 'warn');
        }

        const frescos = await fetchProductosApi();
        localStorage.setItem('kajaProductos', JSON.stringify(Array.isArray(frescos) ? frescos : []));
        loadSection('inventario');
      } catch (error) {
        toastKaja(error.message || 'NO SE PUDO IMPORTAR EL ARCHIVO', 'err');
      } finally {
        boton.disabled = false;
        boton.innerHTML = textoOriginal;
      }
    };
  }

  /* Badge de sesión: deja claro con qué usuario, rol y empresa se está trabajando */
  const badge = document.getElementById('sessionBadge');
  if (badge) {
    const nombre = getActiveUserLabel();
    const rol = String(localStorage.getItem('kajaSessionRole') || 'INVITADO').toUpperCase();
    badge.innerHTML = `<i class="fa-solid fa-circle-user"></i> ${escapeHtml(nombre)} · <b>${escapeHtml(rol)}</b>`;
  }

  document.querySelectorAll('.btn-editar-producto').forEach((button) => {
    button.onclick = () => {
      try {
        const producto = JSON.parse(button.dataset.producto || '{}');
        openProductModal(producto).catch((error) => toastKaja(error.message || 'No se pudo abrir el producto', 'err'));
      } catch (error) { toastKaja('NO SE PUDO ABRIR EL PRODUCTO PARA EDITAR', 'err'); }
    };
  });

  document.querySelectorAll('.btn-eliminar-producto').forEach((button) => {
    button.onclick = async () => {
      const id = Number(button.dataset.id || 0);
      if (!id) { toastKaja('ID DE PRODUCTO INVALIDO', 'err'); return; }
      const nombre = decodeURIComponent(button.dataset.nombre || '');
      /* DOS ACCIONES DISTINTAS (2.2): desactivar NO es borrar.
         - desactivar: el producto queda inactivo y conserva su historial;
         - borrar (solo para productos ya inactivos): borrado fisico definitivo. */
      const modo = button.dataset.modo === 'borrar' ? 'borrar' : 'desactivar';

      if (modo === 'desactivar') {
        if (!confirmKaja(`¿DESACTIVAR "${nombre}"?\n\nDejará de aparecer en el catálogo, pero conservará sus ventas e historial. Puedes volver a activarlo editándolo.`)) return;
      } else {
        if (!confirmKaja(`¿ELIMINAR "${nombre}" DE FORMA DEFINITIVA?\n\nEsta acción no se puede deshacer. Se borrará también su historial de movimientos.`)) return;
      }

      const textoOriginal = button.textContent;
      button.disabled = true;
      button.textContent = modo === 'desactivar' ? 'Desactivando…' : 'Eliminando…';
      try {
        if (modo === 'desactivar') {
          await KajaApi.desactivarProducto(id);
          toastKaja('PRODUCTO DESACTIVADO (conserva su historial)', 'ok');
        } else {
          await KajaApi.eliminarProductoDefinitivo(id);
          /* Se limpia la caché ANTES de repintar para que no vuelva el producto borrado. */
          localStorage.setItem('kajaProductos', '[]');
          toastKaja('PRODUCTO ELIMINADO DEFINITIVAMENTE', 'ok');
        }
        loadSection('inventario');
      } catch (error) {
        button.disabled = false;
        button.textContent = textoOriginal;
        toastKaja(error.message || 'ERROR AL ELIMINAR. VERIFICA PERMISOS DE EDITOR O ADMINISTRADOR.', 'err');
      }
    };
  });
}

/* ============================================================
   SECCION TURNOS: rejilla tipo Excel con arrastrar y soltar
   - Filas = empleados activos de la empresa
   - Columnas = dias de la semana visible
   - Cada celda guarda el turno de ese empleado en ese dia
   ============================================================ */
const TURNOS_DISPONIBLES = ['MANANA', 'TARDE', 'NOCHE', 'FINDE'];

const formatoFechaCorta = (fecha) => {
  const d = new Date(`${fecha}T00:00:00`);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
};

const diaSemana = (fecha) => {
  const d = new Date(`${fecha}T00:00:00`);
  return ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'][d.getDay()];
};

/* Lunes de la semana indicada */
const lunesDe = (fecha) => {
  const d = new Date(`${fecha}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

async function loadTurnosSection(semanaBase) {
  const content = document.getElementById('content');
  if (!content) return;

  const base = semanaBase || new Date().toISOString().slice(0, 10);
  const desde = lunesDe(base);
  const fechas = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${desde}T00:00:00`);
    d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const hasta = fechas[6];
  const hoyISO = new Date().toISOString().slice(0, 10);

  content.innerHTML = `
    <div class="subheader subheader-unified">
      <div>
        <div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div>
        <h1>Turnos</h1>
        <p>Elige un turno en la paleta y despues pulsa la celda del empleado y del dia. Se guarda solo.</p>
      </div>
      <div class="d-flex flex-wrap gap-2 align-items-center">
        <button class="btn btn-outline-light btn-sm" id="turnosSemanaAnterior" title="Semana anterior"><i class="fa-solid fa-chevron-left"></i></button>
        <span class="dash-turno-chip">Semana ${formatoFechaCorta(desde)} - ${formatoFechaCorta(hasta)}</span>
        <button class="btn btn-outline-light btn-sm" id="turnosSemanaSiguiente" title="Semana siguiente"><i class="fa-solid fa-chevron-right"></i></button>
        <button class="btn btn-kaja btn-sm" id="turnosHoy">Esta semana</button>
      </div>
    </div>

    <div class="turnos-toolbar panel-box">
      <div class="turnos-palette">
        <span class="kaja-picker-label">Elige un turno</span>
        ${TURNOS_DISPONIBLES.map((turno) => `
          <button type="button" class="turno-chip turno-${turno.toLowerCase()}" draggable="true" data-turno="${turno}">
            <i class="fa-solid fa-grip-vertical"></i> ${turno}
          </button>
        `).join('')}
      </div>
      <span class="session-badge" id="turnosResumen">Cargando...</span>
    </div>

    <div class="turnos-grid-wrap panel-box">
      <table class="turnos-grid">
        <thead>
          <tr>
            <th class="turnos-col-empleado">Empleado</th>
            ${fechas.map((f) => `
              <th class="${f === hoyISO ? 'hoy' : ''}">
                <span>${diaSemana(f)}</span><strong>${formatoFechaCorta(f)}</strong>
              </th>
            `).join('')}
          </tr>
        </thead>
        <tbody id="turnosCuerpo">
          <tr><td colspan="8" class="turnos-vacio">Cargando empleados...</td></tr>
        </tbody>
      </table>
    </div>

    <section class="panel-box turnos-programados" aria-labelledby="turnosProgTitulo">
      <div class="turnos-programados-cab">
        <h2 id="turnosProgTitulo"><i class="fa-solid fa-calendar-check"></i> Turnos programados</h2>
        <span class="session-badge" id="turnosProgResumen">Cargando...</span>
      </div>
      <div class="turnos-programados-lista" id="turnosProgLista">
        <p class="turnos-vacio">Cargando turnos programados...</p>
      </div>
    </section>

    <p class="kaja-form-hint" style="margin-top:12px">
      <i class="fa-solid fa-circle-info"></i>
      Pulsa un turno de la paleta y luego la celda del empleado y del dia. Tambien puedes arrastrar la etiqueta hasta la celda. Para quitar un turno, pulsa la celda sin ningun turno seleccionado.
    </p>`;

  /* Navegacion entre semanas */
  const mover = async (delta) => {
    const d = new Date(`${desde}T00:00:00`);
    d.setDate(d.getDate() + delta * 7);
    await loadTurnosSection(d.toISOString().slice(0, 10));
  };
  document.getElementById('turnosSemanaAnterior')?.addEventListener('click', () => mover(-1));
  document.getElementById('turnosSemanaSiguiente')?.addEventListener('click', () => mover(1));
  document.getElementById('turnosHoy')?.addEventListener('click', () => loadTurnosSection());

  const rangoTurnos = await cargarTurnosRango(desde, hasta);
  await pintarRejillaTurnos(fechas, desde, hasta, rangoTurnos);
  await pintarTurnosProgramados(desde, hasta, rangoTurnos);
}


/* LISTA DE TURNOS PROGRAMADOS: tabla con fecha, empleado, turno, horario y
   estado. Es la vista de consulta; la rejilla de arriba es la de edicion. */
/* CACHE en memoria de los turnos programados. Permite reflejar un cambio
   en la lista de abajo AL INSTANTE (optimista) sin volver al backend. */
let turnosProgCache = [];

/* Horarios por tipo de turno (los mismos que usa el backend) para poder
   renderizar la fila de inmediato aunque el servidor aun no responda. */
const HORARIOS_TURNO = {
  MANANA: ['06:00', '14:00'],
  TARDE: ['14:00', '22:00'],
  NOCHE: ['22:00', '06:00'],
  FINDE: ['08:00', '14:00'],
  LIBRE: ['06:00', '14:00']
};

/* Lee el nombre del empleado desde la propia fila de la rejilla (DOM). */
function leerNombreEmpleado(celda) {
  const fila = celda && celda.closest ? celda.closest('tr') : null;
  const strong = fila && fila.querySelector('.turnos-col-empleado .kaja-user-data strong');
  return strong ? strong.textContent.trim() : '';
}

/* Pinta la tabla de "Turnos programados" desde la cache en memoria. */
function renderTurnosProgramados() {
  const lista = document.getElementById('turnosProgLista');
  const resumen = document.getElementById('turnosProgResumen');
  if (!lista) return;

  const turnos = turnosProgCache;

  if (!turnos.length) {
    lista.innerHTML = '<p class="turnos-vacio">No hay turnos programados en esta semana. Elige un turno en la paleta y pulsa una celda para empezar.</p>';
    if (resumen) resumen.textContent = '0 turno(s)';
    return;
  }

  const porEstado = turnos.reduce((acc, t) => {
    const clave = String(t.estado || 'PROGRAMADO').toUpperCase();
    acc[clave] = (acc[clave] || 0) + 1;
    return acc;
  }, {});

  const claseEstado = { PROGRAMADO: 'prog', EN_CURSO: 'curso', CERRADO: 'cerrado' };

  lista.innerHTML = `
    <table class="turnos-prog-table">
      <thead>
        <tr><th>Fecha</th><th>Empleado</th><th>Turno</th><th>Horario</th><th>Estado</th></tr>
      </thead>
      <tbody>
        ${turnos.map((t) => `
          <tr>
            <td><strong>${formatoFechaCorta(String(t.fecha).slice(0, 10))}</strong> <small>${diaSemana(String(t.fecha).slice(0, 10))}</small></td>
            <td>${escapeHtml(t.cajero || t.cajero_usuario || 'Sin asignar')}</td>
            <td><span class="turno-pill turno-${escapeHtml(String(t.nombre || '').toLowerCase())}">${escapeHtml(t.nombre || '-')}</span></td>
            <td class="mono">${escapeHtml(t.hora_inicio || '--:--')} - ${escapeHtml(t.hora_fin || '--:--')}</td>
            <td><span class="turno-estado ${claseEstado[String(t.estado || '').toUpperCase()] || 'prog'}">${escapeHtml(t.estado || 'PROGRAMADO')}</span></td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;

  if (resumen) {
    const partes = Object.entries(porEstado).map(([k, v]) => `${v} ${k.toLowerCase()}`);
    resumen.textContent = `${turnos.length} turno(s) · ${partes.join(' · ')}`;
  }
}

/* Carga los turnos del rango UNA sola vez: la misma respuesta se reparte
   entre la rejilla (edicion) y la lista de programados (consulta). */
async function cargarTurnosRango(desde, hasta) {
  try {
    const respuesta = await KajaApi.turnos({ desde, hasta });
    return { ok: true, datos: (respuesta && respuesta.data) || [] };
  } catch (error) {
    return { ok: false, datos: [], error };
  }
}

/* Trae los turnos del backend y los deja en la cache (datos canonicos).
   Si el rango ya viene cargado, NO vuelve a pedirlo al servidor. */
async function pintarTurnosProgramados(desde, hasta, rango = null) {
  const lista = document.getElementById('turnosProgLista');
  if (!lista) return;
  try {
    const resultado = rango || (await cargarTurnosRango(desde, hasta));
    if (!resultado.ok) throw resultado.error || new Error('No se pudieron cargar los turnos programados');
    turnosProgCache = resultado.datos;
    renderTurnosProgramados();
  } catch (error) {
    lista.innerHTML = `<p class="turnos-vacio">${escapeHtml(error.message || 'No se pudieron cargar los turnos programados')}</p>`;
    const resumen = document.getElementById('turnosProgResumen');
    if (resumen) resumen.textContent = 'Sin datos';
  }
}

/* ACTUALIZACION OPTIMISTA: refleja el cambio de una celda en la lista de
   abajo de inmediato, sin esperar al backend. Si turno viene vacio, quita
   la fila. nombreEmpleado se lee del DOM de la rejilla. */
function reflejarTurnoEnProgramados(usuario_id, fecha, turno, nombreEmpleado) {
  const clave = `${usuario_id}|${String(fecha).slice(0, 10)}`;
  turnosProgCache = turnosProgCache.filter(
    (t) => `${t.usuario_id}|${String(t.fecha).slice(0, 10)}` !== clave
  );

  if (turno) {
    const horario = HORARIOS_TURNO[turno] || HORARIOS_TURNO.LIBRE;
    turnosProgCache.push({
      usuario_id,
      fecha,
      nombre: turno,
      cajero: nombreEmpleado || 'Sin asignar',
      cajero_usuario: nombreEmpleado || '',
      hora_inicio: horario[0],
      hora_fin: horario[1],
      estado: 'PROGRAMADO'
    });
  }

  turnosProgCache.sort((a, b) => {
    const fa = String(a.fecha).slice(0, 10);
    const fb = String(b.fecha).slice(0, 10);
    if (fa < fb) return -1;
    if (fa > fb) return 1;
    return String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''));
  });

  renderTurnosProgramados();
}


/* FORMULARIO DE ALTA DE EMPRESA (solo desarrollador).
   Sustituye los antiguos prompts nativos por un formulario dentro de la seccion. */
async function abrirFormularioEmpresa() {
  const roles = ['ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR', 'DESARROLLADOR'];
  const sugerencia = `admin.${String(Date.now()).toString().slice(-5)}`;

  const html = `
    <div class="modal fade show" tabindex="-1" style="display:block;background:rgba(2,6,23,.78);backdrop-filter:blur(3px)">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content kaja-modal">
          <div class="modal-header">
            <div>
              <h5 class="modal-title">Crear empresa</h5>
              <small class="kaja-modal-sub">Se guarda en la base de datos junto con su usuario administrador</small>
            </div>
            <button type="button" class="btn-close btn-close-white" data-close-modal="true" aria-label="Cerrar"></button>
          </div>
          <form id="empresaForm" novalidate>
            <div class="modal-body">
              <div class="kaja-form-grid">
                <fieldset class="kaja-form-card">
                  <legend><i class="fa-solid fa-building"></i> Datos de la empresa</legend>
                  <label class="form-label" for="empresaNombre">Nombre o razon social</label>
                  <input id="empresaNombre" class="form-control" placeholder="Comercializadora del Norte S.A.S." required>
                  <label class="form-label" for="empresaNit">NIT</label>
                  <input id="empresaNit" class="form-control" placeholder="900123456-7" required>
                  <label class="form-label" for="empresaTelefono">Telefono (opcional)</label>
                  <input id="empresaTelefono" class="form-control" placeholder="3000000000">
                </fieldset>
                <fieldset class="kaja-form-card">
                  <legend><i class="fa-solid fa-user-gear"></i> Usuario administrador</legend>
                  <label class="form-label" for="adminNombre">Nombre completo</label>
                  <input id="adminNombre" class="form-control" placeholder="Ana Gomez" required>
                  <label class="form-label" for="adminUsuario">Usuario</label>
                  <input id="adminUsuario" class="form-control" value="${sugerencia}" required>
                  <label class="form-label" for="adminEmail">Correo (opcional)</label>
                  <input id="adminEmail" type="email" class="form-control" placeholder="ana@empresa.com">
                  <label class="form-label" for="adminRol">Rol</label>
                  <select id="adminRol" class="form-select">
                    ${roles.map((rol) => `<option value="${rol}">${rol}</option>`).join('')}
                  </select>
                </fieldset>
                <fieldset class="kaja-form-card">
                  <legend><i class="fa-solid fa-key"></i> Contrasena de acceso</legend>
                  <label class="form-label" for="adminPassword">Contrasena (minimo 8 caracteres)</label>
                  ${passwordInput('adminPassword', 'Minimo 8 caracteres')}
                  <label class="form-label" for="adminPassword2">Repetir contrasena</label>
                  ${passwordInput('adminPassword2', 'Repite la contrasena')}
                  <p class="kaja-form-hint"><i class="fa-solid fa-circle-info"></i> Guarda esta contrasena: es la que usara el usuario para entrar.</p>
                </fieldset>
              </div>
              <p id="empresaMessage" class="login-message" aria-live="polite"></p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-close-modal="true">Cancelar</button>
              <button type="submit" class="btn btn-kaja">Crear empresa</button>
            </div>
          </form>


        </div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
  const modal = document.querySelector('.modal.show');
  const cerrar = () => modal?.remove();
  modal.querySelectorAll('[data-close-modal="true"]').forEach((boton) => boton.addEventListener('click', cerrar));
  conectarFormularioEmpresa(modal, cerrar);
}

/* PINTA LA REJILLA: una fila por empleado, una columna por dia.
   Los turnos del rango llegan ya cargados (UN solo fetch por semana). */
async function pintarRejillaTurnos(fechas, desde, hasta, rango = null) {
  const cuerpo = document.getElementById('turnosCuerpo');
  if (!cuerpo) return;

  let empleados = [];
  try {
    empleados = (await KajaApi.empleadosTurno()).data || [];
  } catch (error) {
    cuerpo.innerHTML = `<tr><td colspan="8" class="turnos-vacio">${escapeHtml(error.message || 'No se pudieron cargar los empleados')}</td></tr>`;
    return;
  }
  const turnos = (rango || (await cargarTurnosRango(desde, hasta))).datos;

  if (!empleados.length) {
    cuerpo.innerHTML = '<tr><td colspan="8" class="turnos-vacio">Esta empresa aun no tiene empleados. Crea usuarios desde la seccion Usuarios.</td></tr>';
    return;
  }

  /* Indice rapido "usuarioId|fecha" -> turno */
  const indice = new Map();
  turnos.forEach((t) => indice.set(`${t.usuario_id}|${String(t.fecha).slice(0, 10)}`, t));

  cuerpo.innerHTML = empleados.map((empleado) => `
    <tr>
      <td class="turnos-col-empleado">
        <span class="kaja-user-avatar">${String(empleado.nombre || empleado.usuario).trim().charAt(0).toUpperCase()}</span>
        <span class="kaja-user-data">
          <strong>${escapeHtml(empleado.nombre || empleado.usuario)}</strong>
          <small>${escapeHtml(empleado.rol)}</small>
        </span>
      </td>
      ${fechas.map((fecha) => {
        const turno = indice.get(`${empleado.id}|${fecha}`);
        const valor = turno ? turno.nombre : '';
        return `<td class="turnos-celda" draggable="true" data-usuario="${empleado.id}" data-fecha="${fecha}" data-turno-actual="${escapeHtml(valor)}">
          ${valor ? `<span class="turno-pill turno-${escapeHtml(valor.toLowerCase())}">${escapeHtml(valor)}</span>` : '<span class="turnos-vacio-celda">+</span>'}
        </td>`;
      }).join('')}
    </tr>
  `).join('');

  const resumen = document.getElementById('turnosResumen');
  if (resumen) resumen.textContent = `${empleados.length} empleado(s) · ${turnos.length} turno(s) esta semana`;

  activarArrastreTurnos(fechas, desde, hasta);
}

/* ASIGNAR TURNOS: admite arrastrar y soltar Y pulsar.
   El drag solo no era suficiente: no se discover y no existe en tactil. */
function activarArrastreTurnos(fechas, desde, hasta) {
  let turnoArrastrado = null;
  let turnoSeleccionado = null;

  const pintarSeleccion = () => {
    document.querySelectorAll('.turnos-palette .turno-chip').forEach((chip) => {
      chip.classList.toggle('seleccionado', chip.dataset.turno === turnoSeleccionado);
      chip.setAttribute('aria-pressed', String(chip.dataset.turno === turnoSeleccionado));
    });
    document.querySelectorAll('.turnos-celda').forEach((celda) => {
      celda.classList.toggle('con-seleccion', Boolean(turnoSeleccionado));
    });
  };

  const seleccionar = (turno) => {
    turnoSeleccionado = turnoSeleccionado === turno ? null : turno;
    pintarSeleccion();
    if (turnoSeleccionado) {
      toastKaja(`TURNO ${turnoSeleccionado} SELECCIONADO · PULSA UNA CELDA`, 'ok');
    }
  };

  document.querySelectorAll('.turnos-palette .turno-chip').forEach((chip) => {
    /* Clic: selecciona el turno para aplicarlo con un clic en la celda */
    chip.addEventListener('click', (event) => {
      event.preventDefault();
      seleccionar(chip.dataset.turno);
    });

    chip.addEventListener('dragstart', (event) => {
      turnoArrastrado = chip.dataset.turno;
      turnoSeleccionado = chip.dataset.turno;
      pintarSeleccion();
      event.dataTransfer?.setData('text/plain', turnoArrastrado);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
    });
    chip.addEventListener('dragend', () => { turnoArrastrado = null; });
  });

  /* Tambien se puede arrastrar una celda ya rellena hacia otra */
  document.querySelectorAll('.turnos-celda').forEach((celda) => {
    celda.addEventListener('dragstart', (event) => {
      const actual = celda.dataset.turnoActual;
      if (!actual) { turnoArrastrado = null; return; }
      turnoArrastrado = actual;
      event.dataTransfer?.setData('text/plain', actual);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      celda.classList.add('arrastrando');
    });

    celda.addEventListener('dragend', () => {
      turnoArrastrado = null;
      celda.classList.remove('arrastrando');
      document.querySelectorAll('.turnos-celda').forEach((otra) => otra.classList.remove('soltando'));
    });

    celda.addEventListener('dragover', (event) => {
      event.preventDefault();
      celda.classList.add('soltando');
    });

    celda.addEventListener('dragleave', () => celda.classList.remove('soltando'));

    celda.addEventListener('drop', async (event) => {
      event.preventDefault();
      celda.classList.remove('soltando');
      const turno = turnoArrastrado || event.dataTransfer?.getData('text/plain') || '';
      if (!turno || turno === celda.dataset.turnoActual) return;
      aplicarTurnoEnCelda(celda, turno);
      await guardarCeldaTurno(desde, hasta, Number(celda.dataset.usuario), celda.dataset.fecha, turno, leerNombreEmpleado(celda));
    });

    /* Clic en la celda:
       - con turno seleccionado  -> lo asigna (o lo cambia si ya habia otro)
       - sin nada seleccionado    -> si tiene turno, lo quita */
    celda.addEventListener('click', async () => {
      const actual = celda.dataset.turnoActual;
      if (!turnoSeleccionado) {
        if (!actual) {
          toastKaja('PRIMERO ELIGE UN TURNO EN LA PALETA', 'warn');
          return;
        }
        aplicarTurnoEnCelda(celda, '');
        await guardarCeldaTurno(desde, hasta, Number(celda.dataset.usuario), celda.dataset.fecha, '', leerNombreEmpleado(celda));
        return;
      }
      if (turnoSeleccionado === actual) return;
      aplicarTurnoEnCelda(celda, turnoSeleccionado);
      await guardarCeldaTurno(desde, hasta, Number(celda.dataset.usuario), celda.dataset.fecha, turnoSeleccionado, leerNombreEmpleado(celda));
    });
  });

  pintarSeleccion();
}

/* Pinta el turno dentro de la celda (sin tocar la base de datos) */
function aplicarTurnoEnCelda(celda, turno) {
  celda.dataset.turnoActual = turno;
  celda.innerHTML = turno
    ? `<span class="turno-pill turno-${escapeHtml(String(turno).toLowerCase())}">${escapeHtml(turno)}</span>`
    : '<span class="turnos-vacio-celda">+</span>';
  celda.classList.add('kaja-flash');
  setTimeout(() => celda.classList.remove('kaja-flash'), 700);
}

/* ENVIA LA CELDA MODIFICADA AL BACKEND.
   Primero refleja el cambio en la lista de abajo AL INSTANTE (optimista),
   luego guarda en el servidor. Si el guardado falla, revierte. */
async function guardarCeldaTurno(desde, hasta, usuario_id, fecha, turno, nombreEmpleado = '') {
  /* 1) Reflejo INMEDIATO en "Turnos programados" (sin esperar al backend) */
  try { reflejarTurnoEnProgramados(usuario_id, fecha, turno, nombreEmpleado); } catch (_) { /* noop */ }

  try {
    const respuesta = await KajaApi.asignarTurnos({ desde, hasta, celdas: [{ usuario_id, fecha, turno }] });
    const resumen = document.getElementById('turnosResumen');
    if (resumen) {
      resumen.textContent = `${respuesta.creados} nuevo(s) · ${respuesta.actualizados} actualizado(s) · ${respuesta.eliminados} eliminado(s)`;
    }
    toastKaja(turno ? `TURNO ${turno} ASIGNADO` : 'TURNO QUITADO', 'ok');
    /* La lista ya quedo actualizada de forma optimista; no hace falta recargar.
       Solo resincronizamos con los datos canonicos del servidor. */
    try { await pintarTurnosProgramados(desde, hasta); } catch (_) { /* silencioso: la rejilla ya quedo al dia */ }
  } catch (error) {
    toastKaja(error.message || 'No se pudo guardar el turno', 'err');
    /* Revertir: recargar rejilla y lista desde el servidor (un solo fetch) */
    const rangoTurnos = await cargarTurnosRango(desde, hasta);
    await pintarRejillaTurnos(fechasDe(desde, hasta), desde, hasta, rangoTurnos);
    try { await pintarTurnosProgramados(desde, hasta, rangoTurnos); } catch (_) { /* noop */ }
  }
}

/* Las 7 fechas del rango (para repintar tras un error) */
function fechasDe(desde, hasta) {
  const fechas = [];
  let actual = desde;
  while (actual <= hasta) {
    fechas.push(actual);
    const d = new Date(`${actual}T00:00:00`);
    d.setDate(d.getDate() + 1);
    actual = d.toISOString().slice(0, 10);
  }
  return fechas;
}

async function loadAdminSectionApi(section) {
  const content = document.getElementById('content');
  if (!content) return;

  const renderError = (message) => {
    content.innerHTML = `<div class="panel-box"><p class="text-danger">${escapeHtml(message)}</p></div>`;
  };

  try {
    if (section === 'empresas') {
      const empresas = await KajaApi.empresas();
      const esDev = esDesarrollador();
      const miEmpresaId = getMiEmpresaId();
      const puedeGestionar = esDev;
      content.innerHTML = `
        <div class="subheader subheader-unified"><div><div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div><h1>Empresas</h1><p>${esDev ? 'Control de compañías activas: puedes crear, activar, desactivar y eliminar' : 'Consulta de compañías registradas'}</p></div>${puedeGestionar ? '<button class="btn btn-kaja btn-sm" id="addEmpresaBtn">Nueva empresa</button>' : ''}</div>
        <div class="admin-manager-grid"><section class="admin-card-panel wide"><div class="admin-manager-table-wrap">
          <table class="admin-manager-table table table-dark table-striped table-hover align-middle">
            <thead><tr><th>Nombre</th><th>NIT</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>${empresas.map((empresa) => `
              <tr><td>${escapeHtml(empresa.nombre)}</td><td>${escapeHtml(empresa.nit)}</td>
              <td><span class="admin-badge ${Number(empresa.activo) === 1 ? 'active' : 'inactive'}">${Number(empresa.activo) === 1 ? 'Activa' : 'Inactiva'}</span></td>
              <td><div class="admin-actions">${(esDev || String(empresa.id) === String(miEmpresaId)) ? `<button class="btn-link" data-action="editEmpresa" data-id="${empresa.id}">Editar</button><button class="btn-link danger" data-action="toggleEmpresa" data-id="${empresa.id}" data-active="${empresa.activo}">${Number(empresa.activo) === 1 ? 'Desactivar' : 'Activar'}</button><button class="btn-link danger" data-action="deleteEmpresa" data-id="${empresa.id}" data-nombre="${escapeHtml(empresa.nombre)}">Eliminar</button>` : '<span class="admin-badge">Solo lectura</span>'}</div></td></tr>
            `).join('') || '<tr><td colspan="4">No se encontraron registros</td></tr>'}</tbody>
          </table>
        </div></section></div>`;

      document.getElementById('addEmpresaBtn')?.addEventListener('click', () => {
        abrirFormularioEmpresa().catch((error) => {
          console.error('ERROR ABRIENDO FORMULARIO DE EMPRESA:', error && error.stack ? error.stack : String(error));
          toastKaja(error.message || 'No se pudo abrir el formulario', 'err');
        });
      });
    }

    if (section === 'usuarios') {
      const response = await KajaApi.usuarios({ page: 1, pageSize: 100 });
      const usuarios = response.data || [];
      content.innerHTML = `
        <div class="subheader subheader-unified"><div><div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div><h1>Usuarios</h1><p>Accesos y permisos del sistema</p></div><div class="d-flex gap-2"><button class="btn btn-outline-light btn-sm" id="exportUsersBtn">Exportar Excel</button><button class="btn btn-kaja btn-sm" id="addUsuarioBtn">Nuevo usuario</button></div></div>
        <div class="admin-manager-grid"><section class="admin-card-panel wide"><div class="admin-manager-table-wrap">
          <table class="admin-manager-table table table-dark table-striped table-hover align-middle">
            <thead><tr><th>Nombre</th><th>Usuario</th><th>Empresa</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>${usuarios.map((usuario) => `
              <tr><td>${escapeHtml(usuario.nombre)}</td><td>${escapeHtml(usuario.usuario)}</td><td>${escapeHtml(usuario.empresa_nombre || getEmpresaLabel())}</td><td>${escapeHtml(usuario.rol)}</td>
              <td><span class="admin-badge ${Number(usuario.activo) === 1 ? 'active' : 'inactive'}">${Number(usuario.activo) === 1 ? 'Activo' : 'Inactivo'}</span></td>
              <td><div class="admin-actions"><button class="btn-link" data-action="editUser" data-id="${usuario.id}">Editar</button><button class="btn-link" data-action="passwordUser" data-id="${usuario.id}">Contraseña</button><button class="btn-link danger" data-action="toggleUser" data-id="${usuario.id}" data-active="${usuario.activo}">${Number(usuario.activo) === 1 ? 'Desactivar' : 'Activar'}</button></div></td></tr>
            `).join('') || '<tr><td colspan="6">No se encontraron registros</td></tr>'}</tbody>
          </table>
        </div></section></div>`;

      document.getElementById('exportUsersBtn')?.addEventListener('click', () => KajaApi.exportarUsuarios().catch((error) => toastKaja(error.message || 'No se pudo exportar', 'err')));

      document.getElementById('addUsuarioBtn')?.addEventListener('click', async () => {
        const nombre = await promptKaja('Nombre completo:', 'Nuevo usuario');
        const usuario = nombre && await promptKaja('Usuario:', 'nuevo.usuario');
        const password = usuario && await promptKaja('Contraseña (min. 8 caracteres):');
        if (!nombre || !usuario || !password) return;
        if (String(password).length < 8) { alertKaja('La contraseña debe tener al menos 8 caracteres'); return; }
        
        // Dialog para seleccionar rol con desplegable
        const dialogHtml = `
          <div class="modal fade show" tabindex="-1" style="display:block;background:rgba(2,6,23,.78);backdrop-filter:blur(3px)">
            <div class="modal-dialog modal-dialog-centered modal-sm">
              <div class="modal-content kaja-modal">
                <div class="modal-header"><h5 class="modal-title">Seleccionar Rol</h5></div>
                <div class="modal-body">
                  <label class="form-label">Rol del usuario:</label>
                  <select id="rolSelect" class="form-select">
                    <option value="ADMINISTRADOR">Administrador</option>
                    <option value="CAJERO">Cajero</option>
                    <option value="INVENTARIO">Inventario</option>
                    <option value="EDITOR">Editor</option>
                  </select>
                </div>
                <div class="modal-footer">
                  <button type="button" class="btn btn-outline-secondary btn-sm" onclick="this.closest('.modal').remove()">Cancelar</button>
                  <button type="button" class="btn btn-kaja btn-sm" id="confirmRolBtn">Guardar</button>
                </div>
              </div>
            </div>
          </div>
        `;
        document.body.insertAdjacentHTML('beforeend', dialogHtml);
        
        const confirmRolBtn = document.getElementById('confirmRolBtn');
        const dialog = document.querySelector('.modal.show');
        let rolSeleccionado = null;
        
        confirmRolBtn.onclick = () => {
          rolSeleccionado = document.getElementById('rolSelect').value;
          dialog.remove();
        };
        
        dialog.querySelector('.btn-outline-secondary').onclick = () => {
          dialog.remove();
        };
        
        // Esperar a que se seleccione un rol
        await new Promise(resolve => {
          const checkDialog = setInterval(() => {
            if (!document.querySelector('.modal.show')) {
              clearInterval(checkDialog);
              resolve();
            }
          }, 100);
        });
        
        if (!rolSeleccionado) return;
        
        try { await KajaApi.crearUsuario({ nombre, usuario, password, rol: rolSeleccionado }); loadSection('usuarios'); }
        catch (error) { toastKaja(error.message || 'No se pudo completar la acción', 'err'); }
      });
    }

    if (section === 'roles') {
      const esDev = esDesarrollador();
      const roles = (await KajaApi.roles()).filter((rol) => esDev || !['DESARROLLADOR', 'DEVELOPER'].includes(String(rol.nombre || '').toUpperCase()));
      content.innerHTML = `
        <div class="subheader subheader-unified"><div><div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div><h1>Roles</h1><p>Permisos por perfil${esDev ? '' : ' (solo consulta)'}</p></div></div>
        <div class="admin-manager-grid"><section class="admin-card-panel wide"><div class="admin-manager-table-wrap">
          <table class="admin-manager-table table table-dark table-striped table-hover align-middle">
            <thead><tr><th>Rol</th><th>Permisos</th><th>Acciones</th></tr></thead>
            <tbody>${roles.map((rol) => {
              const chips = (rol.permisos || []).map((p) => `<span class="badge bg-secondary">${escapeHtml(String(p))}</span>`).join('') || '<span class="text-muted">Sin permisos</span>';
              return `<tr><td><strong>${escapeHtml(rol.nombre)}</strong></td><td>${chips}</td><td><div class="admin-actions">${esDev ? `<button class="btn-link" data-action="editRole" data-id="${rol.id}">Editar</button>` : '<span class="text-muted">Solo lectura</span>'}</div></td></tr>`;
            }).join('') || '<tr><td colspan="3">No se encontraron registros</td></tr>'}</tbody>
          </table>
        </div></section></div>`;
    }

    content.onclick = async (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      try {
        const id = action.dataset.id;
        if (section === 'empresas' && action.dataset.action === 'editEmpresa') {
          if (!puedeGestionarEmpresa(id)) return toastKaja('Solo puedes gestionar tu propia empresa', 'warn');
          const empresa = (await KajaApi.empresas()).find((item) => String(item.id) === String(id));
          const nombre = await promptKaja('Nuevo nombre de la empresa:', empresa?.nombre);
          const nit = nombre && await promptKaja('Nuevo NIT:', empresa?.nit);
          if (nombre && nit) {
            await KajaApi.actualizarEmpresa(id, { nombre, nit });
            toastKaja('EMPRESA ACTUALIZADA', 'ok');
          }
        } else if (section === 'empresas' && action.dataset.action === 'toggleEmpresa') {
          if (!puedeGestionarEmpresa(id)) return toastKaja('Solo puedes gestionar tu propia empresa', 'warn');
          const activar = Number(action.dataset.active) !== 1;
          await KajaApi.cambiarEstadoEmpresa(id, activar);
          toastKaja(activar ? 'EMPRESA ACTIVADA' : 'EMPRESA DESACTIVADA', 'ok');
        } else if (section === 'empresas' && action.dataset.action === 'deleteEmpresa') {
          if (!puedeGestionarEmpresa(id)) return toastKaja('Solo puedes gestionar tu propia empresa', 'warn');
          const nombre = action.dataset.nombre || 'esta empresa';
          if (!confirmKaja(`¿Eliminar definitivamente ${nombre}?\n\nSe borrará de la base de datos. Los usuarios quedarán sin empresa asignada.`)) return;
          await KajaApi.eliminarEmpresa(id);
          toastKaja('EMPRESA ELIMINADA', 'ok');
        } else if (section === 'usuarios' && action.dataset.action === 'editUser') {
          const esDev = esDesarrollador();
          const user = (await KajaApi.usuarios({ page: 1, pageSize: 100 })).data.find((item) => String(item.id) === String(id));
          if (!user) return toastKaja('Usuario no encontrado', 'warn');
          const rolOptions = ['ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR']
            .map((r) => `<option value="${r}" ${String(user.rol).toUpperCase() === r ? 'selected' : ''}>${r.charAt(0) + r.slice(1).toLowerCase()}</option>`).join('');
          const rolExtra = esDev ? `<option value="DESARROLLADOR" ${String(user.rol).toUpperCase() === 'DESARROLLADOR' ? 'selected' : ''}>Desarrollador</option>` : '';
          const dialogHtml = `
            <div class="modal fade show" tabindex="-1" style="display:block;background:rgba(2,6,23,.78);backdrop-filter:blur(3px)">
              <div class="modal-dialog modal-dialog-centered modal-sm">
                <div class="modal-content kaja-modal">
                  <div class="modal-header"><h5 class="modal-title">Editar Usuario</h5><button type="button" class="btn-close btn-close-white" onclick="this.closest('.modal').remove()" aria-label="Cerrar"></button></div>
                  <div class="modal-body">
                    <div class="row g-3">
                      <div class="col-12"><label class="form-label">Nombre completo</label><input type="text" id="editUserNombre" class="form-control" value="${escapeHtml(user.nombre)}" required></div>
                      <div class="col-12"><label class="form-label">Usuario</label><input type="text" id="editUserUsuario" class="form-control" value="${escapeHtml(user.usuario)}" required></div>
                      <div class="col-12"><label class="form-label">Rol</label><select id="editUserRol" class="form-select">${rolOptions}${rolExtra}</select></div>
                      <div class="col-12"><label class="form-check"><input class="form-check-input" type="checkbox" id="editUserActivo" ${Number(user.activo) === 1 ? 'checked' : ''}><span class="form-check-label">Activo</span></label></div>
                      <div class="col-12 mt-3"><label class="form-label">Nueva contraseña (dejar vacío para no cambiar)</label><input type="password" id="editUserPassword" class="form-control" placeholder="Minimo 8 caracteres"></div>
                    </div>
                  </div>
                  <div class="modal-footer">
                    <button type="button" class="btn btn-outline-secondary btn-sm" onclick="this.closest('.modal').remove()">Cancelar</button>
                    <button type="button" class="btn btn-kaja btn-sm" id="confirmEditUserBtn">Guardar cambios</button>
                  </div>
                </div>
              </div>
            </div>`;
          document.body.insertAdjacentHTML('beforeend', dialogHtml);
          const confirmEditUserBtn = document.getElementById('confirmEditUserBtn');
          const userDialog = document.querySelector('.modal.show');
          let cambios = null;
          confirmEditUserBtn.onclick = () => {
            const nombre = document.getElementById('editUserNombre')?.value.trim();
            const usuario = document.getElementById('editUserUsuario')?.value.trim();
            const rol = document.getElementById('editUserRol')?.value;
            const password = document.getElementById('editUserPassword')?.value;
            if (!nombre || !usuario || !rol) { alertKaja('Nombre, usuario y rol son obligatorios'); return; }
            const payload = { nombre, usuario, rol, activo: document.getElementById('editUserActivo')?.checked ? 1 : 0 };
            if (password) payload.password = password;
            cambios = payload;
            userDialog.remove();
          };
          userDialog.querySelector('.btn-close')?.addEventListener('click', () => userDialog.remove());
          await new Promise(resolve => {
            const checkDialog = setInterval(() => {
              if (!document.querySelector('.modal.show')) { clearInterval(checkDialog); resolve(); }
            }, 100);
          });
          if (!cambios) return;
          await KajaApi.actualizarUsuario(id, cambios);
          toastKaja('USUARIO ACTUALIZADO', 'ok');
        } else if (section === 'usuarios' && action.dataset.action === 'passwordUser') {
          const password = await promptKaja('Nueva contraseña (mínimo 8 caracteres):');
          if (password) await KajaApi.cambiarPasswordUsuario(id, password);
        } else if (section === 'usuarios' && action.dataset.action === 'toggleUser') {
          await KajaApi.cambiarEstadoUsuario(id, Number(action.dataset.active) !== 1);
        } else if (section === 'roles' && action.dataset.action === 'editRole') {
          if (!esDesarrollador()) return toastKaja('Solo el desarrollador puede editar roles', 'warn');
          const role = (await KajaApi.roles()).find((item) => String(item.id) === String(id));
          if (!role) return toastKaja('Rol no encontrado', 'warn');
          const todosPermisos = await KajaApi.permisos ? await KajaApi.permisos() : [];
          const permisosActuales = new Set(role.permisos || []);
          const permisosHtml = todosPermisos.map((p) => {
            const codigo = String(p.codigo || p);
            const nombre = String(p.nombre || codigo);
            return `<label class="form-check-label d-block mb-2"><input type="checkbox" class="form-check-input" name="permiso" value="${escapeHtml(codigo)}" ${permisosActuales.has(codigo) ? 'checked' : ''}> ${escapeHtml(nombre)}</label>`;
          }).join('');
          const dialogHtml = `
            <div class="modal fade show" tabindex="-1" style="display:block;background:rgba(2,6,23,.78);backdrop-filter:blur(3px)">
              <div class="modal-dialog modal-dialog-centered modal-lg">
                <div class="modal-content kaja-modal">
                  <div class="modal-header"><h5 class="modal-title">Editar Rol - ${escapeHtml(role.nombre)}</h5><button type="button" class="btn-close btn-close-white" onclick="this.closest('.modal').remove()" aria-label="Cerrar"></button></div>
                  <div class="modal-body">
                    <div class="mb-3"><label class="form-label">Nombre del rol</label><input type="text" id="editRoleNombre" class="form-control" value="${escapeHtml(role.nombre)}" required></div>
                    <label class="form-label">Selecciona los permisos para este rol:</label>
                    <div class="border rounded p-3 bg-dark" style="max-height:360px;overflow-y:auto">${permisosHtml || '<p class="text-muted">Sin permisos disponibles</p>'}</div>
                  </div>
                  <div class="modal-footer">
                    <button type="button" class="btn btn-outline-secondary btn-sm" onclick="this.closest('.modal').remove()">Cancelar</button>
                    <button type="button" class="btn btn-kaja btn-sm" id="confirmEditRoleBtn">Guardar rol</button>
                  </div>
                </div>
              </div>
            </div>`;
          document.body.insertAdjacentHTML('beforeend', dialogHtml);
          const confirmEditRoleBtn = document.getElementById('confirmEditRoleBtn');
          const rolDialog = document.querySelector('.modal.show');
          let rolSeleccionado = null;
          confirmEditRoleBtn.onclick = () => {
            const nombre = document.getElementById('editRoleNombre')?.value.trim();
            const checks = rolDialog.querySelectorAll('input[name="permiso"]:checked');
            const permisosSeleccionados = Array.from(checks).map(cb => cb.value);
            if (!nombre) { alertKaja('El nombre del rol es obligatorio'); return; }
            rolSeleccionado = { nombre, permisos: permisosSeleccionados };
            rolDialog.remove();
          };
          rolDialog.querySelector('.btn-close')?.addEventListener('click', () => rolDialog.remove());
          const cancelRoleBtn = rolDialog.querySelector('.btn-outline-secondary');
          if (cancelRoleBtn) cancelRoleBtn.onclick = () => rolDialog.remove();
          await new Promise(resolve => {
            const checkDialog = setInterval(() => {
              if (!document.querySelector('.modal.show')) { clearInterval(checkDialog); resolve(); }
            }, 100);
          });
          if (!rolSeleccionado) return;
          await KajaApi.actualizarRol(id, rolSeleccionado);
          toastKaja('ROL ACTUALIZADO', 'ok');
        }
        loadSection(section);
      } catch (error) { toastKaja(error.message || 'No se pudo completar la acción', 'err'); }
    };
  } catch (error) { renderError(error.message || 'Error al cargar los datos'); }
}

/* ==========================================================
   PANTALLA DE MEJORA A PRO (fase 3).
   Se muestra dentro de #content cuando la empresa no tiene el plan.
   El backend tambien bloquea el endpoint: esto es solo la cortina visual.
   ========================================================== */
function renderUpsellPro(seccion) {
  const content = document.getElementById('content');
  if (!content) return;

  const datos = {
    turnos: {
      titulo: 'Turnos',
      icono: 'fa-calendar-days',
      texto: 'La rejilla semanal de turnos (arrastra y guarda por empleado y día) es una función del plan PRO.',
      puntos: ['Rejilla tipo Excel: empleados × días', 'Turnos MANANA / TARDE / NOCHE / FINDE', 'Horarios automáticos por tipo de turno', 'Lista de turnos programados con estados']
    }
  }[seccion] || {
    titulo: 'Esta función',
    icono: 'fa-lock',
    texto: 'Esta función está disponible en el plan PRO.',
    puntos: []
  };

  content.innerHTML = `
    <div class="top">
      <div>
        <h1>${datos.titulo}</h1>
        <p>Plan ${getPlanEmpresa()} · disponible en PRO</p>
      </div>
      <div class="clock" id="clock"></div>
    </div>

    <section class="upsell-pro" aria-labelledby="upsellTitulo">
      <div class="upsell-pro-icono"><i class="fa-solid ${datos.icono}"></i></div>
      <span class="upsell-pro-chip"><i class="fa-solid fa-crown"></i> Plan PRO</span>
      <h2 id="upsellTitulo">${datos.titulo} es una función PRO</h2>
      <p class="upsell-pro-texto">${datos.texto}</p>

      ${datos.puntos.length ? `<ul class="upsell-pro-lista">${datos.puntos.map((punto) => `<li><i class="fa-solid fa-check"></i>${punto}</li>`).join('')}</ul>` : ''}

      <div class="upsell-pro-acciones">
        <a class="btn btn-kaja" href="https://wa.me/573213775435?text=${encodeURIComponent('Hola KAJA, quiero activar el plan PRO para mi empresa')}" target="_blank" rel="noopener">
          <i class="fa-brands fa-whatsapp"></i> Activar plan PRO
        </a>
        <button type="button" class="btn btn-outline-light" data-section="dashboard">
          <i class="fa-solid fa-arrow-left"></i> Volver al dashboard
        </button>
      </div>

      <p class="upsell-pro-nota">Tu plan actual es <strong>${getPlanEmpresa()}</strong> con un límite de <strong>${getLimiteUsuariosEmpresa()} usuario(s)</strong>.</p>
    </section>
  `;

  content.querySelector('[data-section="dashboard"]')?.addEventListener('click', () => {
    marcarSeccionActiva('dashboard');
    loadSection('dashboard');
  });

  startClock();
}

function loadSection(section) {
  const content = document.getElementById('content');
  if (isGuestSession() && ['ventas', 'empresas', 'usuarios', 'roles', 'developer', 'turnos'].includes(section)) {
    toastKaja('Modo invitado: solo puedes consultar información general.', 'warn');
    section = 'dashboard';
  }
  if (section === 'empresas' || section === 'usuarios' || section === 'roles') {
    loadAdminSectionApi(section);
    return;
  }

  /* Turnos: rejilla semanal arrastrable (empleados x dias).
     PLAN PRO (fase 3): si la empresa no tiene PRO se muestra el aviso
     en vez de la rejilla (el backend igual devuelve 403). */
  if (section === 'turnos') {
    if (!esPlanPro()) {
      renderUpsellPro('turnos');
      return;
    }
    loadTurnosSection();
    return;
  }
  if (!content) return;

  if (section === 'dashboard') {
    content.innerHTML = `
      <div class="top">
        <div>
          <h1>Dashboard General</h1>
          <p>Panel principal de gestión de inventario KAJA</p>
        </div>
        <div class="clock" id="clock"></div>
      </div>

      <!-- CENTRO ESTADISTICO KAJA (PRIMERO EN VERSE) -->
      <div class="insight-panel" style="margin-top: 14px; margin-bottom: 24px;">
        <div class="insight-header">
          <h2>Centro estadístico KAJA</h2>
          <span id="resumenInventarioTag">Cargando datos de inventario...</span>
        </div>
        <div class="kaja-viewer-nav chart-toggle-wrap" style="margin-top:0;">
          <button class="chart-toggle active" data-stat="barras">Barras</button>
          <button class="chart-toggle" data-stat="linea">Línea</button>
          <button class="chart-toggle" data-stat="pastel">Pastel</button>
          <button class="chart-toggle" data-stat="histograma">Histograma</button>
          <button class="chart-toggle" data-stat="dispersion">Dispersión</button>
          <button class="chart-toggle" data-stat="caja">Caja</button>
          <button id="statAutoBtn" class="chart-toggle" type="button">Auto ▶</button>
        </div>
        <div class="panel-box kaja-viewer" style="margin-top:12px;">
          <div class="panel-header"><h3 id="statViewerTitle">Barras por categoría</h3><span id="statViewerTag">Comparar valores</span></div>
          <div class="kaja-viewer-box"><canvas id="statViewer" style="display:block;"></canvas><div id="statBoxplot" class="kaja-boxplot" style="display:none;width:100%;"></div></div>
          <small id="statViewerDesc" style="opacity:.7;">Barras rectangulares para comparar valores entre categorías.</small>
          <small id="statBoxplotTxt" style="opacity:.7;display:none;"></small>
          <div class="kaja-rotate-bar"><span id="statRotateBar"></span></div>
        </div>
      </div>

      <div class="cards kaja-kpi-compact" id="dashboardCards">
        <button type="button" class="card dash-go" data-go="ventas"><div class="card-icon icon-blue"><i class="fa-solid fa-sack-dollar"></i></div><div class="card-copy"><h3>Ventas del día</h3><span id="ventasDia">$0</span></div></button>
        <button type="button" class="card dash-go" data-go="ventas"><div class="card-icon icon-gold"><i class="fa-solid fa-file-invoice"></i></div><div class="card-copy"><h3>Facturas del día</h3><span id="facturasDia">0</span></div></button>
        <button type="button" class="card dash-go" data-go="ventas"><div class="card-icon icon-gold"><i class="fa-solid fa-receipt"></i></div><div class="card-copy"><h3>Ticket promedio</h3><span id="ticketPromedio">$0</span></div></button>
        <button type="button" class="card dash-go" data-go="inventario"><div class="card-icon icon-red"><i class="fa-solid fa-boxes-stacked"></i></div><div class="card-copy"><h3>Valor inventario</h3><span id="valorInventario">$0</span></div></button>
        <button type="button" class="card dash-go" data-go="ventas"><div class="card-icon icon-green"><i class="fa-solid fa-chart-line"></i></div><div class="card-copy"><h3>Ganancias Diarias</h3><span id="gananciasDia">$0</span></div></button>
      </div>

      <div class="dashboard-insights">
        <button type="button" class="ring-panel dash-go" data-go="inventario">
          <div class="progress-ring" id="stockRing"><span id="stockPercent">0%</span></div>
          <div>
            <h3>Disponibilidad</h3>
            <p id="stockHealth">Sin datos</p>
          </div>
        </button>

        <button type="button" class="bars-panel dash-go" data-go="inventario">
          <h3>Stock por nivel</h3>
          <div class="level-row"><span>Alto</span><div class="progress-bar"><span id="stockAlta" style="width:0%"></span></div></div>
          <div class="level-row"><span>Medio</span><div class="progress-bar"><span id="stockMedia" style="width:0%"></span></div></div>
          <div class="level-row"><span>Bajo</span><div class="progress-bar danger"><span id="stockBaja" style="width:0%"></span></div></div>
        </div>
      </div>

      <div class="dash-filter-bar">
        <label>Desde<input id="dashDesde" type="date" /></label>
        <label>Hasta<input id="dashHasta" type="date" /></label>
        <button id="dashFiltrar" class="btn btn-kaja btn-sm" type="button">Filtrar</button>
          <div class="ms-auto d-flex align-items-center gap-2">
            <span class="dash-turno-chip"><i class="fa-solid fa-clock"></i> Actualizado: <b id="dashboardActualizado">--</b></span>
          </div>
        </div>

      <div class="panel-box panel-actividad" style="margin-top:14px;">
          <div class="panel-header">
            <h3>Actividad reciente</h3>
            <span>Últimos movimientos registrados</span>
          </div>
          <div id="actividadList" class="ranking-list"></div>
        </div>

      <div class="analytics-grid">
        <div class="panel-box">
          <div class="panel-header"><h3>Top productos</h3><span>Por stock</span></div>
          <div id="topProductosList" class="product-list"></div>
        </div>
        <button type="button" class="panel-box dash-go" data-go="inventario">
          <div class="panel-header"><h3>Revisión rápida</h3><span>Stock crítico</span></div>
          <div id="stockCritico" class="alert-list"></div>
        </button>
      </div>

      <div class="analytics-grid">
        <button type="button" class="panel-box dash-go" data-go="usuarios">
          <div class="panel-header"><h3>Usuarios por rol</h3><span>Accesos activos</span></div>
          <div id="cajerosList" class="ranking-list"></div>
        </button>
        <button type="button" class="panel-box dash-go" data-go="ventas">
          <div class="panel-header"><h3>Resumen del día</h3><span>Operación</span></div>
          <div id="resumenDiaList" class="ranking-list"></div>
        </button>
      </div>

      <div class="panel-box" style="margin-top:22px;border:1px dashed rgba(56,189,248,.5);background:linear-gradient(120deg,rgba(56,189,248,.12),rgba(250,204,21,.1));">
        <div class="panel-header"><h3>KAJA APP</h3><span>Próximamente</span></div>
        <p style="color:#cbd5e1;font-size:.85rem;margin:0;">Puente backend listo en <b>/api/app/status</b> y <b>/api/app/sync</b>. El módulo móvil queda reservado para una próxima integración.</p>
      </div>
    `;

    startClock();
    const productos = JSON.parse(localStorage.getItem('kajaProductos') || '[]');
    const listaProductos = Array.isArray(productos) ? productos : [];

    const total = listaProductos.length;
    const activos = listaProductos.filter((item) => Number(item.activo) === 1).length;
    const stockTotal = listaProductos.reduce((sum, item) => sum + Number(item.stock || 0), 0);
    const valorTotal = listaProductos.reduce((sum, item) => sum + Number(item.precio || 0) * Number(item.stock || 0), 0);
    const stockAlta = listaProductos.filter((item) => Number(item.stock || 0) > 20).length;
    const stockMedia = listaProductos.filter((item) => Number(item.stock || 0) >= 8 && Number(item.stock || 0) <= 20).length;
    const stockBaja = listaProductos.filter((item) => Number(item.stock || 0) < 8).length;
    const disponibilidad = Math.round((activos / Math.max(total, 1)) * 100);

    document.getElementById('stockPercent').textContent = `${disponibilidad}%`;
    document.getElementById('stockHealth').textContent = disponibilidad >= 70 ? 'Inventario saludable' : 'Requiere revisión';
    document.getElementById('stockRing').style.background = `conic-gradient(#38bdf8 0 ${disponibilidad}%, #1f2937 ${disponibilidad}% 100%)`;
    document.getElementById('stockAlta').style.width = `${(stockAlta / Math.max(total, 1)) * 100}%`;
    document.getElementById('stockMedia').style.width = `${(stockMedia / Math.max(total, 1)) * 100}%`;
    document.getElementById('stockBaja').style.width = `${(stockBaja / Math.max(total, 1)) * 100}%`;
    document.getElementById('resumenInventarioTag').textContent = `Stock ${stockTotal} · Valor $${valorTotal.toLocaleString('es-CO')}`;

    /* DASHBOARD CLICKEABLE: cada tarjeta/panel navega a su seccion */
    const irA = (seccion) => {
      const item = document.querySelector(`.menu-item[data-section="${seccion}"]`);
      if (!item) { toastKaja('Tu rol no tiene acceso a esa sección', 'warn'); return; }
      marcarSeccionActiva(seccion);
      loadSection(seccion);
    };
    document.querySelectorAll('.dash-go').forEach((tarjeta) => {
      tarjeta.onclick = () => irA(tarjeta.dataset.go || 'dashboard');
    });
    document.getElementById('statViewer')?.addEventListener('click', () => irA('ventas'));
    /* PANEL DE ACTIVIDAD: sustituye al de turnos que vivia en el dashboard.
       La programacion de turnos queda unicamente en la seccion Turnos. */
    const pintarActividad = async () => {
      const lista = document.getElementById('actividadList');
      const reloj = document.getElementById('dashboardActualizado');
      if (reloj) {
        reloj.textContent = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
      }
      if (!lista) return;

      const eventos = [];
      const hoy = new Date().toISOString().slice(0, 10);

      try {
        const ventas = await KajaApi.ventas({ page: 1, pageSize: 5 }).catch(() => null);
        const datos = (ventas && ventas.data) || [];
        datos.slice(0, 4).forEach((v) => {
          eventos.push({
            icono: 'fa-file-invoice',
            titulo: `Factura ${v.numero_factura || ''}`.trim(),
            detalle: v.fecha_creacion ? String(v.fecha_creacion).slice(0, 16).replace('T', ' ') : 'Registrada en el sistema',
            valor: formatMoney(Number(v.total || 0))
          });
        });
      } catch (error) { /* sin permiso VENTA_VER */ }

      try {
        const criticos = [...listaProductos].filter((p) => Number(p.stock || 0) <= 10).slice(0, 3);
        criticos.forEach((p) => {
          eventos.push({
            icono: 'fa-triangle-exclamation',
            titulo: p.nombre,
            detalle: `Stock bajo: ${p.stock || 0} unidades`,
            valor: 'Revisar'
          });
        });
      } catch (error) { /* sin inventario */ }

      try {
        const empresa = KajaApi.empresas ? await KajaApi.empresas().catch(() => null) : null;
        if (empresa && empresa.length) {
          eventos.push({
            icono: 'fa-building',
            titulo: `${empresa.length} empresa(s) registrada(s)`,
            detalle: 'Panel multiempresa activo',
            valor: 'Ver'
          });
        }
      } catch (error) { /* sin permiso EMPRESA_VER */ }

      lista.innerHTML = eventos.length
        ? eventos.slice(0, 7).map((e) => `
          <div class="ranking-row">
            <div class="ranking-copy">
              <strong><i class="fa-solid ${e.icono}"></i> ${escapeHtml(e.titulo)}</strong>
              <small>${escapeHtml(e.detalle)}</small>
            </div>
            <span class="ranking-value">${e.valor}</span>
          </div>
        `).join('')
        : "<p class='empty-state-small'>Sin actividad registrada por ahora</p>";
    };
    pintarActividad();
    document.getElementById('valorInventario').textContent = formatMoney(valorTotal);

    const reportHasta = new Date().toISOString().slice(0, 10);
    const reportDesde = new Date(Date.now() - (29 * 24 * 60 * 60 * 1000)).toISOString().slice(0, 10);
    if (document.getElementById('dashDesde')) document.getElementById('dashDesde').value = reportDesde;
    if (document.getElementById('dashHasta')) document.getElementById('dashHasta').value = reportHasta;
    async function cargarDashboard(desde, hasta) {
      try {
        const [report, invData] = await Promise.all([
          KajaApi.dashboard({ desde, hasta }).catch(() => ({})),
          KajaApi.inventarioReporte().catch(() => null)
        ]);

        // Actualizar inventario fresco de la base de datos
        const prods = Array.isArray(invData) ? invData : JSON.parse(localStorage.getItem('kajaProductos') || '[]');
        if (Array.isArray(invData)) {
          localStorage.setItem('kajaProductos', JSON.stringify(invData));
        }

        const totProds = prods.length;
        const actProds = prods.filter((p) => Number(p.activo) === 1).length;
        const stockTot = prods.reduce((s, p) => s + Number(p.stock || 0), 0);
        const valorTot = prods.reduce((s, p) => s + Number(p.precio || 0) * Number(p.stock || 0), 0);
        const disp = totProds ? Math.round((actProds / totProds) * 100) : 0;

        // KPIs de inventario y disponibilidad
        const elValInv = document.getElementById('valorInventario'); if (elValInv) elValInv.textContent = formatMoney(valorTot);
        const elStockPct = document.getElementById('stockPercent'); if (elStockPct) elStockPct.textContent = `${disp}%`;
        const elStockHealth = document.getElementById('stockHealth'); if (elStockHealth) elStockHealth.textContent = disp >= 70 ? 'Inventario saludable' : (totProds ? 'Requiere revisión' : 'Sin productos');
        const elStockRing = document.getElementById('stockRing'); if (elStockRing) elStockRing.style.background = `conic-gradient(#38bdf8 0 ${disp}%, #1f2937 ${disp}% 100%)`;

        // Tag del Centro Estadistico KAJA
        const elResumenTag = document.getElementById('resumenInventarioTag');
        if (elResumenTag) {
          elResumenTag.textContent = `Stock: ${stockTot} und · Valor: ${formatMoney(valorTot)} · ${totProds} productos`;
        }

        // KPIs de ventas del día / reporte
        const kpis = report.kpis || {};
        const elVentasDia = document.getElementById('ventasDia'); if (elVentasDia) elVentasDia.textContent = formatMoney(kpis.ventas || 0);
        const elTicketProm = document.getElementById('ticketPromedio'); if (elTicketProm) elTicketProm.textContent = formatMoney(kpis.ticket_promedio || 0);
        const elFacturasDia = document.getElementById('facturasDia'); if (elFacturasDia) elFacturasDia.textContent = String(kpis.facturas || 0);

        const elGananciasDia = document.getElementById('gananciasDia'); if (elGananciasDia) elGananciasDia.textContent = formatMoney(kpis.utilidad || 0);

        // Top productos
        if (report.top_productos && report.top_productos.length) {
          const elTop = document.getElementById('topProductosList');
          if (elTop) {
            elTop.innerHTML = report.top_productos.slice(0, 4).map((p) => `
              <div class="state-item"><div><strong>${escapeHtml(p.nombre)}</strong><small>${Number(p.unidades || 0)} und · ${formatMoney(p.total || 0)}</small></div><span>${p.unidades || 0}</span></div>`).join('');
          }
        } else if (prods.length) {
          const elTop = document.getElementById('topProductosList');
          if (elTop) {
            elTop.innerHTML = [...prods].sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0)).slice(0, 4).map((p) => `
              <div class="state-item"><div><strong>${escapeHtml(p.nombre)}</strong><small>${escapeHtml(p.codigo || 'Sin código')} · ${formatMoney(p.precio || 0)}</small></div><span>${p.stock || 0} und</span></div>`).join('');
          }
        }

        // Stock por nivel
        if (report.stock_por_nivel) {
          const niv = report.stock_por_nivel;
          const tot = Number(niv.total || 0) || 1;
          const elSA = document.getElementById('stockAlta'); if (elSA) elSA.style.width = `${(Number(niv.alto || 0) / tot) * 100}%`;
          const elSM = document.getElementById('stockMedia'); if (elSM) elSM.style.width = `${(Number(niv.medio || 0) / tot) * 100}%`;
          const elSB = document.getElementById('stockBaja'); if (elSB) elSB.style.width = `${(Number(niv.bajo || 0) / tot) * 100}%`;
        } else if (prods.length) {
          const sAlta = prods.filter((p) => Number(p.stock || 0) > 20).length;
          const sMedia = prods.filter((p) => Number(p.stock || 0) >= 8 && Number(p.stock || 0) <= 20).length;
          const sBaja = prods.filter((p) => Number(p.stock || 0) < 8).length;
          const elSA = document.getElementById('stockAlta'); if (elSA) elSA.style.width = `${(sAlta / totProds) * 100}%`;
          const elSM = document.getElementById('stockMedia'); if (elSM) elSM.style.width = `${(sMedia / totProds) * 100}%`;
          const elSB = document.getElementById('stockBaja'); if (elSB) elSB.style.width = `${(sBaja / totProds) * 100}%`;
        }

        // Alertas de stock crítico
        const elCrit = document.getElementById('stockCritico');
        if (elCrit) {
          if (report.alertas && report.alertas.length) {
            elCrit.innerHTML = report.alertas.slice(0, 4).map((p) => `
              <div class="state-item warning"><div><strong>${escapeHtml(p.nombre)}</strong><small>${p.stock || 0} unidades</small></div><span>Revisar</span></div>`).join('');
          } else {
            const critProds = prods.filter((p) => Number(p.stock || 0) <= 10).slice(0, 4);
            elCrit.innerHTML = critProds.length
              ? critProds.map((p) => `
                <div class="state-item warning"><div><strong>${escapeHtml(p.nombre)}</strong><small>${p.stock || 0} unidades</small></div><span>Revisar</span></div>`).join('')
              : "<p class='empty-state-small'>Sin alertas por stock</p>";
          }
        }

        // Dibujar el Centro Estadístico KAJA con datos consolidados
        try { dibujarEstadisticasKaja(report); } catch (e) {}
      } catch (e) {
        console.error('Error al cargar dashboard:', e);
      }
    }
    cargarDashboard(reportDesde, reportHasta);
    document.getElementById('dashFiltrar')?.addEventListener('click', () => {
      const d = document.getElementById('dashDesde')?.value || reportDesde;
      const h = document.getElementById('dashHasta')?.value || reportHasta;
      cargarDashboard(d, h);
    });

    document.getElementById('topProductosList').innerHTML = [...listaProductos].sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0)).slice(0, 4).map((producto) => `
      <div class="state-item">
        <div><strong>${escapeHtml(producto.nombre)}</strong><small>${escapeHtml(producto.codigo || 'Sin código')}</small></div>
        <span>${producto.stock || 0} und</span>
      </div>
    `).join('');

    const criticos = [...listaProductos].filter((producto) => Number(producto.stock || 0) <= 10).slice(0, 4);
    document.getElementById('stockCritico').innerHTML = criticos.length
      ? criticos.map((producto) => `
        <div class="state-item warning">
          <div><strong>${escapeHtml(producto.nombre)}</strong><small>${producto.stock || 0} unidades</small></div>
          <span>Revisar</span>
        </div>
      `).join('')
      : "<p class='empty-state-small'>Sin alertas por stock</p>";

    /* PANELES DE CIERRE: usuarios y empresas reales, sin depender de turnos */
    const pintarPanelesResumen = async () => {
      const listaUsuarios = document.getElementById('cajerosList');
      const listaResumen = document.getElementById('resumenDiaList');
      if (!listaUsuarios || !listaResumen) return;

      let usuarios = [];
      try {
        const respuesta = await KajaApi.usuarios({ page: 1, pageSize: 100 });
        const deLaApi = (respuesta && respuesta.data) || [];
        if (deLaApi.length) usuarios = deLaApi;
      } catch (error) { /* sin permiso USUARIO_VER: sin datos locales */ }

      let empresas = [];
      try {
        empresas = (await KajaApi.empresas()) || [];
      } catch (error) { /* sin permiso EMPRESA_VER */ }

      const usuariosActivos = usuarios.filter((u) => Number(u.activo) !== 0);
      const empresasRegistradas = empresas.length || '—';

      const Equipos = ['CAJERO', 'INVENTARIO', 'ADMINISTRADOR', 'EDITOR'];
      const porRol = Equipos.map((rol) => ({
        rol,
        total: usuariosActivos.filter((u) => String(u.rol || '').toUpperCase() === rol).length
      })).filter((r) => r.total > 0);

      listaUsuarios.innerHTML = porRol.length
        ? porRol.map((r) => `
          <div class="ranking-row">
            <div class="ranking-copy"><strong>${r.rol}</strong><small>Usuarios con este rol</small></div>
            <span class="ranking-value">${r.total}</span>
          </div>`).join('')
        : '<div class="state-item"><div><strong>Sin usuarios</strong><small>No hay registros activos</small></div></div>';

      const empresasActivas = empresas.filter((e) => Number(e.activo) === 1).length;
      listaResumen.innerHTML = `
        <div class="ranking-row">
          <div class="ranking-copy"><strong>Usuarios activos</strong><small>Con acceso al sistema</small></div>
          <span class="ranking-value">${usuariosActivos.length}</span>
        </div>
        <div class="ranking-row">
          <div class="ranking-copy"><strong>Empresas registradas</strong><small>${empresasActivas} activa(s)</small></div>
          <span class="ranking-value">${empresasRegistradas}</span>
        </div>
      `;
    };
    pintarPanelesResumen();

    return;
  }

  if (section === 'ventas') {
    /* LOS PRODUCTOS SIEMPRE VIENEN DE MySQL: SE RECARGAN AL ENTRAR A VENTAS
       PARA QUE CELULAR Y PC VENDAN SOBRE EL MISMO INVENTARIO. */
    let productos = getInventoryProducts();
    const refrescarProductosVentas = async () => {
      try {
        const frescos = await fetchProductosApi();
        const lista = Array.isArray(frescos) ? frescos : (frescos && frescos.data ? frescos.data : []);
        if (lista.length) {
          productos = lista;
          localStorage.setItem('kajaProductos', JSON.stringify(lista));
          repintarListaProductosVentas();
          return true;
        }
      } catch (error) {
        toastKaja(error.message || 'No se pudo sincronizar el inventario con el servidor', 'err');
      }
      return false;
    };
    const repintarListaProductosVentas = () => {
      const picker = document.getElementById('productPicker');
      if (!picker) return;
      const lista = (productos || []).slice(0, 48);
      picker.innerHTML = lista.length ? lista.map((producto) => `
              <div class="sale-product-item" data-product-id="${producto.id}">
                <div>
                  <strong>${escapeHtml(producto.nombre)}</strong>
                  <small>${escapeHtml(producto.codigo || 'Sin código')} · Stock ${Number(producto.stock || 0)}</small>
                </div>
                <span>${formatMoney(producto.precio || 0)}</span>
              </div>
            `).join('') : '<div class="empty-sale">No hay productos en el inventario. Recarga o agrega productos.</div>';
    };
    /* SE RECARGA EL INVENTARIO DESDE EL SERVIDOR AL ABRIR LA CAJA (SOLO CON SESION REAL) */
    if (localStorage.getItem('token') && !isGuestSession()) {
      refrescarProductosVentas();
    }
    const cartKey = 'kajaVentaActual';

    function renderSalesCart() {
      const cart = JSON.parse(sessionStorage.getItem(cartKey) || '[]');
      const lista = document.getElementById('saleCart');
      const subtotal = cart.reduce((sum, item) => sum + Number(item.precio || 0) * Number(item.cantidad || 1), 0);
      const iva = subtotal * 0.19;
      const total = subtotal + iva;
      const itemsCount = cart.reduce((sum, item) => sum + Number(item.cantidad || 0), 0);
      const facturaActual = getLastInvoice();
      const actualizarDisplay = () => {
        const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        setText('saleSubtotal', formatMoney(subtotal));
        setText('saleIva', formatMoney(iva));
        setText('saleTotal', formatMoney(total));
        setText('posDisplayTotal', formatMoney(total));
        setText('posDisplaySubtotal', formatMoney(subtotal));
        setText('posDisplayIva', formatMoney(iva));
        setText('posDisplayItems', `${itemsCount} ${itemsCount === 1 ? 'artículo' : 'artículos'}`);
        const recibidoInput = document.getElementById('saleRecibido');
        const cambioEl = document.getElementById('saleCambio');
        if (recibidoInput && cambioEl) {
          const recibido = Number(recibidoInput.value || 0);
          const cambio = recibido - total;
          if (!recibido) {
            cambioEl.textContent = `Cambio: ${formatMoney(0)}`;
            cambioEl.className = 'pos-cambio';
          } else if (cambio >= 0) {
            cambioEl.textContent = `Cambio: ${formatMoney(cambio)}`;
            cambioEl.className = 'pos-cambio ok';
          } else {
            cambioEl.textContent = `Falta: ${formatMoney(Math.abs(cambio))}`;
            cambioEl.className = 'pos-cambio warn';
          }
        }
      };

      if (!lista) return;
      if (!cart.length) {
        lista.innerHTML = '<div class="empty-sale">No hay productos en la caja.</div>';
        actualizarDisplay();
        if (facturaActual) {
          renderInvoicePreview(facturaActual);
        } else {
          const preview = document.getElementById('invoicePreview');
          if (preview) preview.innerHTML = '<div class="empty-sale">La factura aparecerá aquí cuando generes la venta.</div>';
        }
        return;
      }

      lista.innerHTML = cart.map((item) => {
        const precio = Number(item.precio || 0);
        const cantidad = Number(item.cantidad || 1);
        return `
        <div class="sale-item-row">
          <div class="sale-item-info">
            <strong>${escapeHtml(item.nombre)}</strong>
            <small>${cantidad} × ${formatMoney(precio)} = <b>${formatMoney(precio * cantidad)}</b></small>
          </div>
          <div class="sale-actions">
            <button type="button" class="qty-btn" data-action="decrease" data-id="${item.id}">-</button>
            <span class="qty-value">${cantidad}</span>
            <button type="button" class="qty-btn" data-action="increase" data-id="${item.id}">+</button>
          </div>
        </div>`;
      }).join('');

      actualizarDisplay();
    }

    function addProductToCart(producto) {
      const cart = JSON.parse(sessionStorage.getItem(cartKey) || '[]');
      const productoId = Number(producto.id);
      const stockDisp = Number(producto.stock ?? 999999);
      const existing = cart.find((item) => Number(item.id) === productoId);
      const enCarrito = existing ? Number(existing.cantidad || 0) : 0;
      if (enCarrito + 1 > stockDisp) { toastKaja('STOCK INSUFICIENTE: ' + producto.nombre + ' (disp ' + stockDisp + ')', 'err'); return; }
      if (existing) { existing.cantidad += 1; }
      else { cart.push({ id: productoId, nombre: producto.nombre, precio: Number(producto.precio || 0), cantidad: 1, codigo: producto.codigo || '' }); }
      sessionStorage.setItem(cartKey, JSON.stringify(cart));
      renderSalesCart();
    }

    function handleCartChange(id, direction) {
      const cart = JSON.parse(sessionStorage.getItem(cartKey) || '[]');
      const item = cart.find((entry) => Number(entry.id) === Number(id));
      if (!item) return;
      if (direction === 'increase') item.cantidad += 1;
      if (direction === 'decrease') item.cantidad -= 1;
      const filtered = cart.filter((entry) => entry.cantidad > 0);
      sessionStorage.setItem(cartKey, JSON.stringify(filtered));
      renderSalesCart();
    }

    async function renderReports() {
      const reportList = document.getElementById('dailyReport');
      if (!reportList) return;
      const today = new Date().toISOString().slice(0, 10);
      try {
        const response = await KajaApi.ventas({ desde: today, hasta: today, page: 1, pageSize: 25 });
        const sales = response.data || [];
        if (!sales.length) {
          reportList.innerHTML = '<div class="empty-sale">Aún no hay ventas del día.</div>';
          return;
        }
        const total = sales.reduce((sum, item) => sum + Number(item.total || 0), 0);
        reportList.innerHTML = `
          <div class="report-item"><div><strong>Facturas</strong><small>${sales.length} ventas</small></div><span>${sales.length}</span></div>
          <div class="report-item"><div><strong>Valor total</strong><small>Reporte del día</small></div><span>${formatMoney(total)}</span></div>
          ${sales.slice(0, 6).map((factura) => `
            <div class="report-item" data-invoice-number="${escapeHtml(factura.numero_factura)}">
              <div><strong>${escapeHtml(factura.numero_factura)}</strong><small>${new Date(factura.fecha_creacion).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</small></div>
              <div class="report-actions">
                <button type="button" class="mini-btn mini-btn-light" data-action="select-invoice" data-invoice-id="${factura.id}">Ver</button>
                ${factura.estado === 'EMITIDA' ? `<button type="button" class="mini-btn mini-btn-danger" data-action="annul-invoice" data-invoice-id="${factura.id}">Anular</button>` : ''}
                <button type="button" class="mini-btn mini-btn-danger" data-action="delete-invoice" data-invoice-id="${factura.id}" title="Eliminar definitivamente">Eliminar</button>
              </div>
              <span>${formatMoney(factura.total)}</span>
            </div>
          `).join('')}
        `;
      } catch (error) {
        reportList.innerHTML = `<div class="empty-sale">${escapeHtml(error.message || 'No se pudo cargar el reporte diario')}</div>`;
      }
    }

    /* FACTURA SEGUN LEGISLACION COLOMBIANA (DIAN): NIT, REGIMEN, RESOLUCION, CUFE, IVA DISCRIMINADO */
    function getEmpresaFiscal() {
      const ses = JSON.parse(localStorage.getItem('empresaSession') || '{}');
      return {
        nombre: ses.nombre || getEmpresaLabel(),
        nit: ses.nit || DEFAULT_NIT,
        direccion: ses.direccion || 'Colombia',
        telefono: ses.telefono || '',
        regimen: ses.regimen || 'Responsable de IVA',
        resolucion: ses.resolucion || 'Resolución DIAN de facturación vigente',
        prefijo: ses.prefijo || 'FAC'
      };
    }
    function generarCufe(numero, total, nit) {
      const base = `${numero}|${total}|${nit}|${new Date().toISOString()}`;
      let h = 0;
      for (let i = 0; i < base.length; i++) { h = (h * 31 + base.charCodeAt(i)) >>> 0; }
      return (h.toString(16) + base.length.toString(16)).toUpperCase().padStart(16, '0').slice(0, 32);
    }
    /* PALETA DOBLE: TEMA OSCURO EN PANTALLA Y PAPEL BLANCO PARA IMPRESION / PDF */
    function paletaFactura(modo) {
      /* logo: en ambos casos se muestra el LOGO ORIGINAL de KAJA con sus colores.
         Antes en pantalla se invertia a blanco y no se reconnaia. */
      if (modo === 'impresion') {
        return {
          texto: '#0f172a', suave: '#334155', tenue: '#64748b',
          acento: '#0369a1', resaltado: '#b45309',
          borde: '#cbd5e1', bordeSuave: '#e2e8f0',
          okBg: '#dcfce7', okTexto: '#166534', noBg: '#fee2e2', noTexto: '#991b1b',
          logo: 'none', logoFondo: '#ffffff'
        };
      }
      return {
        texto: '#f8fafc', suave: '#cbd5e1', tenue: '#cbd5e1',
        acento: '#7dd3fc', resaltado: '#facc15',
        borde: 'rgba(148,163,184,0.25)', bordeSuave: 'rgba(148,163,184,0.1)',
        okBg: 'rgba(34,197,94,.2)', okTexto: '#86efac', noBg: 'rgba(239,68,68,.2)', noTexto: '#fca5a5',
        logo: 'none', logoFondo: 'rgba(255,255,255,0.92)'
      };
    }

    function generarFacturaHtml(factura, modo = 'pantalla') {
      const c = paletaFactura(modo);
      const emp = getEmpresaFiscal();
      const invoiceNumber = factura.numero || factura.numero_factura || 'FAC-000';
      const invoiceDate = factura.fecha || factura.fecha_creacion || new Date().toISOString();
      const items = factura.items || factura.detalles || [];
      const subtotal = Number(factura.subtotal || 0);
      const iva = Number(factura.iva || 0);
      const total = Number(factura.total || 0);
      const cufe = factura.cufe || generarCufe(invoiceNumber, total, emp.nit);
      const estado = factura.estado || 'EMITIDA';
      const cajero = factura.usuario_nombre || factura.usuario || getActiveUserLabel();

      return `
        <div class="ticket-box" style="position:relative;">
          ${estado === 'ANULADA' ? '<div style="position:absolute;top:40%;left:50%;transform:translate(-50%,-50%) rotate(-20deg);border:3px solid #ef4444;color:#ef4444;font-size:2rem;font-weight:900;padding:8px 24px;border-radius:12px;opacity:0.85;pointer-events:none;z-index:2;">ANULADA</div>' : ''}
          <div class="invoice-head">
            <div class="invoice-brand">
              <div class="ticket-mark" aria-label="KAJA" style="background:${c.logoFondo}; border:1px solid ${c.borde}; padding:4px; border-radius:12px; display:flex; align-items:center; justify-content:center;">
                <img src="../landing/assets/logo-kaja.png" alt="Logo KAJA" style="width: 54px; height: 54px; object-fit: contain; filter: ${c.logo};" />
              </div>
              <div>
                <h4 style="margin:0;color:${c.texto};font-size:1.15rem;">${escapeHtml(emp.nombre)}</h4>
                <small style="color:${c.tenue};display:block;">NIT: ${escapeHtml(emp.nit)} · ${escapeHtml(emp.regimen)}</small>
                <small style="color:${c.tenue};display:block;">${escapeHtml(emp.direccion)}${emp.telefono ? ' · Tel ' + escapeHtml(emp.telefono) : ''}</small>
              </div>
            </div>
            <div class="invoice-number-wrap" style="text-align:right;">
              <span class="invoice-tag" style="color:${c.resaltado};font-weight:700;">FACTURA ELECTRÓNICA</span>
              <strong style="color:${c.acento};font-size:1.25rem;display:block;">${escapeHtml(invoiceNumber)}</strong>
              <span class="badge" style="background:${estado === 'EMITIDA' ? c.okBg : c.noBg};color:${estado === 'EMITIDA' ? c.okTexto : c.noTexto};font-size:0.7rem;">${escapeHtml(estado)}</span>
            </div>
          </div>
          <div class="ticket-meta" style="display:flex;justify-content:space-between;margin-top:10px;font-size:0.75rem;color:${c.suave};">
            <span><b>Fecha:</b> ${new Date(invoiceDate).toLocaleString('es-CO')}</span>
            <span><b>Medio de pago:</b> ${escapeHtml(factura.metodo_pago || factura.metodo || 'EFECTIVO')}</span>
          </div>
          <div class="ticket-meta" style="display:flex;justify-content:space-between;margin-top:4px;font-size:0.75rem;color:${c.suave};">
            <span><b>Adquiriente:</b> Consumidor final</span>
            <span><b>Caja:</b> ${escapeHtml(factura.caja || 'Caja principal')}</span>
          </div>
          <div class="ticket-meta" style="display:flex;justify-content:space-between;margin-top:4px;font-size:0.75rem;color:${c.suave};">
            <span><b>Atendido por:</b> ${escapeHtml(cajero)}</span>
            <span><b>Tipo de venta:</b> Contado</span>
          </div>
          <table class="invoice-table" style="width:100%;margin-top:12px;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:1px solid ${c.borde};color:${c.acento};font-size:0.75rem;text-transform:uppercase;">
                <th style="padding:8px 4px;text-align:left;">Descripción</th>
                <th style="padding:8px 4px;text-align:center;">Cant.</th>
                <th style="padding:8px 4px;text-align:right;">Vlr Unit.</th>
                <th style="padding:8px 4px;text-align:right;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${items.length ? items.map((item) => {
                const pu = Number(item.precio ?? item.precio_unitario) || 0;
                const cant = Number(item.cantidad || 1);
                return `
                <tr style="border-bottom:1px solid ${c.bordeSuave};color:${c.texto};font-size:0.82rem;">
                  <td style="padding:8px 4px;">${escapeHtml(item.nombre || item.nombre_producto || 'Producto')}</td>
                  <td style="padding:8px 4px;text-align:center;">${cant}</td>
                  <td style="padding:8px 4px;text-align:right;">${formatMoney(pu)}</td>
                  <td style="padding:8px 4px;text-align:right;color:${c.acento};font-weight:600;">${formatMoney(pu * cant)}</td>
                </tr>`;
              }).join('') : `<tr><td colspan="4" style="text-align:center;padding:12px;color:${c.tenue};">Sin detalles de productos</td></tr>`}
            </tbody>
          </table>
          <div class="ticket-summary" style="margin-top:12px;border-top:1px dashed ${c.borde};padding-top:10px;">
            <div style="display:flex;justify-content:space-between;color:${c.suave};font-size:0.85rem;margin-bottom:4px;"><span>Subtotal base gravable</span><strong>${formatMoney(subtotal)}</strong></div>
            <div style="display:flex;justify-content:space-between;color:${c.suave};font-size:0.85rem;margin-bottom:4px;"><span>IVA discriminado (19%)</span><strong>${formatMoney(iva)}</strong></div>
            <div class="total" style="display:flex;justify-content:space-between;color:${c.resaltado};font-size:1.15rem;font-weight:800;border-top:1px solid ${c.borde};padding-top:6px;margin-top:6px;"><span>TOTAL A PAGAR</span><strong>${formatMoney(total)}</strong></div>
          </div>
          <div class="ticket-legal" style="margin-top:12px;border-top:1px dashed ${c.borde};padding-top:8px;font-size:0.68rem;color:${c.tenue};">
            <small style="display:block;">${escapeHtml(emp.resolucion)}</small>
            <small style="display:block;">Autorización DIAN · Prefijo ${escapeHtml(emp.prefijo)} · Régimen: ${escapeHtml(emp.regimen)}</small>
            <small style="display:block;word-break:break-all;">CUFE: ${escapeHtml(cufe)}</small>
            <small style="display:block;color:${c.resaltado};margin-top:4px;">Documento oficial de venta KAJA · Generado electrónicamente</small>
          </div>
        </div>
      `;
    }

    function renderInvoicePreview(factura) {
      const preview = document.getElementById('invoicePreview');
      if (!preview) return;
      preview.innerHTML = generarFacturaHtml(factura);
    }

    // MODAL EN PANTALLA PARA VER CUALQUIER VENTA CON DETALLES E IMPRESIÓN DIRECTA
    function openInvoiceModal(factura) {
      if (!factura) return;
      document.querySelector('#modalVentaEnPantalla')?.remove();
      const invoiceNumber = factura.numero || factura.numero_factura || 'Factura';

      const totalPago = Number(factura.total || 0);
      const modalHtml = `
        <div class="modal fade show" id="modalVentaEnPantalla" tabindex="-1" style="display:block; background: rgba(2, 8, 23, 0.82); backdrop-filter: blur(8px); z-index: 9999;">
          <div class="modal-dialog modal-dialog-centered modal-lg">
            <div class="modal-content" style="background:#0f172a; color:#f8fafc; border:1px solid rgba(250,204,21,0.4); border-radius:20px; box-shadow: 0 25px 60px rgba(0,0,0,0.6);">
              <div class="modal-header d-flex justify-content-between align-items-center" style="border-bottom:1px solid rgba(148,163,184,0.18); padding:16px 20px;">
                <h5 class="modal-title d-flex align-items-center gap-2" style="font-size:1.15rem; font-weight:800; color:#f8fafc; margin:0;">
                  <i class="fa-solid fa-circle-check" style="color:#22c55e;"></i>
                  Venta registrada: ${escapeHtml(invoiceNumber)}
                </h5>
                <button type="button" class="btn-close btn-close-white" data-close-venta-modal="true" aria-label="Cerrar"></button>
              </div>
              <div class="modal-body" style="padding:20px; max-height:75vh; overflow-y:auto;">
                <div class="pos-sale-success">
                  <div class="pos-sale-success-label">TOTAL A PAGAR</div>
                  <div class="pos-sale-success-total">${formatMoney(totalPago)}</div>
                  <div class="pos-sale-success-sub">Gracias por su compra</div>
                </div>
                ${generarFacturaHtml(factura)}
              </div>
              <div class="modal-footer d-flex justify-content-between align-items-center" style="border-top:1px solid rgba(148,163,184,0.18); padding:14px 20px;">
                <div class="d-flex gap-2">
                  <button type="button" id="modalPrintPdfBtn" class="btn btn-outline-light btn-sm d-flex align-items-center gap-2">
                    <i class="fa-solid fa-print text-warning"></i> Imprimir / PDF
                  </button>
                  <button type="button" id="modalExportSingleExcelBtn" class="btn btn-outline-success btn-sm d-flex align-items-center gap-2">
                    <i class="fa-solid fa-file-excel"></i> Exportar esta venta
                  </button>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-close-venta-modal="true">Cerrar</button>
              </div>
            </div>
          </div>
        </div>
      `;

      document.body.insertAdjacentHTML('beforeend', modalHtml);
      const modal = document.getElementById('modalVentaEnPantalla');
      const close = () => modal?.remove();
      modal?.querySelectorAll('[data-close-venta-modal="true"]').forEach((btn) => btn.addEventListener('click', close));

      // Imprimir desde el modal
      document.getElementById('modalPrintPdfBtn')?.addEventListener('click', () => {
        imprimirFacturaHtml(generarFacturaHtml(factura, 'impresion'), factura.numero_factura || factura.numero);
      });

      // Exportar solo esta factura a Excel
      document.getElementById('modalExportSingleExcelBtn')?.addEventListener('click', () => {
        exportarFacturaIndividualExcel(factura);
      });
    }

    function mostrarVentaEnPantalla(factura) {
      saveLastInvoice(factura);
      renderInvoicePreview(factura);
      const preview = document.getElementById('invoicePreview');
      if (preview) {
        preview.scrollIntoView({ behavior: 'smooth', block: 'center' });
        preview.classList.add('ticket-highlight');
        setTimeout(() => preview.classList.remove('ticket-highlight'), 1600);
      }
      openInvoiceModal(factura);
    }

    function imprimirFacturaHtml(bodyContent, numeroFactura) {
      const numero = String(numeroFactura || 'Factura-KAJA').replace(/[^A-Za-z0-9._-]+/g, '-');
      const popup = window.open('', '_blank', 'width=900,height=1200');
      if (!popup) {
        toastKaja('El navegador bloqueó la ventana de impresión. Habilita las ventanas emergentes.', 'err');
        return;
      }
      const printHtml = `
        <!DOCTYPE html>
        <html lang="es">
          <head>
            <meta charset="UTF-8" />
            <title>Factura KAJA ${numero}</title>
            <style>
              @page { size: A4; margin: 12mm; }
              * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              body { font-family: Arial, sans-serif; background: #fff; color: #0f172a; padding: 24px; margin: 0; }
              .ticket-box { max-width: 650px; margin: 0 auto; border: 1px solid #dfe7ee; border-radius: 14px; padding: 22px; }
              .invoice-head { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; }
              .invoice-brand { display:flex; gap:12px; align-items:flex-start; }
              .invoice-number-wrap strong { display:block; font-size: 1.3rem; }
              .ticket-meta { display:flex; justify-content:space-between; font-size:12px; color:#475569; margin-top:6px; }
              table { width:100%; border-collapse:collapse; margin:16px 0; }
              th, td { border-bottom:1px solid #e2e8f0; padding:8px 4px; font-size:12px; text-align:left; color:#0f172a; }
              .ticket-summary div { display:flex; justify-content:space-between; padding:5px 0; color:#475569; font-size:13px; }
              .ticket-summary .total { font-size:16px; font-weight:700; color:#0f172a; border-top:1px solid #cbd5e1; padding-top:8px; }
              .ticket-legal { margin-top:16px; font-size:10px; color:#64748b; line-height:1.4; border-top:1px dashed #cbd5e1; padding-top:8px; }
              .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:10px; font-weight:700; border:1px solid #cbd5e1; }
              @media print { body { margin: 0; padding: 10px; } .ticket-box { border: none; } .no-print { display: none !important; } }
            </style>
          </head>
          <body>${bodyContent}</body>
        </html>
      `;
      popup.document.open();
      popup.document.write(printHtml);
      popup.document.close();
      popup.focus();
      const lanzarImpresion = () => { try { popup.focus(); popup.print(); } catch (e) { toastKaja('No se pudo abrir el diálogo de impresión', 'err'); } };
      if (popup.document.readyState === 'complete') setTimeout(lanzarImpresion, 350);
      else popup.onload = () => setTimeout(lanzarImpresion, 350);
    }

    // EXPORTADOR EN EXCEL RESILIENTE Y COMPLETO
    async function exportarVentasExcel(params = {}) {
      toastKaja('Generando archivo Excel de ventas...', 'ok');
      try {
        await KajaApi.exportarVentas(params);
        toastKaja('Ventas exportadas exitosamente a Excel', 'ok');
      } catch (errApi) {
        console.warn('Fallo endpoint binario de Excel, activando exportador estructurado de respaldo:', errApi);
        try {
          const resp = await KajaApi.ventas({ ...params, page: 1, pageSize: 500 });
          const rows = (resp && resp.data) || [];
          if (!rows.length) {
            toastKaja('No hay ventas para exportar en el rango seleccionado', 'warn');
            return;
          }
          // Crear CSV/Excel con codificación UTF-8 con BOM
          let csv = '\uFEFFFactura;Fecha;Hora;Caja;Medio de Pago;Usuario/Cajero;Estado;Subtotal;IVA (19%);Total\n';
          rows.forEach((v) => {
            const fDate = new Date(v.fecha_creacion);
            const fecha = fDate.toLocaleDateString('es-CO');
            const hora = fDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
            csv += `"${v.numero_factura || ''}";"${fecha}";"${hora}";"${v.caja || 'Caja principal'}";"${v.metodo_pago || 'EFECTIVO'}";"${v.usuario || ''}";"${v.estado || 'EMITIDA'}";${Number(v.subtotal || 0)};${Number(v.iva || 0)};${Number(v.total || 0)}\n`;
          });
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `kaja-ventas-${new Date().toISOString().slice(0, 10)}.csv`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(url);
          toastKaja('Archivo de ventas exportado correctamente', 'ok');
        } catch (e2) {
          toastKaja('Error al exportar ventas: ' + e2.message, 'err');
        }
      }
    }

    function exportarFacturaIndividualExcel(factura) {
      const num = factura.numero || factura.numero_factura || 'FAC';
      const items = factura.items || factura.detalles || [];
      let csv = `\uFEFFDetalle de Factura: ${num}\n`;
      csv += `Fecha: ${new Date(factura.fecha_creacion || factura.fecha || Date.now()).toLocaleString('es-CO')}\n`;
      csv += `Forma de Pago: ${factura.metodo_pago || 'EFECTIVO'}\n`;
      csv += `Estado: ${factura.estado || 'EMITIDA'}\n\n`;
      csv += 'Item;Producto;Cantidad;Precio Unitario;Subtotal\n';
      items.forEach((it, idx) => {
        const pu = Number(it.precio ?? it.precio_unitario) || 0;
        const cant = Number(it.cantidad || 1);
        csv += `${idx + 1};"${it.nombre || it.nombre_producto || ''}";${cant};${pu};${pu * cant}\n`;
      });
      csv += `\n;;Subtotal:;${Number(factura.subtotal || 0)}\n`;
      csv += `;;IVA (19%):;${Number(factura.iva || 0)}\n`;
      csv += `;;Total:;${Number(factura.total || 0)}\n`;
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `factura-${num}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toastKaja('Factura exportada a Excel', 'ok');
    }

    content.innerHTML = `
      <div class="subheader subheader-unified">
        <div>
          <div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div>
          <h1>Punto de venta</h1>
          <p>Venta rápida con facturación y reportes por caja</p>
        </div>
        <div class="d-flex gap-2 flex-wrap"><button id="posFullscreenBtn" class="btn btn-outline-light btn-sm d-flex align-items-center gap-1" type="button"><i class="fa-solid fa-expand"></i> Pantalla completa</button><button id="newSaleBtn" class="btn btn-kaja btn-sm">+ Nueva venta</button><button id="exportSalesBtn" class="btn btn-success btn-sm d-flex align-items-center gap-1"><i class="fa-solid fa-file-excel"></i> Exportar Excel</button><button id="exportInvoicePdfBtn" class="btn btn-outline-light btn-sm d-flex align-items-center gap-1"><i class="fa-solid fa-file-pdf"></i> Imprimir / PDF</button></div>
      </div>
      <div id="posVentasWrap" class="pos-ventas-wrap">
        <div class="sale-layout pos-main-grid">
          <div class="sale-panel panel-box pos-products-panel">
            <div class="panel-header"><h3>Buscar producto</h3><span>Escáner / clic</span></div>
            <div class="barcode-row">
              <input id="barcodeInput" type="text" class="form-control" placeholder="Código o nombre del producto">
              <button id="addSaleProduct" class="btn btn-kaja">Agregar</button>
            </div>
            <div id="productPicker" class="sale-product-list">
              ${productos.slice(0, 24).map((producto) => `
                <div class="sale-product-item" data-product-id="${producto.id}">
                  <div>
                    <strong>${escapeHtml(producto.nombre)}</strong>
                    <small>${escapeHtml(producto.codigo || 'Sin código')} · Stock ${Number(producto.stock || 0)}</small>
                  </div>
                  <span>${formatMoney(producto.precio || 0)}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="sale-panel panel-box pos-caja-panel">
            <div class="panel-header"><h3>Caja</h3><span>Venta en curso</span></div>
            <div class="pos-unified-box" aria-live="polite">
              <div class="pos-display-label">TOTAL A PAGAR</div>
              <div class="pos-display-total" id="posDisplayTotal">$0</div>
              <div class="pos-display-meta">
                <span id="posDisplayItems">0 artículos</span>
                <span>Subtotal <strong id="posDisplaySubtotal">$0</strong></span>
                <span>IVA <strong id="posDisplayIva">$0</strong></span>
              </div>
              <div class="pos-pay-grid pos-pay-grid-unified">
                <div>
                  <label class="form-label" for="saleMetodo">Medio de pago</label>
                  <select id="saleMetodo" class="form-control"><option value="EFECTIVO">EFECTIVO</option><option value="NEQUI">NEQUI</option><option value="DAVIPLATA">DAVIPLATA</option><option value="TRANSFERENCIA">TRANSFERENCIA</option><option value="TARJETA">TARJETA</option></select>
                </div>
                <div class="pos-received-wrap">
                  <label class="form-label" for="saleRecibido">Valor recibido</label>
                  <input id="saleRecibido" type="number" class="form-control pos-received-input" min="0" step="100" inputmode="numeric" placeholder="$0" />
                  <small id="saleCambio" class="pos-cambio">Cambio: $0</small>
                </div>
              </div>
            </div>
            <div id="saleCart" class="sale-cart"></div>
            <div class="sale-actions-row">
              <button id="generateInvoiceBtn" class="btn btn-kaja btn-block">Generar factura</button>
              <button id="clearSaleBtn" class="btn btn-outline-light btn-block">Vaciar caja</button>
            </div>
          </div>
        </div>

        <div class="analytics-grid pos-bottom-section">
          <div class="panel-box ticket-panel">
            <div class="panel-header"><h3>Factura en pantalla</h3><span>Corriente</span></div>
            <div id="invoicePreview" class="ticket-preview"></div>
          </div>
          <div class="panel-box report-panel">
            <div class="panel-header"><h3>Reporte diario</h3><span>Hoy</span></div>
            <div id="dailyReport" class="report-list"></div>
          </div>
        </div>
        <div class="panel-box pos-bottom-section" style="margin-top:12px;">
          <div class="panel-header"><h3>Reporte de facturas</h3><span>Guardadas en servidor</span></div>
          <div class="d-flex gap-2 flex-wrap align-items-center" style="margin-bottom:10px;">
            <input id="facDesde" type="date" class="form-control form-control-sm" style="width:auto;" />
            <input id="facHasta" type="date" class="form-control form-control-sm" style="width:auto;" />
            <input id="facBuscar" type="text" class="form-control form-control-sm" placeholder="Buscar N° factura" style="width:200px;" />
            <button id="facFiltrar" class="btn btn-kaja btn-sm" type="button"><i class="fa-solid fa-magnifying-glass"></i> Buscar</button>
            <button id="facExportarExcel" class="btn btn-outline-success btn-sm ms-auto" type="button"><i class="fa-solid fa-file-excel"></i> Exportar reporte a Excel</button>
          </div>
          <div class="table-responsive">
            <table class="table table-dark table-striped table-hover table-bordered table-sm align-middle">
              <thead><tr><th>N°</th><th>Fecha</th><th>Caja</th><th>Pago</th><th>Estado</th><th>Total</th><th>Acciones</th></tr></thead>
              <tbody id="facturasBody"><tr><td colspan="7" class="text-center text-muted">Cargando facturas…</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('newSaleBtn')?.addEventListener('click', () => {
      sessionStorage.removeItem(cartKey);
      saveLastInvoice(null);
      renderSalesCart();
      const recibido = document.getElementById('saleRecibido');
      if (recibido) recibido.value = '';
      document.getElementById('barcodeInput')?.focus();
    });

    const triggerSalesExport = () => {
      const desde = (document.getElementById('facDesde') && document.getElementById('facDesde').value) || '';
      const hasta = (document.getElementById('facHasta') && document.getElementById('facHasta').value) || '';
      const params = {};
      if (desde) params.desde = desde;
      if (hasta) params.hasta = hasta;
      exportarVentasExcel(params);
    };

    document.getElementById('saleRecibido')?.addEventListener('input', () => renderSalesCart());
    document.getElementById('saleMetodo')?.addEventListener('change', () => renderSalesCart());

    /* Pantalla completa para vender: expande el area de ventas */
    const posWrap = document.getElementById('posVentasWrap');
    const posFsBtn = document.getElementById('posFullscreenBtn');
    const syncPosFullscreen = () => {
      const activo = document.fullscreenElement === posWrap;
      if (posFsBtn) posFsBtn.innerHTML = activo
        ? '<i class="fa-solid fa-compress"></i> Salir pantalla completa'
        : '<i class="fa-solid fa-expand"></i> Pantalla completa';
    };
    posFsBtn?.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement === posWrap) await document.exitFullscreen();
        else if (posWrap?.requestFullscreen) await posWrap.requestFullscreen();
        else toastKaja('Pantalla completa no disponible en este navegador', 'warn');
      } catch { toastKaja('No se pudo activar pantalla completa', 'err'); }
      syncPosFullscreen();
    });
    document.addEventListener('fullscreenchange', syncPosFullscreen);

    document.getElementById('exportSalesBtn')?.addEventListener('click', triggerSalesExport);
    document.getElementById('facExportarExcel')?.addEventListener('click', triggerSalesExport);

    /* PDF / IMPRESION: TOMA LA FACTURA QUE SE VE EN PANTALLA Y LA MANDA A IMPRIMIR O GUARDAR COMO PDF. */
    const obtenerFacturaActual = () => {
      const preview = document.getElementById('invoicePreview');
      if (!preview) return null;
      const html = (preview.innerHTML || '').trim();
      if (!html || html.includes('aparecerá aquí')) return null;
      return html;
    };

    document.getElementById('exportInvoicePdfBtn')?.addEventListener('click', () => {
      const ultima = getLastInvoice();
      if (ultima) {
        imprimirFacturaHtml(generarFacturaHtml(ultima, 'impresion'), ultima.numero_factura || ultima.numero);
        return;
      }
      const actual = obtenerFacturaActual();
      if (!actual) {
        toastKaja('Primero selecciona o genera una factura para imprimir/exportar en PDF', 'warn');
        return;
      }
      imprimirFacturaHtml(actual);
    });

    document.getElementById('addSaleProduct')?.addEventListener('click', async () => {
      const input = document.getElementById('barcodeInput');
      const search = (input.value || '').trim().toLowerCase();
      if (!search) { toastKaja('Escribe un código o nombre para buscar', 'warn'); return; }
      let found = productos.find((producto) => (producto.codigo || '').toLowerCase() === search || (producto.nombre || '').toLowerCase().includes(search));
      if (!found) {
        /* SI LA LISTA LOCAL ESTA DESACTUALIZADA, INTENTA UNA SINCRONIZACION RAPIDA ANTES DE RENDIRSE. */
        await refrescarProductosVentas();
        found = productos.find((producto) => (producto.codigo || '').toLowerCase() === search || (producto.nombre || '').toLowerCase().includes(search));
      }
      if (!found) {
        toastKaja('Producto no encontrado: ' + (input.value || '').trim(), 'err');
        return;
      }
      addProductToCart(found);
      input.value = '';
    });

    document.getElementById('productPicker')?.addEventListener('click', (event) => {
      const item = event.target.closest('[data-product-id]');
      if (!item) return;
      const productId = Number(item.dataset.productId || 0);
      const producto = productos.find((entry) => Number(entry.id) === productId);
      if (!producto) { toastKaja('Ese producto ya no está en el inventario actual', 'warn'); return; }
      addProductToCart(producto);
    });

    document.getElementById('clearSaleBtn')?.addEventListener('click', () => {
      sessionStorage.removeItem(cartKey);
      renderSalesCart();
    });

    document.getElementById('saleCart')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      handleCartChange(button.dataset.id, button.dataset.action);
    });

    /* UN SOLO FLUJO DE ANULACION (2.10): lo usan el reporte diario y la
       tabla de facturas. Confirma, anula en el servidor y repinta ambas vistas. */
    const anularFactura = async (invoiceId) => {
      if (!confirmKaja('¿Anular esta factura? Quedará registrada como ANULADA y el stock vuelve al inventario.')) return false;
      try {
        await KajaApi.anularVenta(invoiceId);
        renderReports();
        renderFacturasTabla();
        toastKaja('Factura anulada y stock devuelto', 'ok');
        return true;
      } catch (error) {
        toastKaja(error.message || 'No se pudo anular la factura', 'err');
        return false;
      }
    };

    document.getElementById('dailyReport')?.addEventListener('click', async (event) => {
      const actionButton = event.target.closest('[data-action]');
      if (!actionButton) return;
      const invoiceId = actionButton.dataset.invoiceId;
      try {
        if (actionButton.dataset.action === 'select-invoice') {
          const factura = await KajaApi.obtenerVenta(invoiceId);
          mostrarVentaEnPantalla(factura);
          return;
        }
        if (actionButton.dataset.action === 'annul-invoice') {
          await anularFactura(invoiceId);
          return;
        }
        if (actionButton.dataset.action === 'delete-invoice') {
          if (!confirmKaja('¿ELIMINAR DEFINITIVAMENTE ESTA FACTURA?\n\nSe borrará del sistema y no se podrá recuperar. El stock volverá al inventario.')) return;
          const r = await KajaApi.eliminarVenta(invoiceId);
          renderReports();
          renderFacturasTabla();
          toastKaja(r.mensaje || 'Factura eliminada', 'ok');
        }
      } catch (error) { toastKaja(error.message || 'No se pudo cargar el reporte diario', 'err'); }
    });

    document.getElementById('generateInvoiceBtn')?.addEventListener('click', async () => {
      const cart = JSON.parse(sessionStorage.getItem(cartKey) || '[]');
      if (!cart.length) { toastKaja('PRIMERO AGREGA PRODUCTOS A LA CAJA', 'warn'); return; }
      const metodo = document.getElementById('saleMetodo')?.value || 'EFECTIVO';
      try {
        const response = await KajaApi.crearVenta({
          caja: 'Caja principal',
          metodo_pago: metodo,
          items: cart.map((item) => ({ producto_id: item.id, cantidad: item.cantidad }))
        });
        const factura = response.data;
        sessionStorage.removeItem(cartKey);
        renderSalesCart();
        renderReports();
        renderFacturasTabla();
        mostrarVentaEnPantalla(factura);
        toastKaja('VENTA ' + factura.numero_factura + ' REGISTRADA CON ÉXITO', 'ok');
        /* EL INVENTARIO SE RECARGA APARTE: SI FALLA, LA VENTA YA QUEDO GUARDADA Y NO SE AVISA UN ERROR FALSO. */
        try {
          const frescos = await fetchProductosApi();
          if (Array.isArray(frescos) && frescos.length) localStorage.setItem('kajaProductos', JSON.stringify(frescos));
        } catch (errorSync) {
          console.warn('La venta se guardó, pero no se pudo refrescar el inventario local:', errorSync);
        }
      } catch (error) { toastKaja(error.message || 'NO SE PUDO REGISTRAR LA VENTA', 'err'); }
    });

    function renderFacturasTabla() {
      const body = document.getElementById('facturasBody');
      if (!body) return;
      const hoy = new Date().toISOString().slice(0, 10);
      const desde = (document.getElementById('facDesde') && document.getElementById('facDesde').value) || hoy;
      const hasta = (document.getElementById('facHasta') && document.getElementById('facHasta').value) || hoy;
      const buscar = ((document.getElementById('facBuscar') && document.getElementById('facBuscar').value) || '').trim().toLowerCase();
      body.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Cargando facturas…</td></tr>';
      KajaApi.ventas({ desde, hasta, page: 1, pageSize: 100 }).then((resp) => {
        let rows = (resp && resp.data) || [];
        if (buscar) rows = rows.filter((f) => String(f.numero_factura || '').toLowerCase().includes(buscar));
        if (!rows.length) { body.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Sin facturas guardadas en ese rango.</td></tr>'; return; }
        body.innerHTML = rows.map((f) => '<tr><td>' + escapeHtml(f.numero_factura) + '</td><td>' + new Date(f.fecha_creacion).toLocaleString('es-CO') + '</td><td>' + escapeHtml(f.caja || 'Caja principal') + '</td><td>' + escapeHtml(f.metodo_pago || 'EFECTIVO') + '</td><td><span class="admin-badge ' + (f.estado === 'EMITIDA' ? 'active' : 'inactive') + '">' + escapeHtml(f.estado) + '</span></td><td>' + formatMoney(f.total) + '</td><td><div class="admin-actions"><button class="btn-link" data-fac-ver="' + f.id + '">Ver</button>' + (f.estado === 'EMITIDA' ? '<button class="btn-link danger" data-fac-anular="' + f.id + '">Anular</button>' : '') + '<button class="btn-link danger" data-fac-eliminar="' + f.id + '" title="Eliminar definitivamente la factura">Eliminar</button></div></td></tr>').join('');
      }).catch((e) => { body.innerHTML = '<tr><td colspan="7" class="text-center text-danger">' + escapeHtml(e.message || 'No se pudo cargar') + '</td></tr>'; });
    }
    if (document.getElementById('facDesde')) document.getElementById('facDesde').value = new Date().toISOString().slice(0, 10);
    if (document.getElementById('facHasta')) document.getElementById('facHasta').value = new Date().toISOString().slice(0, 10);
    document.getElementById('facFiltrar')?.addEventListener('click', renderFacturasTabla);
    document.getElementById('facturasBody')?.addEventListener('click', (ev) => {
      const ver = ev.target.closest('[data-fac-ver]');
      const anular = ev.target.closest('[data-fac-anular]');
      const eliminar = ev.target.closest('[data-fac-eliminar]');
      if (ver) {
        KajaApi.obtenerVenta(ver.dataset.facVer)
          .then((fac) => mostrarVentaEnPantalla(fac))
          .catch((e) => toastKaja('No se pudo cargar la venta: ' + e.message, 'err'));
      }
      if (anular) {
        anularFactura(anular.dataset.facAnular);
      }
      if (eliminar) {
        if (!confirmKaja('¿ELIMINAR DEFINITIVAMENTE ESTA FACTURA?\n\nSe borrará del sistema y no se podrá recuperar. El stock volverá al inventario.')) return;
        KajaApi.eliminarVenta(eliminar.dataset.facEliminar)
          .then((r) => { renderFacturasTabla(); renderReports(); toastKaja(r.mensaje || 'Factura eliminada', 'ok'); })
          .catch((e) => toastKaja('No se pudo eliminar: ' + e.message, 'err'));
      }
    });
    renderSalesCart();
    renderReports();
    renderFacturasTabla();
    return;
  }

  if (section === 'inventario') {
    const categorias = getCategoriasDisponibles();
    content.innerHTML = `
      <div class="subheader subheader-unified">
        <div>
          <div class="subheader-eyebrow">${escapeHtml(state.role || 'USUARIO')} · ${escapeHtml(getActiveUserLabel())}</div>
          <h1>Inventario</h1>
          <p>Productos registrados en la empresa</p>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <span id="sessionBadge" class="session-badge" title="Sesión activa"></span>
          <button id="manageCategoriesBtn" class="btn btn-outline-light btn-sm">Categorías</button>
          <button id="templateInventoryBtn" class="btn btn-outline-light btn-sm">Plantilla</button>
          <button id="importInventoryBtn" class="btn btn-outline-light btn-sm"><i class="fa-solid fa-file-arrow-up"></i> Importar Excel</button>
          <button id="exportInventoryBtn" class="btn btn-outline-light btn-sm"><i class="fa-solid fa-file-arrow-down"></i> Exportar</button>
          <button id="addProductBtn" class="btn btn-kaja btn-sm">Agregar producto</button>
        </div>
      </div>
      <input type="file" id="importInventoryFile" accept=".xlsx,.xls" hidden />
      <div class="inventory-panel-box inventory-panel-box-large">
        <div class="toolbar-row">
          <div class="category-filter-bar">
            <button class="category-filter active" type="button" data-category="Todos">Todos</button>
            ${categorias.map((categoria) => `<button class="category-filter" type="button" data-category="${escapeHtml(categoria)}">${escapeHtml(categoria)}</button>`).join('')}
            <button class="category-filter" type="button" data-category="Bajo stock">Bajo stock</button>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2 flex-1">
            <div class="input-group input-group-sm w-100">
              <input type="text" id="inventorySearchInput" class="form-control form-control-sm" placeholder="Buscar producto..." />
            </div>
            <div class="d-flex align-items-center gap-2">
              <span id="inventoryTotalBadge" class="badge text-bg-secondary">0 productos</span>
              <span id="inventoryFilteredBadge" class="badge text-bg-primary">0 productos</span>
              <span id="inventoryPageInfo" class="badge text-bg-secondary">Página 1 de 1</span>
            </div>
            <div class="d-flex align-items-center gap-2">
              <button id="inventorySortProduct" class="btn btn-outline-light btn-sm">Producto</button>
              <button id="inventorySortCode" class="btn btn-outline-light btn-sm">Código</button>
              <button id="inventorySortStock" class="btn btn-outline-light btn-sm">Stock</button>
              <button id="inventorySortPrice" class="btn btn-outline-light btn-sm">Precio</button>
            </div>
          </div>
        </div>
        <!-- LEIDOR DE CÓDIGO DE BARRAS -->
        <div class="d-flex flex-wrap align-items-center gap-3 mt-3 p-3 border rounded bg-dark border-secondary">
          <div class="d-flex align-items-center gap-2">
            <i class="fa-solid fa-barcode text-warning"></i>
            <span class="fw-bold text-light">Lector de Código de Barras:</span>
          </div>
          <div class="input-group input-group-sm flex-fill">
            <span class="input-group-text bg-dark text-white border-secondary">SCAN</span>
            <input type="text" id="barcodeInput" class="form-control form-control-sm bg-dark text-light border-secondary" 
                   placeholder="Escanear código de barras..." autocomplete="off" spellcheck="false" />
          </div>
          <button id="barcodeBtn" class="btn btn-kaja btn-sm">Leer</button>
          <span id="barcodeStatus" class="badge text-bg-success">Listo</span>
        </div>
        <div class="table-responsive">
          <table class="table table-dark table-striped table-hover table-bordered table-sm align-middle kaja-table" style="border:1px solid rgba(250,204,21,.35);">
            <thead class="table-warning">
              <tr>
                <th style="border:1px solid rgba(250,204,21,.4);">ID</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Código</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Producto</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Categoría</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Stock</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Precio</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Estado</th>
                <th style="border:1px solid rgba(250,204,21,.4);">Acciones</th>
              </tr>
              <tr class="inventory-filter-row">
                <td></td>
                <td><input type="text" class="inventory-filter-input" data-col="codigo" placeholder="filtrar código..." /></td>
                <td><input type="text" class="inventory-filter-input" data-col="nombre" placeholder="filtrar producto..." /></td>
                <td><input type="text" class="inventory-filter-input" data-col="categoria" placeholder="filtrar categoría..." /></td>
                <td><input type="text" class="inventory-filter-input" data-col="stock" placeholder="filtrar stock..." /></td>
                <td><input type="text" class="inventory-filter-input" data-col="precio" placeholder="filtrar precio..." /></td>
                <td><select class="inventory-filter-select" data-col="estado"><option value="">Estado</option><option value="Activo">Activo</option><option value="Inactivo">Inactivo</option></select></td>
                <td></td>
              </tr>
            </thead>
            <tbody id="inventoryDynamicBody">
              <tr><td colspan="8" class="text-center text-muted">Cargando inventario...</td></tr>
            </tbody>
          </table>
        </div>
        <div class="d-flex justify-content-end gap-2 mt-3">
          <button id="inventoryPrevPage" type="button" class="btn btn-outline-light btn-sm">Anterior</button>
          <button id="inventoryNextPage" type="button" class="btn btn-outline-light btn-sm">Siguiente</button>
        </div>
      </div>
    `;

    /* --- Paginacion del inventario (cliente) ---
       Los listeners se adjuntan DE INMEDIATO (no dependen del fetch): si la API
       falla o tarda, los botones Anterior/Siguiente siguen vivos. */
    const pageSize = 20;
    let currentPage = 1;
    let pageCount = 1;
    let activeCategoryFilter = 'Todos';
    let productos = [];
let searchQuery = "";
let sortCampo = "id";
let sortDireccion = "asc";
const filtrosColumna = {};
const aplicarOrden = () => {
  localStorage.setItem("kajaInventarioOrden", `${sortCampo}|${sortDireccion}`);
};
const ordenarProductos = (lista, campo, direccion) => {
  const copia = [...lista];
  copia.sort((a, b) => {
    const va = a[campo] ?? a.codigo ?? a.nombre ?? a.categoria ?? "";
    const vb = b[campo] ?? b.codigo ?? b.nombre ?? b.categoria ?? "";
    const numA = Number(va);
    const numB = Number(vb);
    const esNumero = !isNaN(numA) && !isNaN(numB);
    const comparacion = esNumero
      ? direccion === "asc" ? numA - numB : numB - numA
      : direccion === "asc" ? String(va).localeCompare(String(vb), "es") : String(vb).localeCompare(String(va), "es");
    return comparacion;
  });
  return copia;
};

    const renderPage = () => {
      let items = Array.isArray(productos) ? productos : [];
      if (activeCategoryFilter === 'Bajo stock') {
        items = items.filter((p) => Number(p.stock || 0) <= 5);
      } else if (activeCategoryFilter && activeCategoryFilter !== 'Todos') {
        items = items.filter((p) => String(p.categoria || '').trim().toLowerCase() === String(activeCategoryFilter).trim().toLowerCase());
      }
      const q = String(searchQuery || '').trim().toLowerCase();
      if (q) {
        items = items.filter((p) =>
          String(p.nombre || '').toLowerCase().includes(q) ||
          String(p.codigo || '').toLowerCase().includes(q) ||
          String(p.descripcion || '').toLowerCase().includes(q) ||
          String(p.categoria || '').toLowerCase().includes(q)
        );
      }
      /* Filtros por columna (estilo Excel) */
      Object.entries(filtrosColumna).forEach(([col, valor]) => {
        if (!valor) return;
        const v = String(valor).trim().toLowerCase();
        items = items.filter((p) => {
          if (col === 'estado') {
            const estado = Number(p.activo ?? 1) === 1 ? 'Activo' : 'Inactivo';
            return String(estado).toLowerCase().includes(v);
          }
          return String(p[col] || '').toLowerCase().includes(v);
        });
      });

      const totalProductos = productos.length;
      const totalFiltered = items.length;
      pageCount = Math.max(1, Math.ceil(totalFiltered / pageSize));
      if (currentPage > pageCount) currentPage = pageCount;

      const badgeTotal = document.getElementById('inventoryTotalBadge');
      if (badgeTotal) badgeTotal.textContent = `${totalProductos} productos`;
      const badgeFiltered = document.getElementById('inventoryFilteredBadge');
      if (badgeFiltered) badgeFiltered.textContent = `${totalFiltered} productos`;

      const start = (currentPage - 1) * pageSize;
      const slice = items.slice(start, start + pageSize);
      const rows = slice.map((producto) => `
        <tr>
          <td>${producto.id ?? '-'}</td>
          <td>${escapeHtml(producto.codigo || 'Sin codigo')}</td>
          <td>
            <div class="inventory-item-name">
              <strong>${escapeHtml(producto.nombre ?? 'Sin nombre')}</strong>
              <small>${escapeHtml(producto.descripcion || 'Sin descripcion')}</small>
            </div>
          </td>
          <td>
            <div class="d-flex align-items-center gap-2">
              <span>${renderCategoryBadge(producto.categoria_icono || inferCategoryIcon(producto.categoria), producto.categoria)}</span>
              <span>${escapeHtml(producto.categoria || 'General')}</span>
            </div>
          </td>
          <td>${producto.stock ?? 0}</td>
          <td>$${Number(producto.precio || 0).toLocaleString('es-CO')}</td>
          <td><span class="status-badge ${Number(producto.activo ?? 1) === 1 ? 'active' : 'inactive'}">${Number(producto.activo ?? 1) === 1 ? 'Activo' : 'Inactivo'}</span></td>
          <td>
            <div class="d-flex gap-2">
              <button type="button" class="btn btn-editar-producto" data-producto='${JSON.stringify(producto).replace(/&/g, '&amp;').replace(/'/g, '&#39;')}'>Editar</button>
              ${Number(producto.activo ?? 1) === 1
                ? `<button type="button" class="btn btn-eliminar-producto" data-modo="desactivar" data-id="${producto.id}" data-nombre="${encodeURIComponent(producto.nombre || '')}">Desactivar</button>`
                : `<button type="button" class="btn btn-eliminar-producto" data-modo="borrar" data-id="${producto.id}" data-nombre="${encodeURIComponent(producto.nombre || '')}">Eliminar</button>`}
            </div>
          </td>
        </tr>
      `).join('');

      const cuerpo = document.getElementById('inventoryDynamicBody');
      if (cuerpo) cuerpo.innerHTML = rows || '<tr><td colspan="8" class="text-center text-muted">No hay productos registrados en esta categoria.</td></tr>';
      const badge = document.getElementById('inventoryCountBadge');
      if (badge) badge.textContent = `${totalFiltered} de ${productos.length} productos · ${pageCount} paginas`;
      const info = document.getElementById('inventoryPageInfo');
      if (info) info.textContent = `Pagina ${currentPage} de ${pageCount}`;
      const prev = document.getElementById('inventoryPrevPage');
      const next = document.getElementById('inventoryNextPage');
      if (prev) prev.disabled = currentPage <= 1;
      if (next) next.disabled = currentPage >= pageCount;
      bindInventoryActions();
    };

    /* ==========================================================
       LEIDOR DE CÓDIGO DE BARRAS
       Los lectores USB actúan como teclados virtuales.
       Detectamos el fin del envío con un timeout.
       ========================================================== */
    let barcodeTimeout = null;
    const barcodeDelay = 400; // ms para detectar fin de envío del lector

    const processBarcode = async (codigo) => {
      if (!codigo || codigo.length < 8 || codigo.length > 13) {
        document.getElementById('barcodeStatus').textContent = 'Código inválido';
        document.getElementById('barcodeStatus').className = 'badge text-bg-warning';
        setTimeout(() => {
          document.getElementById('barcodeStatus').textContent = 'Listo';
          document.getElementById('barcodeStatus').className = 'badge text-bg-success';
        }, 2000);
        return;
      }

      document.getElementById('barcodeStatus').textContent = 'Procesando...';
      document.getElementById('barcodeStatus').className = 'badge text-bg-warning';

      try {
        const result = await KajaApi.scannerCodigo({
          empresa_id: req?.usuario?.empresa_id || null,
          codigo
        });

        if (result.exito) {
          document.getElementById('barcodeStatus').textContent = `✅ ${result.nombre}`;
          document.getElementById('barcodeStatus').className = 'badge text-bg-success';
          showToast(`Producto "${result.nombre}" actualizado desde escáner`, 'ok');
          loadSection('inventario');
        } else {
          document.getElementById('barcodeStatus').textContent = 'No encontrado';
          document.getElementById('barcodeStatus').className = 'badge text-bg-danger';
          showToast(result.mensaje || 'Código no encontrado en esta empresa', 'err');
        }
      } catch (error) {
        document.getElementById('barcodeStatus').textContent = 'Error';
        document.getElementById('barcodeStatus').className = 'badge text-bg-danger';
        showToast('Error al procesar código de barras', 'err');
        console.error(error);
      } finally {
        setTimeout(() => {
          document.getElementById('barcodeStatus').textContent = 'Listo';
          document.getElementById('barcodeStatus').className = 'badge text-bg-success';
        }, 3000);
      }
    };

    document.getElementById('barcodeInput')?.addEventListener('input', (e) => {
      const value = e.target.value.trim();
      if (value.length > 0) {
        clearTimeout(barcodeTimeout);
        barcodeTimeout = setTimeout(() => {
          processBarcode(value);
          e.target.value = '';
        }, barcodeDelay);
      }
    });

    document.getElementById('barcodeBtn')?.addEventListener('click', () => {
      const value = document.getElementById('barcodeInput').value.trim();
      if (value.length > 0) {
        clearTimeout(barcodeTimeout);
        processBarcode(value);
        document.getElementById('barcodeInput').value = '';
      }
    });

    document.querySelectorAll('.category-filter-bar .category-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.category-filter-bar .category-filter').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeCategoryFilter = btn.dataset.category || btn.textContent.trim();
        currentPage = 1;
        renderPage();
      });
    });

    /* Filtros por columna (estilo Excel): se aplican al teclear y reinician la paginación */
    document.querySelectorAll('.inventory-filter-input').forEach((input) => {
      input.addEventListener('input', () => {
        filtrosColumna[input.dataset.col] = input.value;
        currentPage = 1;
        renderPage();
      });
    });
    document.querySelectorAll('.inventory-filter-select').forEach((select) => {
      select.addEventListener('change', () => {
        filtrosColumna[select.dataset.col] = select.value;
        currentPage = 1;
        renderPage();
      });
    });

    document.getElementById('inventoryPrevPage')?.addEventListener('click', () => {
      if (currentPage > 1) { currentPage -= 1; renderPage(); }
    });
    document.getElementById('inventoryNextPage')?.addEventListener('click', () => {
      if (currentPage < pageCount) { currentPage += 1; renderPage(); }
    });

    renderPage();

    (async () => {
      try {
        productos = await fetchProductosApi();
        localStorage.setItem('kajaProductos', JSON.stringify(Array.isArray(productos) ? productos : []));
      } catch (error) {
        const cuerpo = document.getElementById('inventoryDynamicBody');
        if (cuerpo) cuerpo.innerHTML = `<tr><td colspan="8" class="text-center text-danger">${escapeHtml(error.message || 'No se pudo cargar el inventario')}</td></tr>`;
        const badgeTotal = document.getElementById('inventoryTotalBadge');
        if (badgeTotal) badgeTotal.textContent = 'Error';
        const badgeFiltered = document.getElementById('inventoryFilteredBadge');
        if (badgeFiltered) badgeFiltered.textContent = 'Error';
        const info = document.getElementById('inventoryPageInfo');
        if (info) info.textContent = 'Pagina 1 de 1';
        return;
      }
      currentPage = 1;
      renderPage();
    })();

    return;
  }

  if (section === 'developer') {
    if (!esDesarrollador()) {
      content.innerHTML = '<p>Acceso restringido a desarrolladores.</p>';
      return;
    }
    const ses = JSON.parse(localStorage.getItem('kajaSessionUser') || '{}');
    content.innerHTML = `
      <div class="subheader subheader-unified"><div><div class="subheader-eyebrow">${escapeHtml(ses.rol || state.role || 'DEV')} · ${escapeHtml(getActiveUserLabel())}</div><h1>Desarrollador web</h1><p>Acceso total: edita empresas, usuarios, roles, productos y conexión KAJA APP</p></div><span class="admin-badge active">ROL: ${escapeHtml(ses.rol || state.role || 'DEV')}</span></div>
      <div class="developer-privileged-grid">
        <section class="admin-card-panel"><div class="admin-card-head"><span>👤 Crear acceso desarrollador / editor</span></div>
          <div class="role-editor-form d-flex flex-column gap-2">
            <input id="devNombre" class="form-control" placeholder="Nombre completo" />
            <input id="devUsuario" class="form-control" placeholder="usuario.dev" />
            <input id="devPass" type="password" class="form-control" placeholder="Contraseña min 8" />
            <select id="devRol" class="form-select"><option value="DESARROLLADOR">DESARROLLADOR</option><option value="EDITOR">EDITOR</option><option value="ADMINISTRADOR">ADMINISTRADOR</option></select>
            <button id="devCrearBtn" class="btn btn-kaja btn-sm">Crear acceso total</button>
            <small style="opacity:.7">Este usuario podrá editar todo el sistema.</small>
          </div>
        </section>
        <section class="admin-card-panel"><div class="admin-card-head"><span>🔗 Conexión KAJA APP</span><span id="appStatusBadge" class="admin-badge active">Verificando…</span></div>
          <div class="developer-config-grid">
            <div class="form-group"><label>URL puente</label><input id="appBridgeUrl" class="form-control" value="${getApiBase()}/app/status" readonly /></div>
            <div class="form-group"><label>Estado</label><input id="appBridgeState" class="form-control" value="PROXIMAMENTE" readonly /></div>
            <div class="form-group full-width"><button id="appTestBtn" class="btn btn-kaja btn-sm">Probar conexión</button></div>
          </div>
        </section>
        <section class="admin-card-panel"><div class="admin-card-head"><span>💎 Plan de la empresa</span><span id="planActualBadge" class="admin-badge ${esPlanPro() ? 'active' : ''}">${getPlanEmpresa()}</span></div>
          <div class="developer-config-grid">
            <div class="form-group"><label>Plan</label>
              <select id="planSelect" class="form-select">
                <option value="FREE"${getPlanEmpresa() === 'FREE' ? ' selected' : ''}>FREE</option>
                <option value="PRO"${getPlanEmpresa() === 'PRO' ? ' selected' : ''}>PRO</option>
              </select>
            </div>
            <div class="form-group"><label>Vence (opcional)</label><input type="date" id="planVence" class="form-control" /></div>
            <div class="form-group"><label>Límite de usuarios</label><input type="number" id="planLimite" min="1" max="999" class="form-control" value="${getLimiteUsuariosEmpresa()}" /></div>
            <div class="form-group full-width"><button id="planGuardarBtn" class="btn btn-kaja btn-sm">Guardar plan</button></div>
          </div>
          <small style="opacity:.7">Solo el desarrollador puede cambiar el plan. En FREE el límite real es el del entorno (3 por defecto).</small>
        </section>
      </div>
      <div class="developer-privileged-grid" style="margin-top:16px;">
        <section class="admin-card-panel"><div class="admin-card-head"><span>⚙ Accesos rápidos de edición total</span></div>
          <div class="developer-actions-list">
            <button class="btn btn-outline-light btn-sm btn-block" data-goto="empresas">Editar empresas</button>
            <button class="btn btn-outline-light btn-sm btn-block" data-goto="usuarios">Editar usuarios</button>
            <button class="btn btn-outline-light btn-sm btn-block" data-goto="roles">Editar roles</button>
            <button class="btn btn-outline-light btn-sm btn-block" data-goto="inventario">Editar inventario</button>
          </div>
        </section>
      </div>
    `;
    document.getElementById('devCrearBtn')?.addEventListener('click', async () => {
      const nombre = document.getElementById('devNombre').value.trim();
      const usuario = document.getElementById('devUsuario').value.trim();
      const password = document.getElementById('devPass').value;
      const rol = document.getElementById('devRol').value;
      if (!nombre || !usuario || !password) { toastKaja('Completa todos los campos', 'warn'); return; }
      try { await KajaApi.crearUsuario({ nombre, usuario, password, rol }); toastKaja('ACCESO CREADO: ' + usuario + ' (' + rol + ')', 'ok'); }
      catch (e) { toastKaja(e.message || 'No se pudo crear el acceso', 'err'); }
    });

    /* GUARDAR PLAN (fase 3). El backend solo acepta el cambio si el rol es
       DESARROLLADOR: si no, devuelve 403 y se muestra el motivo. */
    document.getElementById('planGuardarBtn')?.addEventListener('click', async () => {
      const plan = document.getElementById('planSelect')?.value === 'PRO' ? 'PRO' : 'FREE';
      const planVence = document.getElementById('planVence')?.value || '';
      const limite = Math.max(1, Number(document.getElementById('planLimite')?.value || 3));
      const ses = JSON.parse(localStorage.getItem('empresaSession') || '{}');
      const idEmpresa = ses.id || getMiEmpresaId();

      if (!idEmpresa || !ses.nombre || !ses.nit) {
        toastKaja('No se identificó la empresa en sesión', 'err');
        return;
      }

      try {
        await KajaApi.actualizarEmpresa(idEmpresa, {
          nombre: ses.nombre,
          nit: ses.nit,
          plan,
          plan_vence: planVence,
          limite_usuarios: limite
        });

        /* Se refresca la sesión local y el badge del menú sin recargar todo. */
        localStorage.setItem('empresaSession', JSON.stringify({ ...ses, plan, plan_vence: planVence || null, limite_usuarios: limite }));

        const badgePlan = document.getElementById('planActualBadge');
        if (badgePlan) {
          badgePlan.textContent = plan;
          badgePlan.classList.toggle('active', plan === 'PRO');
        }

        const itemTurnos = document.querySelector('.menu-item[data-section="turnos"]');
        const badgeMenu = itemTurnos?.querySelector('.menu-pro-badge');
        if (plan === 'PRO') {
          badgeMenu?.remove();
        } else if (itemTurnos && !badgeMenu) {
          itemTurnos.insertAdjacentHTML('beforeend', '<span class="menu-pro-badge" title="Disponible en el plan PRO">PRO</span>');
        }

        toastKaja(`Plan de la empresa actualizado a ${plan}`, 'ok');
      } catch (error) {
        toastKaja(error.message || 'No se pudo guardar el plan', 'err');
      }
    });
    content.querySelectorAll('[data-goto]')?.forEach((b) => b.addEventListener('click', () => loadSection(b.dataset.goto)));
    fetch(getApiBase() + '/app/status', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } }).then((r) => r.json()).then((j) => {
      const b = document.getElementById('appStatusBadge'); if (b) { b.textContent = (j.estado || 'LISTO').toUpperCase(); }
      const s = document.getElementById('appBridgeState'); if (s) s.value = JSON.stringify(j);
    }).catch(() => { const b = document.getElementById('appStatusBadge'); if (b) b.textContent = 'SIN CONEXION'; });
    document.getElementById('appTestBtn')?.addEventListener('click', async () => {
      try {
        /* El puente exige token desde la fase 1: sin Authorization devolvia 401. */
        const r = await fetch(getApiBase() + '/app/status', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
        const j = await r.json().catch(() => ({}));
        toastKaja('KAJA APP PUENTE: ' + (j.estado || j.mensaje || (r.ok ? 'OK' : 'ERROR')), r.ok ? 'ok' : 'err');
      } catch (e) { toastKaja('No se pudo conectar al puente', 'err'); }
    });
    return;
  }
}

/* INPUT DE CONTRASEÑA CON BOTON "OJITO" PARA MOSTRAR/OCULTAR */
function passwordInput(id, placeholder, autocomplete = 'current-password') {
  return `
    <div class="password-wrap">
      <input id="${id}" class="form-control bg-dark text-light border-secondary" type="password" placeholder="${escapeHtml(placeholder)}" autocomplete="${autocomplete}" />
      <button type="button" class="password-toggle" data-for="${id}" aria-label="Mostrar contrasena" title="Mostrar contrasena"><i class="fa-solid fa-eye"></i></button>
    </div>
  `;
}

function renderLogin() {
  const isSelectMode = state.loginMode === 'select';
  const isCompanyMode = state.loginMode === 'company';
  const isStaffMode = state.loginMode === 'staff';
  const isGuestMode = state.loginMode === 'guest';

  app.innerHTML = `
    <div class="login-screen bg-dark">
      <div class="login-shell container">
        <div class="login-brand-bar">
          <div class="brand-mark">
            <img src="../landing/assets/logo-kaja.png" alt="Logo KAJA" class="kaja-logo-mini" />
            <div class="brand-mark-text">
              <strong>KAJA</strong>
              <small>Sistema de gestión empresarial</small>
            </div>
          </div>
          <span class="brand-badge"><i class="fa-solid fa-shield-halved"></i> Acceso seguro</span>
        </div>

        <div class="login-header text-center text-light mb-4">
          <span class="eyebrow text-uppercase text-info fw-semibold">Acceso</span>
          <h1>${isSelectMode ? 'Elige cómo entrar' : isCompanyMode ? 'Valida tu empresa' : isGuestMode ? 'Modo invitado' : 'Acceso al sistema'}</h1>
          <p class="login-subtitle">${
            isSelectMode ? 'Selecciona la forma de acceso que necesitas para usar el sistema.'
            : isCompanyMode ? 'Confirma el NIT y la clave de la empresa para continuar.'
            : isGuestMode ? 'Consulta información en modo lectura, sin escribir datos.'
            : 'Escribe tus credenciales para continuar.'
          }</p>
          <button type="button" class="btn btn-login-back btn-outline-light btn-sm mt-2" id="goToMainPageBtn">
            <i class="fa-solid fa-arrow-left"></i> Volver a la página principal
          </button>
        </div>

        ${isSelectMode ? `
          <div class="login-grid split-login row g-3">
            <div class="login-card company-card selection-card card h-100 bg-secondary bg-opacity-10 border border-secondary border-opacity-25" data-login-type="company">
              <div class="login-card-identity company-identity">
                <div class="card-mark company-mark"><i class="fa-solid fa-building"></i></div>
                <div>
                  <span>Paso 1 de 2</span>
                  <strong>Validar empresa</strong>
                </div>
              </div>
              <h2 class="h5 mt-3">Ingresa con tu NIT</h2>
              <p class="helper-text text-secondary">Valida el NIT de la empresa registrada por el desarrollador.</p>
              <button type="button" class="btn btn-kaja w-100 fw-semibold">Continuar</button>
            </div>

            <div class="login-card admin-card selection-card card h-100 bg-secondary bg-opacity-10 border border-secondary border-opacity-25" data-login-type="staff">
              <div class="login-card-identity admin-identity d-flex align-items-center gap-2">
                <div class="card-mark admin-mark"><i class="fa-solid fa-user-gear"></i></div>
                <div>
                  <span>Directo</span>
                  <strong>Usuario y rol</strong>
                </div>
              </div>
              <h2 class="h5 mt-3">Entrar al sistema</h2>
              <p class="helper-text text-secondary">Si ya conoces tu usuario y contraseña, entra directo.</p>
              <button type="button" class="btn btn-kaja w-100 fw-semibold">Continuar</button>
            </div>

            <div class="login-card guest-card selection-card card h-100 bg-secondary bg-opacity-10 border border-secondary border-opacity-25" data-login-type="guest">
              <div class="login-card-identity admin-identity">
                <div class="card-mark guest-mark"><i class="fa-solid fa-eye"></i></div>
                <div>
                  <span>Vista rapida</span>
                  <strong>Sin credenciales</strong>
                </div>
              </div>
              <h2 class="h5 mt-3">Entrar como invitado</h2>
              <p class="helper-text text-secondary">Consulta el inventario y los reportes en modo lectura.</p>
              <button type="button" class="btn btn-kaja w-100 fw-semibold">Continuar</button>
            </div>
          </div>
          <p class="login-note text-center text-secondary mt-3">
            <i class="fa-solid fa-circle-info"></i>
            Las empresas las crea el desarrollador del sistema. Si no tienes cuenta, solicítala al administrador.
          </p>
        ` : ''}

        ${isCompanyMode ? `
          <div class="login-panel company-panel kaja-step d-flex justify-content-center">
            <div class="login-card company-card active-card card bg-dark text-light border border-secondary border-opacity-25 shadow-lg" data-login-type="company">
              <div class="login-card-identity company-identity d-flex align-items-center gap-2">
                <div class="card-mark company-mark"><i class="fa-solid fa-building"></i></div>
                <div>
                  <span>Paso 1 de 2</span>
                  <strong>Valida la empresa</strong>
                </div>
              </div>
              <h2> Datos de la empresa</h2>
              <p class="helper-text">Usa el NIT y la contrasena que te dio el desarrollador.</p>
              <form id="companyForm" class="login-form" novalidate>
                <div class="mb-3">
                  <label class="form-label" for="companyNit">NIT de la empresa</label>
                  <input id="companyNit" class="form-control bg-dark text-light border-secondary" type="text" placeholder="900123456-7" autocomplete="username" />
                </div>
                <div class="mb-3">
                  <label class="form-label" for="companyPassword">Contrasena de la empresa</label>
                  ${passwordInput('companyPassword', 'Contrasena', 'current-password')}
                </div>
                <button type="submit" class="btn btn-kaja w-100 fw-semibold">Validar empresa</button>
              </form>
              <p id="companyMessage" class="login-message" aria-live="polite"></p>
              <button type="button" class="btn btn-secondary w-100 mt-2" id="backToLoginSelect">Volver</button>
            </div>
          </div>
        ` : ''}

        ${isStaffMode ? `
          <div class="login-panel staff-panel kaja-step d-flex justify-content-center">
            <div class="login-card admin-card active-card kaja-card-wide card bg-dark text-light border border-secondary border-opacity-25 shadow-lg" data-login-type="staff">
              <div class="login-card-identity admin-identity d-flex align-items-center gap-2">
                <div class="card-mark admin-mark"><i class="fa-solid fa-user-gear"></i></div>
                <div>
                  <span>${state.companyValidated ? 'Paso 2 de 2' : 'Acceso directo'}</span>
                  <strong>${state.companyValidated ? 'Elige tu usuario' : 'Usuario y rol'}</strong>
                </div>
              </div>

              ${state.companyValidated ? `
                <div class="kaja-company-ok">
                  <i class="fa-solid fa-building"></i>
                  <span>${escapeHtml(getActiveCompanyLabel())}</span>
                  <small>NIT ${escapeHtml((JSON.parse(localStorage.getItem('empresaSession') || '{}').nit) || '')}</small>
                </div>
              ` : ''}

              ${(state.usuariosEmpresa || []).length ? `
                <p class="kaja-picker-label">Usuarios de la empresa</p>
                <div class="kaja-user-picker">
                  ${state.usuariosEmpresa.map((usuario) => `
                    <button type="button" class="kaja-user-chip" data-user="${escapeHtml(usuario.usuario)}" data-rol="${escapeHtml(usuario.rol)}">
                      <span class="kaja-user-avatar">${String(usuario.nombre || usuario.usuario).trim().charAt(0).toUpperCase()}</span>
                      <span class="kaja-user-data">
                        <strong>${escapeHtml(usuario.nombre || usuario.usuario)}</strong>
                        <small>${escapeHtml(usuario.usuario)} &middot; ${escapeHtml(usuario.rol)}</small>
                      </span>
                      <i class="fa-solid fa-chevron-right"></i>
                    </button>
                  `).join('')}
                </div>
              ` : ''}

              <h2>${(state.usuariosEmpresa || []).length ? 'Confirma tu acceso' : 'Login del sistema'}</h2>
              <form id="staffForm" class="login-form" novalidate>
                <div class="mb-3">
                  <label class="form-label" for="staffUser">Usuario</label>
                  <input id="staffUser" class="form-control bg-dark text-light border-secondary" type="text" placeholder="Usuario" autocomplete="username" list="kajaUsuariosList" />
                  <datalist id="kajaUsuariosList">
                    ${(state.usuariosEmpresa || []).map((u) => `<option value="${escapeHtml(u.usuario)}">${escapeHtml(u.rol)}</option>`).join('')}
                  </datalist>
                </div>
                <div class="mb-3">
                  <label class="form-label" for="staffRole">Rol</label>
                  <select id="staffRole" class="role-select form-select bg-dark text-light border-secondary">
                    <option value="ADMINISTRADOR">Administrador</option>
                    <option value="CAJERO">Cajero</option>
                    <option value="INVENTARIO">Inventario</option>
                    <option value="EDITOR">Editor (edita todo)</option>
                    <option value="DESARROLLADOR" selected>Desarrollador (acceso total)</option>
                  </select>
                </div>
                <div class="mb-3">
                  <label class="form-label" for="staffPassword">Contrasena</label>
                  ${passwordInput('staffPassword', 'Contrasena', 'current-password')}
                </div>
                <button type="submit" class="btn btn-kaja w-100 fw-semibold">Entrar al sistema</button>
              </form>
              <p id="staffMessage" class="login-message" aria-live="polite"></p>
              <button type="button" class="btn btn-secondary w-100 mt-2" id="backToLoginSelect">Volver</button>
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const companyForm = document.getElementById('companyForm');
  if (companyForm) {
    const companyNit = document.getElementById('companyNit');
    const companyPassword = document.getElementById('companyPassword');
    const companyMessage = document.getElementById('companyMessage');

    companyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const nit = companyNit.value.trim();
      const password = companyPassword.value.trim();
      try {
        const response = await KajaApi.companyLogin(nit, password);
        state.companyValidated = true;
        state.loginMode = 'staff';
        /* Guardamos la lista de usuarios de la empresa para el paso 2 */
        state.usuariosEmpresa = Array.isArray(response.empresa?.usuarios) ? response.empresa.usuarios : [];
        localStorage.setItem('empresaSession', JSON.stringify(response.empresa));
        renderLogin();
        toastKaja(`EMPRESA VALIDADA · ${state.usuariosEmpresa.length} usuario(s) disponible(s)`, 'ok');
      } catch (error) {
        state.companyValidated = false;
        state.loginMode = 'company';
        companyMessage.textContent = error.message || 'Credenciales de empresa incorrectas.';
        companyMessage.className = 'login-message error';
      }
    });
  }

  const staffForm = document.getElementById('staffForm');
  if (staffForm) {
    const staffUser = document.getElementById('staffUser');
    const staffRole = document.getElementById('staffRole');
    const staffPassword = document.getElementById('staffPassword');
    const staffMessage = document.getElementById('staffMessage');

    staffForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const user = staffUser.value.trim();
      const role = staffRole.value;
      const password = staffPassword.value.trim();

      try {
        const authData = await KajaApi.login(user, password);
        const loggedUser = authData.usuario || {};
        const userRole = String(loggedUser.rol || '').toUpperCase();
        const userName = String(user || '').trim().toLowerCase();
        const isDeveloperUser = userName === 'developer' || userName === 'desarrollador';
        const isAllowedDeveloper = (userRole === 'DESARROLLADOR' || userRole === 'DEVELOPER') && isDeveloperUser;
        const isAllowedRole = !loggedUser.rol || role === userRole || role === 'DESARROLLADOR' && userRole === 'DEVELOPER' || isAllowedDeveloper;

        if (!isAllowedRole) {
          throw new Error('El rol seleccionado no coincide con el usuario real del sistema.');
        }

        state.token = authData.token;
        state.user = loggedUser.username || user;
        state.role = userRole || role;
        localStorage.removeItem('kajaGuestMode');
        localStorage.setItem('kajaSessionRole', state.role);
        localStorage.setItem('token', authData.token);
        localStorage.setItem('kajaSessionUser', JSON.stringify(loggedUser));
        localStorage.setItem('empresaSession', JSON.stringify(loggedUser.empresa || { nombre: 'Empresa activa' }));

        const productosDesdeApi = await fetchProductosApi();
        localStorage.setItem('kajaProductos', JSON.stringify(productosDesdeApi));
        renderDashboard();
      } catch (error) {
        staffMessage.textContent = error.message || 'No se pudo iniciar sesión.';
        staffMessage.className = 'login-message error';
      }
    });
  }

  /* SELECCION DE USUARIO: al hacer clic se rellena el formulario del paso 2 */
  document.querySelectorAll('.kaja-user-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const usuario = document.getElementById('staffUser');
      const rol = document.getElementById('staffRole');
      const clave = document.getElementById('staffPassword');
      if (usuario) usuario.value = chip.dataset.user || '';
      if (rol && chip.dataset.rol) rol.value = chip.dataset.rol;
      if (clave) { clave.focus(); clave.closest('.login-card')?.classList.add('kaja-pulse'); setTimeout(() => clave.closest('.login-card')?.classList.remove('kaja-pulse'), 900); }
      document.querySelectorAll('.kaja-user-chip').forEach((otro) => otro.classList.remove('selected'));
      chip.classList.add('selected');
    });
  });

  document.querySelectorAll('[data-login-type]').forEach((card) => {
    card.addEventListener('click', (event) => {
      const selectedType = card.dataset.loginType;
      const clickedSelectionButton = event.target.closest('.btn-kaja') && !event.target.closest('form');
      const clickedBackButton = event.target.closest('#backToLoginSelect');

      if (selectedType === 'guest') {
        setGuestSession();
        renderDashboard();
        return;
      }

      /* Clic dentro del selector de usuarios o de la empresa validada:
         no debe re-dibujar el login (borraria lo ya escrito). */
      if (clickedBackButton || event.target.closest('input, select, textarea, label, form, .kaja-user-picker, .kaja-company-ok')) {
        return;
      }

      if (clickedSelectionButton) {
        state.loginMode = selectedType;
        renderLogin();
        return;
      }

      state.loginMode = selectedType;
      renderLogin();
    });
  });

  document.getElementById('backToLoginSelect')?.addEventListener('click', () => {
    state.loginMode = 'select';
    state.companyValidated = false;
    state.usuariosEmpresa = [];
    renderLogin();
  });

  document.getElementById('goToMainPageBtn')?.addEventListener('click', () => {
    const candidates = [
      '../landing/index.html',
      '/landing/index.html',
      '../index.html',
      '/index.html',
      'landing/index.html'
    ];
    const target = candidates.find((candidate) => {
      try {
        const url = new URL(candidate, window.location.href);
        return url.pathname && url.pathname !== window.location.pathname;
      } catch (error) {
        return false;
      }
    }) || '../landing/index.html';
    window.location.href = target;
  });

  /* BOTONES OJITO: mostrar/ocultar contrasena en los inputs de login */
  document.querySelectorAll('.password-toggle').forEach((btn) => {
    btn.onclick = () => {
      const input = document.getElementById(btn.dataset.for);
      if (!input) return;
      const mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      btn.innerHTML = mostrar ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
      btn.setAttribute('aria-label', mostrar ? 'Ocultar contrasena' : 'Mostrar contrasena');
    };
  });
}

renderLogin();


/* ENVIA EL FORMULARIO DE EMPRESA Y MUESTRA LAS CREDENCIALES CREADAS */
function conectarFormularioEmpresa(modal, cerrar) {
  const mensaje = modal.querySelector('#empresaMessage');
  const boton = modal.querySelector('button[type="submit"]');

  modal.querySelector('#empresaForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const empresa = {
      nombre: modal.querySelector('#empresaNombre').value.trim(),
      nit: modal.querySelector('#empresaNit').value.trim()
    };
    const administrador = {
      nombre: modal.querySelector('#adminNombre').value.trim(),
      usuario: modal.querySelector('#adminUsuario').value.trim(),
      email: modal.querySelector('#adminEmail').value.trim(),
      telefono: modal.querySelector('#empresaTelefono').value.trim(),
      rol: modal.querySelector('#adminRol').value,
      password: modal.querySelector('#adminPassword').value
    };
    const repetir = modal.querySelector('#adminPassword2').value;

    if (!empresa.nombre || !empresa.nit || !administrador.nombre || !administrador.usuario) {
      mensaje.textContent = 'Completa los datos de la empresa y del administrador.';
      mensaje.className = 'login-message error';
      return;
    }
    if (administrador.password.length < 8) {
      mensaje.textContent = 'La contrasena debe tener al menos 8 caracteres.';
      mensaje.className = 'login-message error';
      return;
    }
    if (administrador.password !== repetir) {
      mensaje.textContent = 'Las contrasenas no coinciden.';
      mensaje.className = 'login-message error';
      return;
    }

    boton.disabled = true;
    boton.textContent = 'Guardando...';
    try {
      const respuesta = await KajaApi.crearEmpresa({ empresa, administrador });
      toastKaja('EMPRESA Y ADMINISTRADOR CREADOS', 'ok');
      mostrarCredencialesCreadas(respuesta, empresa, administrador, cerrar);
    } catch (error) {
      mensaje.textContent = error.message || 'No se pudo crear la empresa.';
      mensaje.className = 'login-message error';
      boton.disabled = false;
      boton.textContent = 'Crear empresa';
    }
  });
}

/* MUESTRA LAS CREDENCIALES para que el desarrollador no las pierda */
function mostrarCredencialesCreadas(respuesta, empresa, administrador, cerrar) {
  const usuarioCreado = (respuesta && respuesta.administrador && respuesta.administrador.usuario) || administrador.usuario;
  const texto = `NIT: ${empresa.nit}\nUsuario: ${usuarioCreado}\nContrasena: ${administrador.password}`;

  const html = `
    <div class="modal fade show" tabindex="-1" style="display:block;background:rgba(2,6,23,.82);backdrop-filter:blur(4px)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content kaja-modal kaja-modal-ok">
          <div class="modal-header">
            <div>
              <h5 class="modal-title"><i class="fa-solid fa-circle-check"></i> Empresa creada</h5>
              <small class="kaja-modal-sub">${escapeHtml(empresa.nombre)} &middot; NIT ${escapeHtml(empresa.nit)}</small>
            </div>
            <button type="button" class="btn-close btn-close-white" data-close-ok="true" aria-label="Cerrar"></button>
          </div>
          <div class="modal-body">
            <p class="kaja-credential-lead">Guarda estas credenciales: son la unica forma de entrar al sistema.</p>
            <div class="kaja-credentials">
              <div><span>NIT de la empresa</span><strong>${escapeHtml(empresa.nit)}</strong></div>
              <div><span>Usuario</span><strong>${escapeHtml(usuarioCreado)}</strong></div>
              <div><span>Contrasena</span><strong>${escapeHtml(administrador.password)}</strong></div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-close-ok="true">Cerrar</button>
            <button type="button" class="btn btn-kaja" id="copiarCredenciales">Copiar</button>
          </div>
        </div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);
  const modal = document.querySelector('.kaja-modal-ok')?.closest('.modal');
  const cerrarOk = () => { modal?.remove(); cerrar?.(); loadSection('empresas'); };
  modal.querySelectorAll('[data-close-ok="true"]').forEach((boton) => boton.addEventListener('click', cerrarOk));
  modal.querySelector('#copiarCredenciales')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(texto);
      toastKaja('CREDENCIALES COPIADAS', 'ok');
    } catch (error) {
      toastKaja('Copia manualmente los datos mostrados', 'warn');
    }
  });
}
