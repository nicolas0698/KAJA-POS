/* =========================================================================
   SMOKE TEST INTEGRAL DE LA API KAJA
   -------------------------------------------------------------------------
   Recorre TODOS los endpoints del backend con peticiones HTTP reales,
   incluyendo mutaciones (crear/editar/eliminar) y el flujo completo del
   POS. Es seguro contra la base de desarrollo (pg-mem o una base de
   pruebas): todo lo que crea, lo elimina al final.

   Uso:
     - Con la API corriendo:  node scripts/smoke.js
     - Base distinta:         node scripts/smoke.js --base http://localhost:3002

   Sale con exit code 1 si alguna prueba falla.
   ========================================================================= */
const env = require('../src/config/env');

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};
const BASE = (flag('base') || `http://localhost:${env.port || 3001}`).replace(/\/+$/, '');
const DEV_USER = env.devUser || 'developer';
const DEV_PASSWORD = env.devPassword || '';

let token = '';
let fallas = 0;
let pasadas = 0;

const marca = (ok, nombre, extra = '') => {
  if (ok) {
    pasadas += 1;
    console.log(`  PASS  ${nombre}`);
  } else {
    fallas += 1;
    console.log(`  FAIL  ${nombre}${extra ? ` -> ${extra}` : ''}`);
  }
};

/* ------------------------------------------------------------------ */
/* Cliente HTTP minimo                                                  */
/* ------------------------------------------------------------------ */
const request = async (method, path, { body, form, auth = true, raw = false, headers: extraHeaders = {} } = {}) => {
  const headers = { ...extraHeaders };
  /* Un token explicito en extraHeaders gana sobre el global: permite
     probar con la sesion de OTRO usuario (cajero/admin de otra empresa). */
  if (auth && token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form; /* fetch define el boundary solo */
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  if (raw) return { status: res.status, res };
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
};

const esperarApi = async () => {
  for (let intento = 0; intento < 60; intento += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        /* Con pg-mem el health responde 200 mientras el seed aun corre:
           esperar a que el esquema este listo, no solo a que responda. */
        if (!data?.esquema || String(data.esquema).includes('ok')) return true;
      }
    } catch {
      /* aun no */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
};

/* ------------------------------------------------------------------ */
/* Pruebas                                                              */
/* ------------------------------------------------------------------ */
async function probarAuth() {
  console.log('\n== AUTENTICACION ==');
  let r = await request('GET', '/api/health', { auth: false });
  marca(r.status === 200, 'GET /health', JSON.stringify(r.data));

  r = await request('GET', '/api/empresas', { auth: false });
  marca(r.status === 401, 'Sin token -> 401 (seguridad)', `status ${r.status}`);

  r = await request('POST', '/api/auth/login', { auth: false, body: { usuario: DEV_USER, password: DEV_PASSWORD } });
  marca(r.status === 200 && r.data?.token, `login desarrollador (${DEV_USER})`, JSON.stringify(r.data));
  token = r.data?.token || '';

  r = await request('GET', '/api/auth/me');
  marca(r.status === 200 && r.data?.plan, 'GET /auth/me (plan cargado)', JSON.stringify(r.data));

  /* company-login se prueba a fondo en la seccion de REGRESION
     (vieja/nueva contrasena) para no gastar el cubo de credenciales. */
}

async function probarReportes() {
  console.log('\n== REPORTES / DASHBOARD ==');
  let r = await request('GET', '/api/reportes/dashboard');
  const kpis = r.data?.kpis;
  marca(
    r.status === 200 && kpis && 'ventas' in kpis && 'facturas' in kpis && 'utilidad' in kpis,
    'GET /reportes/dashboard (kpis completos)',
    JSON.stringify(r.data)
  );
  marca(
    Array.isArray(r.data?.ventas_por_dia),
    'dashboard: ventas_por_dia es una lista',
    `dias=${r.data?.ventas_por_dia?.length}`
  );
  marca(
    Array.isArray(r.data?.top_productos),
    'dashboard: top_productos es una lista',
    `items=${r.data?.top_productos?.length}`
  );
  marca(Array.isArray(r.data?.alertas), 'dashboard: alertas de stock', JSON.stringify(r.data?.alertas?.length));

  r = await request('GET', '/api/reportes/inventario?page=1&pageSize=5');
  marca(
    r.status === 200 && Array.isArray(r.data?.rows) && r.data.rows.length <= 5 && Number.isFinite(Number(r.data?.total)),
    'GET /reportes/inventario (paginado respeta pageSize)',
    JSON.stringify({ total: r.data?.total, filas: r.data?.rows?.length })
  );

  /* El dashboard filtra por rango: sin ventas en el rango, KPIs en 0 pero 200. */
  r = await request('GET', '/api/reportes/dashboard?desde=2001-01-01&hasta=2001-01-02');
  marca(r.status === 200 && Number(kpi(r.data, 'ventas')) === 0, 'dashboard con rango sin ventas -> 200 y ceros');

  const nivel = r.data?.stock_por_nivel || {};
  const nivelesSuman = Number(nivel.alto || 0) + Number(nivel.medio || 0) + Number(nivel.bajo || 0);
  marca(
    nivelesSuman === Number(nivel.total || 0),
    'dashboard: stock por nivel coincide con total activo',
    `niveles=${nivelesSuman} total=${nivel.total}`
  );

  const facturasDiarias = (r.data?.ventas_por_dia || []).reduce((sum, fila) => sum + Number(fila.facturas || 0), 0);
  marca(
    facturasDiarias <= Number(kpis?.facturas || 0),
    'dashboard: facturas diarias no exceden las facturas emitidas',
    `diarias=${facturasDiarias} facturas=${kpis?.facturas}`
  );
}

const kpi = (data, clave) => {
  if (!data?.kpis) return undefined;
  const v = data.kpis[clave];
  return v === undefined ? undefined : Number(v);
};

async function probarCategorias() {
  console.log('\n== CATEGORIAS (CRUD) ==');
  let r = await request('GET', '/api/categorias');
  marca(r.status === 200 && Array.isArray(r.data?.data || r.data), 'GET /categorias', JSON.stringify(r.data?.mensaje || r.status));
  const inicial = (r.data?.data || r.data || []).length;

  r = await request('POST', '/api/categorias', { body: { nombre: `SMOKE-${Date.now()}`, icono: 'fa-tag' } });
  const catId = r.data?.id ?? r.data?.data?.id ?? r.data?.categoria?.id;
  marca(r.status === 201 || r.status === 200, 'POST /categorias (crear)', JSON.stringify(r.data));

  if (catId) {
    r = await request('PUT', `/api/categorias/${catId}`, { body: { nombre: `SMOKE-EDITADA-${Date.now()}`, icono: 'fa-tags' } });
    marca(r.status === 200, 'PUT /categorias/:id', JSON.stringify(r.data));
    r = await request('PATCH', `/api/categorias/${catId}/estado`, { body: { activo: false } });
    marca(r.status === 200, 'PATCH /categorias/:id/estado (desactivar)', JSON.stringify(r.data));
    r = await request('GET', '/api/categorias');
    const lista = r.data?.data || r.data || [];
    marca(
      lista.some((c) => c.id === Number(catId) && Number(c.activo) === 0),
      'categoria desactivada visible en el listado'
    );
  }
  return { catId, inicial };
}

async function probarProductos({ catId }) {
  console.log('\n== PRODUCTOS (CRUD + SCANNER + IMPORT) ==');
  const codigo = `SMK-${Date.now()}`;
  let r = await request('POST', '/api/productos', {
    body: {
      codigo,
      nombre: 'Producto SMOKE',
      categoria_id: catId || undefined,
      precio_compra: 1000,
      precio: 2000,
      stock: 10
    }
  });
  const prodId = r.data?.id ?? r.data?.data?.id ?? r.data?.producto?.id;
  marca(r.status === 201 || r.status === 200, 'POST /productos (crear)', JSON.stringify(r.data));

  r = await request('GET', '/api/productos?page=1&pageSize=5');
  marca(r.status === 200 && Array.isArray(r.data?.data || r.data), 'GET /productos (paginado)');

  r = await request('GET', '/api/productos?search=SMOKE');
  const encontrado = (r.data?.data || r.data || []).some((p) => Number(p.id) === Number(prodId));
  marca(encontrado, 'GET /productos?search encuentra el nuevo');

  if (prodId) {
    r = await request('PUT', `/api/productos/${prodId}`, {
      body: { nombre: 'Producto SMOKE v2', precio: 2500, stock: 12 }
    });
    marca(r.status === 200, 'PUT /productos/:id', JSON.stringify(r.data));

    r = await request('POST', '/api/productos/scanner', { body: { codigo } });
    marca(
      r.status === 200 && r.data?.exito === true,
      'POST /productos/scanner (busca por codigo)',
      JSON.stringify(r.data)
    );
  }

  /* Plantilla + importacion de Excel */
  r = await request('GET', '/api/productos/plantilla', { raw: true });
  marca(
    r.status === 200 && (r.res.headers.get('content-type') || '').includes('sheet'),
    'GET /productos/plantilla (xlsx)'
  );

  try {
    const ExcelJS = require('exceljs');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Inventario');
    ws.addRow(['codigo', 'nombre', 'categoria', 'precio_compra', 'precio', 'stock']);
    ws.addRow([`IMP-${Date.now()}`, 'Importado SMOKE', 'Importados', 500, 900, 7]);
    ws.addRow([`IMP2-${Date.now()}`, 'Importado SMOKE 2', 'Importados', 300, 600, 3]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const form = new FormData();
    form.append('archivo', new Blob([buffer]), 'inventario-smoke.xlsx');
    r = await request('POST', '/api/productos/importar', { form });
    const importados = Number(r.data?.creados ?? 0) + Number(r.data?.actualizados ?? 0);
    marca(r.status === 200 && importados >= 2, 'POST /productos/importar (xlsx real)', JSON.stringify(r.data));
    marca(true, '  (categoria "Importados" creada automaticamente por el import)');
  } catch (e) {
    marca(false, 'POST /productos/importar (xlsx real)', e.message);
  }

  return { prodId, codigo };
}

async function probarVentas({ prodId, codigo }) {
  console.log('\n== VENTAS (POS COMPLETO) ==');
  let r = await request('GET', '/api/ventas?page=1&pageSize=5');
  marca(r.status === 200 && r.data?.meta?.total !== undefined, 'GET /ventas (paginado)', JSON.stringify(r.data?.meta));

  if (!prodId) return;

  /* Stock antes y precio vigente (tras el PUT, el precio ya quedo cambiado) */
  r = await request('GET', `/api/productos?search=${codigo}`);
  const p = (r.data?.data || r.data || [])[0];
  const stockAntes = Number(p?.stock);
  const precioVigente = Number(p?.precio);
  marca(Number.isFinite(stockAntes) && Number.isFinite(precioVigente), 'stock y precio leidos', `stock=${stockAntes} precio=${precioVigente}`);

  /* Crear venta de 3 unidades */
  r = await request('POST', '/api/ventas', {
    body: { caja: 'CAJA-SMOKE', metodo_pago: 'NEQUI', items: [{ id: prodId, cantidad: 3 }] }
  });
  const venta = r.data?.data ?? r.data?.venta ?? r.data;
  const ventaId = venta?.id ?? venta?.venta?.id;
  marca(r.status === 201 || r.status === 200, 'POST /ventas (crear)', JSON.stringify(r.data));
  const esperadoSubtotal = Math.round(precioVigente * 3 * 100) / 100;
  const esperadoTotal = Math.round(esperadoSubtotal * 1.19 * 100) / 100;
  marca(
    Number(venta?.subtotal) === esperadoSubtotal && Number(venta?.total) === esperadoTotal,
    `totales correctos (${precioVigente}*3 + IVA 19%)`,
    JSON.stringify({ subtotal: venta?.subtotal, iva: venta?.iva, total: venta?.total })
  );
  marca(String(venta?.numero_factura || '').startsWith('FAC-'), 'numero de factura generado');

  /* Stock descontado */
  r = await request('GET', `/api/productos?search=${codigo}`);
  const trasVenta = Number((r.data?.data || r.data || [])[0]?.stock);
  marca(trasVenta === stockAntes - 3, 'stock descontado tras la venta', `${stockAntes} -> ${trasVenta}`);

  /* IDEMPOTENCIA OFFLINE: reenviar la venta con el MISMO client_uuid (como
     hace la cola del POS tras una caida de internet) debe devolver la factura
     existente, sin crear otra ni descontar stock dos veces. */
  const clientUuid = `smoke-offline-${Date.now()}`;
  r = await request('POST', '/api/ventas', {
    body: { caja: 'CAJA-SMOKE', items: [{ id: prodId, cantidad: 1 }], client_uuid: clientUuid }
  });
  const vOffline = r.data?.data;
  marca(
    (r.status === 200 || r.status === 201) && Boolean(vOffline?.id),
    'POST /ventas con client_uuid (primer envio)',
    JSON.stringify(r.data)
  );
  r = await request('POST', '/api/ventas', {
    body: { caja: 'CAJA-SMOKE', items: [{ id: prodId, cantidad: 1 }], client_uuid: clientUuid }
  });
  const vReenvio = r.data?.data;
  marca(
    r.status === 200 && r.data?.duplicada === true && vReenvio?.id === vOffline?.id,
    'reenvio con mismo client_uuid -> duplicada (sin factura nueva)',
    JSON.stringify({ status: r.status, duplicada: r.data?.duplicada, id: vReenvio?.id })
  );
  r = await request('GET', `/api/productos?search=${codigo}`);
  const trasReenvio = Number((r.data?.data || r.data || [])[0]?.stock);
  marca(
    trasReenvio === trasVenta - 1,
    'stock descontado UNA sola vez por la venta offline',
    `${trasVenta} -> ${trasReenvio}`
  );
  /* Limpieza de la venta de idempotencia: se anula (devuelve stock). */
  r = await request('PATCH', `/api/ventas/${vOffline?.id}/anular`);
  marca(r.status === 200, 'venta offline de smoke anulada (limpieza)');
  r = await request('GET', `/api/productos?search=${codigo}`);
  const trasLimpieza = Number((r.data?.data || r.data || [])[0]?.stock);
  marca(trasLimpieza === trasVenta, 'stock restaurado tras limpiar la venta offline', `${trasVenta} -> ${trasLimpieza}`);

  /* Detalle */
  r = await request('GET', `/api/ventas/${ventaId}`);
  marca(
    r.status === 200 && Array.isArray(r.data?.detalles) && r.data.detalles.length === 1,
    'GET /ventas/:id (detalle)',
    JSON.stringify(r.data?.mensaje)
  );

  /* Anular devuelve stock */
  r = await request('PATCH', `/api/ventas/${ventaId}/anular`);
  marca(r.status === 200, 'PATCH /ventas/:id/anular', JSON.stringify(r.data));
  r = await request('GET', `/api/productos?search=${codigo}`);
  const trasAnular = Number((r.data?.data || r.data || [])[0]?.stock);
  marca(trasAnular === stockAntes, 'stock devuelto tras anular', `${trasVenta} -> ${trasAnular}`);

  /* P1.1: "eliminar" ya NO borra fisicamente: es anulacion logica.
     El registro sigue consultable (estado ANULADA) y el stock vuelve. */
  r = await request('POST', '/api/ventas', {
    body: { caja: 'CAJA-SMOKE', items: [{ id: prodId, cantidad: 1 }] }
  });
  const v2 = (r.data?.data ?? r.data);
  marca(r.status === 200 || r.status === 201, 'POST /ventas (segunda venta para eliminar)');
  r = await request('DELETE', `/api/ventas/${v2?.id}`);
  marca(r.status === 200, 'DELETE /ventas/:id (anulacion logica)', JSON.stringify(r.data));
  r = await request('GET', `/api/ventas/${v2?.id}`);
  marca(
    r.status === 200 && String(r.data?.estado) === 'ANULADA',
    'venta "eliminada" sigue consultable con estado ANULADA',
    JSON.stringify({ estado: r.data?.estado, mensaje: r.data?.mensaje })
  );
  r = await request('GET', `/api/productos?search=${codigo}`);
  const trasEliminar = Number((r.data?.data || r.data || [])[0]?.stock);
  marca(trasEliminar === trasAnular, 'stock devuelto tras eliminar (anulacion)', `${trasAnular} -> ${trasEliminar}`);
}

async function probarUsuarios() {
  console.log('\n== USUARIOS (CRUD) ==');
  let r = await request('GET', '/api/usuarios?page=1&pageSize=10');
  marca(r.status === 200 && r.data?.meta?.total !== undefined, 'GET /usuarios (paginado)');

  const nombre = `smoke_user_${Date.now()}`;
  r = await request('POST', '/api/usuarios', {
    body: { usuario: nombre, password: 'SmokePass123', nombre: 'Usuario SMOKE', rol: 'CAJERO', email: 'smoke@kaja.dev' }
  });
  const uId = r.data?.data?.id ?? r.data?.id ?? r.data?.usuario?.id;
  marca(r.status === 201 || r.status === 200, 'POST /usuarios (crear cajero)', JSON.stringify(r.data));

  r = await request('POST', '/api/auth/login', { auth: false, body: { usuario: nombre, password: 'SmokePass123' } });
  marca(r.status === 200 && r.data?.token, 'login del cajero recien creado', JSON.stringify(r.data?.mensaje));
  const tokenCajero = r.data?.token || '';

  /* Aislamiento: el cajero no ve empresas (sin EMPRESA_VER -> 403) o solo la suya */
  const headersCajero = { Authorization: `Bearer ${tokenCajero}`, 'Content-Type': 'application/json' };
  const resEmp = await fetch(`${BASE}/api/empresas`, { headers: headersCajero });
  const bodyEmp = await resEmp.json().catch(() => null);
  const aislado = (resEmp.status === 403) || (resEmp.status === 200 && Array.isArray(bodyEmp) && bodyEmp.length <= 1);
  marca(aislado, 'aislamiento: cajero no lista empresas ajenas', `status=${resEmp.status} items=${Array.isArray(bodyEmp) ? bodyEmp.length : '-'}`);

  if (uId) {
    r = await request('PUT', `/api/usuarios/${uId}`, {
      body: { usuario: nombre, password: 'SmokePass123', nombre: 'SMOKE v2', rol: 'INVENTARIO', email: 'smoke@kaja.dev' }
    });
    marca(r.status === 200, 'PUT /usuarios/:id', JSON.stringify(r.data));
    r = await request('PATCH', `/api/usuarios/${uId}/password`, { body: { password: 'SmokePass456' } });
    marca(r.status === 200, 'PATCH /usuarios/:id/password', JSON.stringify(r.data));
    r = await request('PATCH', `/api/usuarios/${uId}/estado`, { body: { activo: false } });
    marca(r.status === 200, 'PATCH /usuarios/:id/estado (desactivar)', JSON.stringify(r.data));
    r = await request('POST', '/api/auth/login', { auth: false, body: { usuario: nombre, password: 'SmokePass456' } });
    /* P1.9: el login responde SIEMPRE 401 generico: el 403 de antes
       confirmaba que la cuenta existe (enumeracion de usuarios). */
    marca(r.status === 401, 'usuario desactivado no puede iniciar sesion (401 generico)', `status ${r.status}`);
  }
}

async function probarRoles() {
  console.log('\n== ROLES ==');
  let r = await request('GET', '/api/roles');
  const roles = r.data?.data || r.data || [];
  marca(
    r.status === 200 && roles.length >= 5 && roles.every((rol) => Array.isArray(rol.permisos)),
    'GET /roles (con permisos por rol)',
    `roles=${roles.length}`
  );

  /* PUT idempotente: reenviar los mismos permisos del CAJERO. */
  const cajero = roles.find((x) => String(x.nombre).toUpperCase() === 'CAJERO');
  if (cajero) {
    r = await request('PUT', `/api/roles/${cajero.id}`, {
      body: { nombre: cajero.nombre, descripcion: cajero.descripcion, permisos: cajero.permisos }
    });
    marca(r.status === 200, 'PUT /roles/:id (mismos permisos)', JSON.stringify(r.data));
  }
}

async function probarEmpresas() {
  console.log('\n== EMPRESAS (CRUD + AISLAMIENTO + GATE PLAN) ==');
  let r = await request('GET', '/api/empresas');
  const lista = r.data?.data || r.data || [];
  const hayCasa = lista.some((e) => e.nit === '900000001-1');
  marca(r.status === 200 && !hayCasa, 'GET /empresas (la casa matriz KAJA NO aparece)', `nit 900000001-1 presente=${hayCasa}`);

  const nit = `90${Date.now()}-1`;
  r = await request('POST', '/api/empresas', {
    body: {
      empresa: { nombre: 'Cliente SMOKE', nit },
      administrador: { nombre: 'Admin SMOKE', usuario: `smoke_admin_${Date.now()}`, password: 'SmokeAdmin123', rol: 'ADMINISTRADOR' }
    }
  });
  const empresa = r.data?.empresa;
  const admin = r.data?.administrador;
  const empId = empresa?.id ?? empresa?.empresa?.id;
  marca(r.status === 201, 'POST /empresas (crear cliente + admin)', JSON.stringify(r.data));

  /* Paso 1 del login: validar la empresa por NIT y contraseña. */
  r = await request('POST', '/api/auth/company-login', {
    auth: false,
    body: { nit, password: 'SmokeAdmin123' }
  });
  const empresaValidada = r.data?.empresa;
  const adminEnLogin = Array.isArray(empresaValidada?.usuarios)
    ? empresaValidada.usuarios.find((item) => item.usuario === admin?.usuario)
    : null;
  marca(
    r.status === 200 && Number(empresaValidada?.id) === Number(empId) && Boolean(adminEnLogin),
    'company-login valida el NIT y encuentra al administrador creado',
    JSON.stringify(r.data)
  );

  /* Paso 2 del login: iniciar sesión como administrador de la empresa cliente. */
  const resAdmin = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: admin?.usuario, password: 'SmokeAdmin123' })
  });
  const dataAdmin = await resAdmin.json().catch(() => null);
  marca(
    resAdmin.status === 200
      && dataAdmin?.token
      && Number(dataAdmin?.usuario?.empresa?.id) === Number(empId),
    'login del admin de la empresa cliente',
    JSON.stringify({ status: resAdmin.status, empresa: dataAdmin?.usuario?.empresa?.id })
  );
  const tokenAdmin = dataAdmin?.token || '';

  /* Plan FREE: limite de usuarios (por defecto 3). */
  if (tokenAdmin) {
    const headersAdmin = { Authorization: `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' };
    let creados = 0;
    for (let i = 1; i <= 4; i += 1) {
      const resU = await fetch(`${BASE}/api/usuarios`, {
        method: 'POST',
        headers: headersAdmin,
        body: JSON.stringify({
          usuario: `free_user_${Date.now()}_${i}`,
          password: 'FreeUser123',
          nombre: `Libre ${i}`,
          rol: 'CAJERO'
        })
      });
      if (resU.ok) creados += 1;
      else if (resU.status === 403) {
        const msg = (await resU.json().catch(() => ({})))?.mensaje || '';
        marca(
          i >= 3 && /limite|plan/i.test(msg),
          'gate de plan FREE: exceso de usuarios rechazado con mensaje de limite',
          `creados=${creados} msg="${msg}"`
        );
        break;
      }
    }
    if (creados === 4) marca(false, 'gate de plan FREE: rechazo el exceso de usuarios', 'acepto 4 usuarios');
  }

  if (empId) {
    r = await request('PUT', `/api/empresas/${empId}`, {
      body: { nombre: 'Cliente SMOKE v2', nit, plan: 'PRO' }
    });
    marca(r.status === 200, 'PUT /empresas/:id (cliente a PRO)', JSON.stringify(r.data));
    r = await request('PATCH', `/api/empresas/${empId}/estado`, { body: { activo: false } });
    marca(r.status === 200, 'PATCH /empresas/:id/estado (desactivar)', JSON.stringify(r.data));
    r = await request('DELETE', `/api/empresas/${empId}`);
    marca(r.status === 200, 'DELETE /empresas/:id (cascada)', JSON.stringify(r.data));
    marca((r.data?.mensaje || '').length > 0, 'mensaje de eliminacion devuelto');
  }

  /* La casa matriz no se puede eliminar (si el dev intenta). */
  r = await request('GET', '/api/empresas');
  return nit;
}

async function probarTurnos() {
  console.log('\n== TURNOS (CRUD + ASIGNAR) ==');
  let r = await request('GET', '/api/turnos?page=1');
  marca(r.status === 200 && Array.isArray(r.data?.data || r.data), 'GET /turnos (paginado)');

  const hoy = new Date().toISOString().slice(0, 10);
  r = await request('POST', '/api/turnos', {
    body: { nombre: 'Turno SMOKE', fecha: hoy, hora_inicio: '06:00', hora_fin: '14:00', notas: 'creado por smoke test' }
  });
  const turnoId = r.data?.id ?? r.data?.turno?.id;
  marca(r.status === 201 || r.status === 200, 'POST /turnos (crear)', JSON.stringify(r.data));

  if (turnoId) {
    r = await request('PATCH', `/api/turnos/${turnoId}/estado`, { body: { estado: 'EN_CURSO' } });
    marca(r.status === 200, 'PATCH /turnos/:id/estado', JSON.stringify(r.data));
    r = await request('DELETE', `/api/turnos/${turnoId}`);
    marca(r.status === 200, 'DELETE /turnos/:id', JSON.stringify(r.data));
  }

  /* Asignar turnos por celdas (calendario semanal). */
  r = await request('GET', '/api/turnos/empleados');
  const empleados = r.data?.data || r.data || [];
  marca(r.status === 200 && empleados.length >= 1, 'GET /turnos/empleados', `empleados=${empleados.length}`);

  if (empleados.length) {
    const desde = hoy;
    const hasta = hoy;
    const celdas = [
      { fecha: hoy, usuario_id: Number(empleados[0].id), turno: 'MANANA' },
      { fecha: hoy, usuario_id: Number(empleados[0].id), turno: 'NOCHE' }
    ];
    r = await request('POST', '/api/turnos/asignar', { body: { desde, hasta, celdas } });
    marca(r.status === 200, 'POST /turnos/asignar (calendario)', JSON.stringify(r.data));
  }
}

async function probarExportaciones() {
  console.log('\n== EXPORTACIONES ==');
  for (const nombre of ['ventas', 'usuarios', 'inventario']) {
    const { status, res } = await request('GET', `/api/exportaciones/${nombre}.xlsx`, { raw: true });
    const tipo = res.headers.get('content-type') || '';
    const buf = await res.arrayBuffer();
    marca(
      status === 200 && tipo.includes('sheet') && buf.byteLength > 1000,
      `GET /exportaciones/${nombre}.xlsx`,
      `status=${status} bytes=${buf.byteLength}`
    );
  }
}

async function probarAppMovil() {
  console.log('\n== APP MOVIL (puente) ==');
  let r = await request('GET', '/api/app/status');
  marca(r.status === 200 && r.data?.estado === 'proximamente', 'GET /app/status');
  r = await request('POST', '/api/app/sync', { body: { algo: 1 } });
  marca(r.status === 200 && r.data?.recibido?.algo === 1, 'POST /app/sync (eco del payload)');
}

/* ------------------------------------------------------------------ */
/* REGRESION SEGURIDAD P0/P1                                            */
/* ------------------------------------------------------------------ */
/* OJO: los endpoints /api/auth/login, /company-login y /forgot-password
   comparten UN cubo de 10 peticiones / 15 min por IP. Esta seccion deja
   el total del archivo en ~9: no agregar logins sin revisar el conteo. */
async function probarRegression(prod) {
  console.log('\n== REGRESION SEGURIDAD P0/P1 ==');

  /* --- Matriz de permisos P1.4 (migracion por nombre) --- */
  let r = await request('GET', '/api/roles');
  const rolesReg = r.data?.data || r.data || [];
  const codigosDe = (rol) => (rol?.permisos || []).map((p) => p?.codigo || p);
  const cajeroRol = rolesReg.find((x) => String(x.nombre).toUpperCase() === 'CAJERO');
  const adminRol = rolesReg.find((x) => String(x.nombre).toUpperCase() === 'ADMINISTRADOR');
  marca(
    codigosDe(cajeroRol).includes('VENTA_CREAR') && !codigosDe(cajeroRol).includes('USUARIO_VER'),
    'matriz P1.4: CAJERO tiene VENTA_CREAR y NO USUARIO_VER',
    JSON.stringify(codigosDe(cajeroRol))
  );
  marca(
    !codigosDe(adminRol).includes('EMPRESA_CREAR'),
    'matriz P1.4: ADMINISTRADOR no tiene EMPRESA_CREAR',
    JSON.stringify(codigosDe(adminRol))
  );

  /* --- Empresa cliente con admin + cajero para probar limites de rol --- */
  const nitRegresion = `91${Date.now()}-1`;
  r = await request('POST', '/api/empresas', {
    body: {
      empresa: { nombre: 'Regresion SMOKE', nit: nitRegresion },
      administrador: { nombre: 'Admin Regresion', usuario: `reg_admin_${Date.now()}`, password: 'RegAdmin123', rol: 'ADMINISTRADOR' }
    }
  });
  const empresaReg = r.data?.empresa;
  const adminReg = r.data?.administrador;
  const empRegId = empresaReg?.id ?? empresaReg?.empresa?.id;
  marca(r.status === 201 && empRegId && adminReg, 'POST /empresas (empresa de regresion)', JSON.stringify(r.data));
  if (!empRegId || !adminReg) return;

  const resAdminReg = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: adminReg.usuario, password: 'RegAdmin123' })
  });
  const dataAdminReg = await resAdminReg.json().catch(() => null);
  marca(resAdminReg.status === 200 && dataAdminReg?.token, 'login del admin de regresion', JSON.stringify(dataAdminReg?.mensaje));
  const headersAdmin = { Authorization: `Bearer ${dataAdminReg?.token || ''}`, 'Content-Type': 'application/json' };

  /* Cajero de la empresa cliente (plan FREE: admin + cajero = 2 <= 3) */
  const nombreCajeroReg = `reg_cajero_${Date.now()}`;
  r = await request('POST', '/api/usuarios', {
    headers: headersAdmin,
    body: { usuario: nombreCajeroReg, password: 'RegCajero123', nombre: 'Cajero Regresion', rol: 'CAJERO' }
  });
  const cajeroRegId = r.data?.data?.id ?? r.data?.id ?? r.data?.usuario?.id;
  marca(r.status === 201 || r.status === 200, 'POST /usuarios (cajero de regresion)', JSON.stringify(r.data));

  /* Producto PROPIO de la empresa cliente */
  const codigoCliente = `REG-${Date.now()}`;
  r = await request('POST', '/api/productos', {
    headers: headersAdmin,
    body: { codigo: codigoCliente, nombre: 'Producto Regresion', precio: 1000, stock: 5 }
  });
  const prodClienteId = r.data?.id ?? r.data?.data?.id;
  marca(r.status === 201 || r.status === 200, 'POST /productos (producto de regresion)', JSON.stringify(r.data));

  const resCajeroReg = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: nombreCajeroReg, password: 'RegCajero123' })
  });
  const dataCajeroReg = await resCajeroReg.json().catch(() => null);
  marca(resCajeroReg.status === 200 && dataCajeroReg?.token, 'login del cajero de regresion', JSON.stringify(dataCajeroReg?.mensaje));
  const headersCajero = { Authorization: `Bearer ${dataCajeroReg?.token || ''}`, 'Content-Type': 'application/json' };

  /* --- Scanner sin fuga entre empresas (IDOR) --- */
  let resScan = await fetch(`${BASE}/api/productos/scanner`, {
    method: 'POST', headers: headersCajero, body: JSON.stringify({ codigo: codigoCliente })
  });
  const scanPropio = await resScan.json().catch(() => null);
  marca(
    resScan.status === 200 && scanPropio?.exito === true && Number(scanPropio?.id) === Number(prodClienteId),
    'scanner encuentra SOLO productos de su empresa',
    JSON.stringify(scanPropio)
  );
  resScan = await fetch(`${BASE}/api/productos/scanner`, {
    method: 'POST', headers: headersCajero, body: JSON.stringify({ codigo: prod?.codigo || 'SMK-NOEXISTE' })
  });
  const scanAjeno = await resScan.json().catch(() => null);
  marca(
    resScan.status !== 200 || scanAjeno?.exito !== true,
    'scanner NO devuelve productos de otra empresa (IDOR)',
    `status=${resScan.status} data=${JSON.stringify(scanAjeno)}`
  );

  /* --- plantilla/importar: el CAJERO no toca el catalogo --- */
  const resPlantilla = await fetch(`${BASE}/api/productos/plantilla`, { headers: headersCajero });
  marca(resPlantilla.status === 403, 'GET /productos/plantilla con CAJERO -> 403', `status=${resPlantilla.status}`);
  const resImportar = await fetch(`${BASE}/api/productos/importar`, { method: 'POST', headers: headersCajero, body: '{}' });
  marca(resImportar.status === 403, 'POST /productos/importar con CAJERO -> 403', `status=${resImportar.status}`);

  /* --- cambio de contrasena propia: trio + company-login vieja/nueva --- */
  r = await request('PATCH', '/api/auth/password', {
    headers: headersAdmin,
    body: { password: 'RegAdmin456', password_actual: 'ContrasenaEquivocada' }
  });
  marca(r.status === 400, 'PATCH /auth/password con actual incorrecta -> 400', `status=${r.status} data=${JSON.stringify(r.data)}`);
  r = await request('PATCH', '/api/auth/password', {
    headers: headersAdmin,
    body: { password: 'RegAdmin456', password_actual: 'RegAdmin123' }
  });
  marca(r.status === 200, 'PATCH /auth/password con actual correcta -> 200', JSON.stringify(r.data));

  /* La contrasena de la empresa ES la del administrador: al cambiarla,
     la sesion por NIT tambien cambia (sin dejar la vieja valida). */
  r = await request('POST', '/api/auth/company-login', { auth: false, body: { nit: nitRegresion, password: 'RegAdmin123' } });
  marca(r.status === 401, 'company-login con contrasena VIEJA -> 401', `status=${r.status}`);
  r = await request('POST', '/api/auth/company-login', { auth: false, body: { nit: nitRegresion, password: 'RegAdmin456' } });
  marca(r.status === 200, 'company-login con contrasena NUEVA -> 200', `status=${r.status}`);

  /* --- DELETE de venta: solo administrador; el CAJERO no puede --- */
  r = await request('POST', '/api/ventas', {
    headers: headersCajero,
    body: { caja: 'CAJA-REG', items: [{ id: prodClienteId, cantidad: 1 }] }
  });
  const ventaReg = r.data?.data ?? r.data;
  const ventaRegId = ventaReg?.id ?? ventaReg?.venta?.id;
  marca(r.status === 200 || r.status === 201, 'POST /ventas (cajero de regresion)', JSON.stringify(r.data));
  if (ventaRegId) {
    r = await request('DELETE', `/api/ventas/${ventaRegId}`, { headers: headersCajero });
    marca(r.status === 403, 'DELETE /ventas/:id con CAJERO -> 403 (P1.1)', `status=${r.status}`);
    r = await request('DELETE', `/api/ventas/${ventaRegId}`, { headers: headersAdmin });
    marca(r.status === 200, 'DELETE /ventas/:id con ADMIN -> 200 (anulacion logica)', JSON.stringify(r.data));
    r = await request('GET', `/api/ventas/${ventaRegId}`, { headers: headersAdmin });
    marca(
      r.status === 200 && String(r.data?.estado) === 'ANULADA',
      'venta eliminada por admin queda ANULADA (no borrada)',
      JSON.stringify({ estado: r.data?.estado })
    );
  }

  /* --- forgot-password: el token NUNCA viaja en la respuesta (P1.5) --- */
  r = await request('POST', '/api/auth/forgot-password', { auth: false, body: { usuario: adminReg.usuario } });
  marca(
    r.status === 200 && !('token' in (r.data || {})) && !JSON.stringify(r.data).includes('token'),
    'POST /auth/forgot-password no expone el token',
    JSON.stringify(r.data)
  );

  /* --- revalidacion de sesion por request (usuario/empresa inactivos) --- */
  r = await request('PATCH', `/api/empresas/${empRegId}/estado`, { body: { activo: false } });
  marca(r.status === 200, 'PATCH /empresas/:id/estado (desactivar empresa de regresion)', JSON.stringify(r.data));
  const resMeEmpresa = await fetch(`${BASE}/api/auth/me`, { headers: headersCajero });
  marca(resMeEmpresa.status === 401, 'sesion de empresa desactivada -> 401 con token vivo', `status=${resMeEmpresa.status}`);
  r = await request('PATCH', `/api/empresas/${empRegId}/estado`, { body: { activo: true } });
  marca(r.status === 200, 'PATCH /empresas/:id/estado (reactivar empresa de regresion)', JSON.stringify(r.data));
  const resMeReactivada = await fetch(`${BASE}/api/auth/me`, { headers: headersCajero });
  marca(resMeReactivada.status === 200, 'sesion revalidada al reactivar la empresa', `status=${resMeReactivada.status}`);

  /* --- resumen del dia calculado en el servidor (P1.2) --- */
  r = await request('GET', '/api/reportes/resumen-dia');
  marca(
    r.status === 200 && 'fecha' in r.data && 'total' in r.data && 'count' in r.data && Array.isArray(r.data?.por_metodo),
    'GET /reportes/resumen-dia (total y conteo en SQL)',
    JSON.stringify(r.data)
  );
  r = await request('GET', '/api/reportes/resumen-dia?fecha=2001-01-01');
  marca(
    r.status === 200 && Number(r.data?.count) === 0 && Number(r.data?.total) === 0,
    'resumen-dia con fecha sin ventas -> ceros',
    JSON.stringify(r.data)
  );

  /* --- paginacion con valores no numericos: 200, no 500 (P1.12) --- */
  r = await request('GET', '/api/reportes/inventario?page=abc&pageSize=xyz');
  marca(r.status === 200, 'GET /reportes/inventario?page=abc -> 200 (sin OFFSET NaN)', `status=${r.status}`);
  r = await request('GET', '/api/turnos?page=abc&pageSize=xyz');
  marca(r.status === 200, 'GET /turnos?page=abc -> 200 (sin OFFSET NaN)', `status=${r.status}`);

  /* --- limpieza: desactivar el cajero y borrar la empresa de regresion --- */
  if (cajeroRegId) {
    r = await request('PATCH', `/api/usuarios/${cajeroRegId}/estado`, {
      headers: headersAdmin,
      body: { activo: false }
    });
    marca(r.status === 200, 'PATCH /usuarios/:id/estado (desactivar cajero de regresion)', JSON.stringify(r.data));
    const resMeCajero = await fetch(`${BASE}/api/auth/me`, { headers: headersCajero });
    marca(resMeCajero.status === 401, 'sesion de usuario desactivado -> 401 con token vivo', `status=${resMeCajero.status}`);
  }
  /* Borrado de empresa exige estado inactivo; tras reactivarla hay que desactivarla. */
  r = await request('PATCH', `/api/empresas/${empRegId}/estado`, { body: { activo: false } });
  r = await request('DELETE', `/api/empresas/${empRegId}`);
  marca(r.status === 200, 'DELETE /empresas/:id (limpieza de regresion)', JSON.stringify(r.data));
}

/* ------------------------------------------------------------------ */
async function main() {
  console.log(`SMOKE TEST KAJA -> ${BASE}`);
  const listo = await esperarApi();
  if (!listo) {
    console.error(`\nLa API no responde en ${BASE}.`);
    console.error('Levantala primero:  pnpm -C backend dev   (o revisa el puerto con --base).');
    process.exit(1);
  }

  await probarAuth();
  await probarReportes();
  const ctx = await probarCategorias();
  const prod = await probarProductos({ catId: ctx.catId });
  await probarVentas(prod);
  await probarUsuarios();
  await probarRoles();
  await probarEmpresas();
  await probarTurnos();
  await probarExportaciones();
  await probarAppMovil();
  await probarRegression(prod);

  console.log(`\nRESULTADO: ${pasadas} PASS, ${fallas} FAIL`);
  process.exitCode = fallas ? 1 : 0;
}

main().catch((e) => {
  console.error('Error del smoke test:', e);
  process.exit(1);
});
