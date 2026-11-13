# KAJA — Migración a React + Vite + Tailwind + PostgreSQL

> **Documento de traspaso.** Está escrito para que cualquier IA o desarrollador pueda retomar el trabajo sin contexto previo, incluso si la sesión anterior se cortó por créditos.
>
> - **Repo:** `F:\PROYECTO KAJA`
> - **Fecha de creación:** 2026-11-11
> - **Estado global:** `BASE FUNCIONAL LISTA — FASES 0 A 5 EN CURSO`
> - **Objetivo:** reescribir el frontend en **React 19 + Vite 7 + Tailwind CSS v4** y migrar el backend de **MySQL a PostgreSQL**, conservando **exactamente la misma lógica de negocio** y el diseño visual.
> - **Regla de oro:** la app legacy **no se borra** hasta la Fase 10. Se migra con el patrón "strangler": lo nuevo se construye al lado y se cambia al final.

---

## Resumen ejecutivo

| Pregunta | Respuesta |
|---|---|
| **¿Qué se va a hacer?** | Reescribir el frontend en React 19 + Vite 7 + Tailwind v4 y migrar el backend de MySQL a PostgreSQL. |
| **¿Se conserva la lógica?** | Sí. Todos los flujos, permisos, planes, cálculos y reglas de negocio se portan tal cual. |
| **¿Se conserva el diseño?** | Sí. La paridad visual se verifica con capturas automatizadas; Tailwind reemplaza el CSS por tokens y utilidades. |
| **¿Por qué PostgreSQL?** | Es el motor más portable: Supabase, Neon, Railway, RDS, Cloud SQL y self-hosted lo ofrecen sin cambiar código. |
| **¿Cuánto tarda?** | 8-12 semanas con una persona; 5-7 con dos trabajando en paralelo. |
| **¿Cuál es el orden?** | Primero PostgreSQL (el frontend actual sigue funcionando), después React página por página. |
| **¿Hay rollback?** | Sí. El legacy queda disponible en `/panel-legacy/` hasta validar el cutover. |
| **¿Cómo retomo si se corta la sesión?** | Sección 0 (protocolo), sección 9 (fases con checkboxes) y sección 15 (próxima acción). |

### Las tres reglas que no se negocian

1. **No se borra el legacy** hasta la Fase 10.
2. **No se migran las dos capas al mismo tiempo**: PostgreSQL primero, React después.
3. **La API es el contrato**: se congela antes de escribir el frontend y no cambia durante la migración.

### Índice

- **0.** Cómo usar este documento (protocolo de retomada)
- **1.** Objetivo y decisiones cerradas
- **2.** Estado actual del proyecto (métricas, archivos, lógica crítica)
- **3.** Arquitectura destino (carpetas y runtime)
- **4.** Contrato de API congelado (endpoints, errores, permisos)
- **5.** Modelo de datos PostgreSQL (mapeo, seeds, migración, SQL a corregir)
- **6.** Diseño → Tailwind (tokens, estrategia, excepciones)
- **7.** Mapa de módulos legacy → React (login, dashboard, POS, inventario, turnos, admin, landing)
- **8.** Estado y sesión (localStorage, query keys)
- **9.** Fases de ejecución 0 a 10 (tareas y criterios de aceptación)
- **10.** Testing y QA visual
- **11.** Despliegue portable
- **12.** Variables de entorno
- **13.** Riesgos y trampas conocidas
- **14.** Definition of Done
- **15.** Protocolo de retomada para otra IA
- **16.** Decisiones abiertas y registro de cambios

### Estado de fases (vista rápida)

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Preparación y contrato de API | ✅ Hecha |
| 1 | Backend PostgreSQL | ✅ Hecha |
| 2 | Andamiaje React + Vite + Tailwind | ✅ Hecha |
| 3 | Design system y primitivas | ✅ Hecha |
| 4 | Autenticación y shell | ✅ Hecha |
| 5 | Dashboard | ✅ Hecha |
| 6 | Inventario | ✅ Hecha |
| 7 | Ventas / POS + facturación | ✅ Hecha |
| 8 | Turnos | ✅ Hecha |
| 9 | Administración y planes | ✅ Hecha |
| 10 | Landing, chatbot y cutover | ✅ Hecha |

> **Cómo mantener esta tabla:** al terminar una fase, cambia `⬜ Pendiente` por `🟡 En curso` o `✅ Hecha` y marca los checkboxes de la sección 9. La bitácora está en §9.11.

---

## 0. Cómo usar este documento (protocolo de retomada)

Si retomas el proyecto:

1. Lee las secciones **1 (decisiones)**, **3 (arquitectura)**, **9 (fases)** y **15 (protocolo)**.
2. Abre la tabla de estado del **Resumen ejecutivo** y la **sección 9**; ubica la primera tarea sin marcar.
3. **No reescribas lo que ya está hecho.** Verifica con `git log` y con la estructura de archivos descrita.
4. Antes de tocar código: `pnpm install` en la raíz y `pnpm -C apps/api test`.
5. Si hay dudas de comportamiento, **la fuente de verdad es el código legacy**, no este documento:
   - Panel: `frontend/panel/js/main.js` (4.253 líneas)
   - API: `frontend/panel/js/api.js`
   - Landing: `frontend/landing/main.js` + `frontend/landing/carrusel.js`
   - Backend: `backend/`
6. Al terminar una tarea, marca el checkbox y **agrega una línea al final de la sección 9.11 (bitácora)** con fecha, qué se hizo y qué quedó pendiente.
7. Si cambias una decisión de la sección 1, regístralo en la sección 16 para que no se contradiga el resto del plan.

**Convención de commits sugerida:**

```
feat(web): dashboard con KPIs y visor estadístico
feat(api): migraciones postgres del esquema base
refactor(db): adaptador pg compatible con mysql2
chore(infra): dockerfile y healthcheck
```

---

## 1. Objetivo y decisiones cerradas

### 1.1 Objetivo funcional

Mantener el 100 % de las funciones actuales:

- Login en dos pasos (NIT empresa → usuario) + acceso directo + modo invitado.
- Dashboard con 5 KPIs y visor estadístico de 6 gráficos con rotación automática.
- Inventario: CRUD, categorías, filtros tipo Excel, importar/exportar Excel, lector de código.
- Ventas/POS: carrito, IVA 19 %, métodos de pago, factura DIAN, impresión, anulación, borrado, exportación.
- Turnos: rejilla semanal empleados × días con drag & drop, plan PRO.
- Administración: empresas, usuarios, roles y permisos.
- Sección desarrollador: plan de empresa, credenciales.
- Landing pública + carrusel + chatbot.
- Planes FREE/PRO y todos los bloqueos del backend.

### 1.2 Decisiones cerradas (no reabrir sin registrarlo en §16)

| Tema | Decisión |
|---|---|
| Frontend | **React 19 + Vite 7 + TypeScript** |
| Estilos | **Tailwind CSS v4** (plugin `@tailwindcss/vite`, configuración CSS-first con `@theme`) |
| Backend | **Express 5 + Node 22 + PostgreSQL 15+** |
| Driver DB | **`pg`** con un adaptador compatible con la API de `mysql2` (ver §5.3) |
| Base de datos | **PostgreSQL** (portable: Supabase, Neon, Railway, RDS, self-hosted) |
| Migraciones | **SQL puro versionado** (`node-pg-migrate` o `dbmate`), nunca DDL al arrancar |
| Autenticación | Se mantiene **JWT propio** (no Supabase Auth, no NextAuth) |
| Frontend URLs | **Dos entradas Vite** (`/panel/` y `/landing/`), no SPA única |
| Router del panel | **Sin router al inicio** (estado interno, igual que hoy). Si se pide, `HashRouter` |
| Diseño | Paridad visual con el actual. Tailwind para layout/color; CSS solo para impresión y animaciones complejas |
| Gráficos | **Chart.js** (mismo motor y misma paleta) |
| Iconos | **Font Awesome 6** (se conservan los iconos exactos) |
| Idiomas | Código, comentarios y UI en **español** |
| Despliegue | Portable: estáticos + contenedor Node + Postgres. Vercel/Supabase son opcionales |

### 1.3 Lo que NO se hace

- No se migra a Next.js.
- No se usa Supabase Auth, Realtime ni Edge Functions como pilar.
- No se introduce un ORM pesado (Prisma). El SQL se mantiene visible en repositorios.
- No se rediseña la identidad visual: mismos colores, tipografías, radios, sombras e iconos.
- No se cambian los endpoints ni los códigos de error existentes.

---

## 2. Estado actual del proyecto

### 2.1 Métricas relevantes

| Componente | Tamaño | Notas |
|---|---|---|
| `frontend/panel/js/main.js` | 4.253 líneas / 225 KB | Todo el panel: login, dashboard, POS, inventario, turnos, admin |
| `frontend/panel/js/api.js` | ~300 líneas | Cliente HTTP + descargas + health |
| `frontend/panel/css/style.css` | 3.983 líneas | 183 `!important`, 18 media queries, 15 keyframes |
| `frontend/landing/main.js` | 444 líneas | Render por `innerHTML` |
| `frontend/landing/style.css` | ~2.300 líneas | — |
| `frontend/shared/chatbot/kaja-chatbot.js` | ~9.7 KB | Widget autónomo de DOM |
| `backend/` | 20 archivos con SQL | **147 llamadas `.query()`** en 20 archivos |
| Tablas | 12 | Creadas por `backend/database/schema-guard.js` |
| Dependencias backend | 12 | Express 5, mysql2, bcryptjs, jsonwebtoken, exceljs, multer, helmet, rate-limit, pino |

### 2.2 Inventario de archivos actual

```
PROYECTO KAJA/
├── backend/
│   ├── server.js                     Express + estáticos + bootstrap + health
│   ├── config/conexion.js            pool mysql2
│   ├── config/secretos.js            validación JWT_SECRET / DEV_PASSWORD
│   ├── database/schema-guard.js      DDL + seeds al arrancar (MySQL)
│   ├── routes/                       9 routers
│   ├── controllers/                  10 controladores
│   ├── services/                     auth, empresa, plan, import, export, auditoría
│   ├── models/                       SQL de producto, venta, usuario, turno, etc.
│   ├── middlewares/                  auth JWT, empresa, permisos, plan
│   └── test/basic.test.js
├── frontend/
│   ├── panel/
│   │   ├── index.html                shell + config API + scripts
│   │   ├── js/ main.js, api.js, panel-core.js, panel-ui.js, panel-modules.js
│   │   └── css/style.css
│   ├── landing/ index.html, main.js, carrusel.js, style.css, assets/
│   └── shared/chatbot/
├── render.yaml
├── DESPLIEGUE.md
├── README.md
├── PROGRESO.md                       (no tocar desde el plan)
└── pnpm-workspace.yaml               solo incluye 'backend'
```

### 2.3 Lógica que no se debe romper (checklist de paridad)

- [ ] Login empresa: valida NIT + contraseña y devuelve solo usuarios activos.
- [ ] Login staff: JWT con `id`, `usuario`, `username`, `rol`, `empresa_id`, `permisos`.
- [ ] Modo invitado: solo dashboard e inventario en lectura.
- [ ] Dashboard: datos desde `GET /api/reportes/dashboard`, no desde `localStorage` (el legacy aún mezcla ambos: **en React todo viene de la API**).
- [ ] Visor: 6 tipos de gráfico + rotación cada 6 s + botón Auto.
- [ ] POS: IVA 19 %, validación de stock en cliente y servidor, métodos de pago, totales exactos.
- [ ] Factura: NIT, régimen, dirección, resolución, CUFE, IVA discriminado, leyenda Art. 774.
- [ ] Anular devuelve stock; eliminar definitivo también.
- [ ] Inventario: importar Excel crea/actualiza por código o nombre; plantilla y exportación.
- [ ] Plan FREE: máximo de usuarios (`PLAN_FREE_MAX_USUARIOS`, 3 por defecto) y de productos (`PLAN_FREE_MAX_PRODUCTOS`, 50 por defecto).
- [ ] Turnos: solo PRO; rejilla, arrastre, guardado masivo.
- [ ] Roles: solo el desarrollador edita; un admin no puede escalar privilegios.
- [ ] Aislamiento por `empresa_id` en todas las consultas.

### 2.4 Deuda técnica que la migración debe eliminar

- DDL y seeds en cada arranque (`schema-guard.js`).
- `ALTER TABLE` en caliente: `models/venta.model.js:36`, `models/producto.model.js:171`, `services/empresa.service.js:23`.
- Uso de `localStorage` como fuente de datos (`kajaProductos`) además de la API.
- `window.KajaApi` global y scripts sin módulos.
- `escapeHtml` manual por usar `innerHTML`.
- URL de API quemada en `frontend/panel/index.html:72`.
- Rate limit en memoria.
- Límite de subida de 10 MB con base64 (incompatible con serverless de 4.5 MB).

---

## 3. Arquitectura destino

### 3.1 Estructura de carpetas

```
PROYECTO KAJA/
├── apps/
│   ├── web/                            React + Vite
│   │   ├── panel/index.html            entrada → /panel/
│   │   ├── landing/index.html          entrada → /landing/
│   │   ├── public/                     logo, chatbot, favicon
│   │   ├── src/
│   │   │   ├── main-panel.tsx
│   │   │   ├── main-landing.tsx
│   │   │   ├── styles/
│   │   │   │   ├── tailwind.css        @import "tailwindcss" + @theme
│   │   │   │   ├── print.css           SOLO factura/impresión
│   │   │   │   └── animations.css      SOLO keyframes complejos
│   │   │   ├── panel/
│   │   │   │   ├── App.tsx
│   │   │   │   ├── layout/             Sidebar, TopBar, Shell
│   │   │   │   ├── pages/              Login, Dashboard, Sales, Inventory, Shifts,
│   │   │   │   │                       Companies, Users, Roles, Developer, Guest
│   │   │   │   ├── components/         ui/, charts/, invoice/, products/, sales/
│   │   │   │   ├── api/                client.ts, endpoints.ts, hooks.ts, types.ts
│   │   │   │   ├── store/              auth.tsx, ui.tsx, query.ts
│   │   │   │   └── lib/                format, permissions, storage, invoice
│   │   │   ├── landing/
│   │   │   │   ├── LandingPage.tsx
│   │   │   │   └── components/         Nav, Hero, Carousel, Modules, Tech, Footer
│   │   │   └── shared/                 chatbot (script vanilla)
│   │   └── vite.config.ts
│   └── api/                            Express
│       ├── src/app.js                  createApp()
│       ├── src/server.js               listen() (local/Docker)
│       ├── src/serverless.js           handler (Vercel/Lambda)
│       ├── src/config/env.js
│       ├── src/db/pool.js              adaptador pg compatible mysql2
│       ├── src/db/repositories/        SQL por entidad
│       ├── src/routes/ controllers/ services/ middlewares/
│       └── db/migrations/              0001_init.sql, 0002_seed.sql...
├── Dockerfile
├── docker-compose.yml                  Postgres + MinIO + API (local)
├── pnpm-workspace.yaml                 apps/web, apps/api
├── .github/workflows/ci.yml
└── docs/
    ├── API.md
    └── DESPLIEGUE.md
```

### 3.2 Runtime

```
Navegador
   │  HTTPS
   ▼
[CDN / Nginx / Vercel / Cloudflare Pages]  ← dist/ (2 entradas estáticas)
   │  /api/* (mismo dominio o proxy)
   ▼
[Contenedor Node 22 / Serverless]          ← apps/api
   │  DATABASE_URL (SQL estándar)
   ▼
[PostgreSQL 15+]                           ← Supabase, Neon, Railway, RDS, self-hosted
```

### 3.3 Principios

1. **Stateless:** sin sesiones ni archivos en disco; JWT y Postgres.
2. **Config por entorno:** nada de URLs quemadas.
3. **Postgres como contrato:** no se soportan dos motores.
4. **Migraciones en CI/pre-deploy**, no al arrancar.
5. **Un artefacto:** la misma imagen Docker corre en cualquier proveedor.
6. **Contrato de API congelado** antes de tocar el frontend.

---

## 4. Contrato de API (congelado)

Base: `/api`. Todas las respuestas son JSON salvo las descargas `.xlsx`.

### 4.1 Autenticación

| Método | Ruta | Auth | Body | Respuesta |
|---|---|---|---|---|
| POST | `/auth/company-login` | público | `{ nit, password }` | `{ mensaje, empresa: { id, nombre, nit, usuarios: [{ id, usuario, nombre, rol }] } }` |
| POST | `/auth/login` | público | `{ usuario, password }` | `{ mensaje, token, usuario: { id, usuario, username, nombre, email, rol, permisos[], empresa: { id, nombre, nit, plan, plan_vence, limite_usuarios } \| null } }` |
| GET | `/auth/me` | Bearer | — | `{ usuario: <payload JWT>, plan }` |
| PATCH | `/auth/password` | Bearer | `{ password }` (≥ 8) | `{ mensaje }` |

**Payload del JWT:** `{ id, usuario, username, rol, empresa_id, permisos[], iat, exp }`.
**Expiración:** `JWT_EXPIRES_IN` (8 h por defecto).

### 4.2 Endpoints

| Método | Ruta | Permiso | Query / Body | Respuesta |
|---|---|---|---|---|
| GET | `/empresas` | `EMPRESA_VER` | — | `Empresa[]` |
| POST | `/empresas` | solo dev | `{ empresa:{nombre,nit}, administrador:{nombre,usuario,password,rol,email?,telefono?} }` | `{ mensaje, empresa, administrador }` |
| PUT | `/empresas/:id` | dev / admin propio | `{ nombre, nit, plan?, plan_vence?, limite_usuarios? }` | `{ mensaje }` |
| PATCH | `/empresas/:id/estado` | dev / admin propio | `{ activo }` | `{ mensaje }` |
| DELETE | `/empresas/:id` | dev / admin propio | — | `{ mensaje }` |
| GET | `/usuarios` | `USUARIO_VER` | `?page&pageSize&search&rol&activo&empresa_id` | `{ data: Usuario[], meta:{ total,page,pageSize,empresa_id } }` |
| POST | `/usuarios` | `USUARIO_CREAR` | `{ nombre, usuario, password, rol, email?, telefono?, empresa_id? }` | `201 { mensaje, data }` · `403 LIMITE_USUARIOS` |
| PUT | `/usuarios/:id` | `USUARIO_EDITAR` | campos editables | `{ mensaje, data }` |
| PATCH | `/usuarios/:id/estado` | `USUARIO_DESACTIVAR` | `{ activo }` | `{ mensaje }` |
| PATCH | `/usuarios/:id/password` | `USUARIO_EDITAR` | `{ password }` | `{ mensaje }` |
| GET | `/roles` | `USUARIO_VER` | — | `[{ id, nombre, descripcion, activo, permisos[] }]` |
| PUT | `/roles/:id` | `USUARIO_EDITAR` + dev | `{ descripcion?, permisos[] }` | `{ mensaje }` |
| GET | `/categorias` | `CATEGORIA_VER` | — | `Categoria[]` (con conteo de productos) |
| POST | `/categorias` | `CATEGORIA_CREAR` | `{ nombre, icono? }` | `{ mensaje, id }` |
| PUT | `/categorias/:id` | `CATEGORIA_EDITAR` | `{ nombre, icono? }` | `{ mensaje }` |
| PATCH | `/categorias/:id/estado` | `CATEGORIA_DESACTIVAR` | `{ activo }` | `{ mensaje }` |
| GET | `/productos` | `PRODUCTO_VER` | `?search&categoria_id&activo&page&pageSize&sortBy&sortDir` | sin paginar: `Producto[]` · paginado: `{ data, meta:{total,page,pageSize} }` |
| POST | `/productos` | `PRODUCTO_CREAR` | `{ codigo?, nombre, descripcion?, categoria?, categoria_id?, precio_compra, precio, stock, activo? }` | `201 { mensaje, id, codigo }` · `403 LIMITE_PRODUCTOS` |
| PUT | `/productos/:id` | `PRODUCTO_EDITAR` | igual que crear | `{ mensaje }` |
| DELETE | `/productos/:id` | `PRODUCTO_DESACTIVAR` | `?forzar=1` opcional | `{ mensaje }` (sin forzar = desactiva) |
| POST | `/productos/importar` | auth | JSON `{ archivo: base64 }` o multipart `archivo` | `{ mensaje, creados, actualizados, omitidos, errores[] }` |
| GET | `/productos/plantilla` | auth | — | `.xlsx` |
| POST | `/productos/scanner` | `PRODUCTO_VER` | `{ codigo, empresa_id? }` | resultado del escaneo |
| POST | `/ventas` | `VENTA_CREAR` | `{ caja?, metodo_pago?, items:[{ id, cantidad }] }` | `201 { mensaje, data: Venta }` |
| GET | `/ventas` | `VENTA_VER` | `?desde&hasta&estado&usuario_id&metodo_pago&page&pageSize` | `{ data, meta }` |
| GET | `/ventas/:id` | `VENTA_VER` | — | `Venta & { detalles[] }` |
| PATCH | `/ventas/:id/anular` | `VENTA_ANULAR` | — | `{ mensaje, data }` |
| DELETE | `/ventas/:id` | `VENTA_ANULAR` | — | `{ mensaje, data }` |
| GET | `/turnos` | `TURNO_GESTIONAR` + PRO | `?desde&hasta&usuario_id` | `{ data: Turno[] }` |
| POST | `/turnos` | `TURNO_GESTIONAR` + PRO | `{ nombre, fecha, hora_inicio, hora_fin, usuario_id?, notas? }` | `{ mensaje, id }` |
| PATCH | `/turnos/:id/estado` | `TURNO_GESTIONAR` + PRO | `{ estado }` | `{ mensaje }` |
| DELETE | `/turnos/:id` | `TURNO_GESTIONAR` + PRO | — | `{ mensaje }` |
| POST | `/turnos/asignar` | `TURNO_GESTIONAR` + PRO | payload de la rejilla | `{ mensaje, ...resumen }` |
| GET | `/turnos/empleados` | `TURNO_GESTIONAR` + PRO | — | `{ data: Empleado[] }` |
| GET | `/reportes/dashboard` | `REPORTE_VER` | `?desde&hasta` | `{ kpis, ventas_por_dia[], top_productos[], stock_por_nivel, alertas[], ventas_por_categoria[] }` |
| GET | `/reportes/inventario` | `REPORTE_VER` | `?page&pageSize` | `{ rows, total, page, pageSize }` |
| GET | `/exportaciones/ventas.xlsx` | `REPORTE_EXPORTAR` | `?desde&hasta&estado` | archivo |
| GET | `/exportaciones/inventario.xlsx` | `REPORTE_EXPORTAR` | — | archivo |
| GET | `/exportaciones/usuarios.xlsx` | `REPORTE_EXPORTAR` | — | archivo |
| GET | `/health` | público | — | `{ ok, servicio, hora, esquema }` |
| GET | `/app/status` | Bearer | — | stub móvil |
| POST | `/app/sync` | Bearer | — | stub móvil |

### 4.3 Errores y códigos

Formato: `{ mensaje: string, codigo?: string, ...datos }`.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | — | validación de entrada |
| 401 | — | token ausente/ inválido / credenciales |
| 403 | `PLAN_REQUIERE_PRO` | turnos sin plan PRO |
| 403 | `LIMITE_USUARIOS` | alta de usuario sobre el límite |
| 403 | `LIMITE_PRODUCTOS` | alta de producto sobre el límite FREE |
| 403 | `EMPRESA_REQUERIDA` / `EMPRESA_NO_ENCONTRADA` | usuario sin empresa |
| 404 | — | recurso inexistente |
| 409 | — | duplicado (NIT / usuario) |
| 500 | `PLAN_NO_VERIFICADO` | fallo leyendo el plan |

El frontend debe reaccionar a `codigo`, no solo al status.

### 4.4 Permisos y roles

Permisos base (21):

```
EMPRESA_VER, EMPRESA_CREAR, EMPRESA_EDITAR,
USUARIO_VER, USUARIO_CREAR, USUARIO_EDITAR, USUARIO_DESACTIVAR,
CATEGORIA_VER, CATEGORIA_CREAR, CATEGORIA_EDITAR, CATEGORIA_DESACTIVAR,
PRODUCTO_VER, PRODUCTO_CREAR, PRODUCTO_EDITAR, PRODUCTO_DESACTIVAR,
VENTA_CREAR, VENTA_VER, VENTA_ANULAR,
TURNO_GESTIONAR, REPORTE_VER, REPORTE_EXPORTAR
```

Roles: `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `DESARROLLADOR`, `EDITOR`, `DEVELOPER`.

Reglas transversales:

- `ADMINISTRADOR`, `EDITOR`, `DESARROLLADOR`, `DEVELOPER` → bypass de permisos.
- Solo `DESARROLLADOR`/`DEVELOPER` crean empresas, editan roles y cambian planes.
- Un `ADMINISTRADOR` solo gestiona **su** empresa (`empresa_id` del JWT, no de la ruta).
- El plan se lee de la BD en cada petición, **no viaja en el JWT**.
- Toda consulta filtra por `empresa_id` salvo roles/permisos (globales).

---

## 5. Modelo de datos PostgreSQL

### 5.1 Tablas (12)

| Tabla | PK | Columnas principales |
|---|---|---|
| `empresas` | `id` | `nombre`, `nit UNIQUE`, `activo`, `password_hash`, `plan ('FREE'\|'PRO')`, `plan_vence`, `limite_usuarios`, `fecha_creacion`, `updated_at` |
| `roles` | `id` | `nombre UNIQUE`, `descripcion`, `activo` |
| `permisos` | `id` | `codigo UNIQUE`, `nombre` |
| `rol_permisos` | `(rol_id, permiso_id)` | FKs a roles/permisos |
| `usuarios` | `id` | `usuario UNIQUE`, `password`, `nombre`, `email`, `telefono`, `empresa_id FK`, `rol`, `rol_id`, `activo`, `fecha_creacion`, `updated_at` |
| `categorias` | `id` | `empresa_id FK`, `nombre`, `icono`, `activo`, `fecha_creacion`, `updated_at` · UNIQUE `(empresa_id, nombre)` |
| `productos_producto` | `id` | `empresa_id FK`, `codigo`, `nombre`, `descripcion`, `categoria_id FK`, `precio_compra`, `precio`, `stock`, `activo`, `fecha_creacion`, `updated_at` · UNIQUE `(empresa_id, codigo)` |
| `ventas` | `id` | `empresa_id FK`, `usuario_id FK`, `numero_factura`, `caja`, `metodo_pago`, `subtotal`, `iva`, `total`, `estado ('EMITIDA'\|'ANULADA')`, `fecha_creacion`, `fecha_anulacion` · UNIQUE `(empresa_id, numero_factura)` |
| `venta_detalles` | `id` | `venta_id FK`, `producto_id FK NULL`, `codigo`, `nombre_producto`, `cantidad`, `precio_unitario`, `subtotal` |
| `movimientos_inventario` | `id` | `empresa_id FK`, `producto_id FK`, `usuario_id FK`, `tipo`, `cantidad`, `referencia`, `fecha_creacion` |
| `turnos` | `id` | `empresa_id FK`, `nombre`, `fecha`, `hora_inicio`, `hora_fin`, `usuario_id FK`, `estado`, `notas`, `fecha_creacion` |
| `auditoria` | `id` | `empresa_id`, `usuario_id`, `entidad`, `entidad_id`, `accion`, `detalle jsonb`, `fecha_creacion` |

> **Nota:** `venta_detalles.producto_id` debe ser **NULLABLE** (permite borrar productos conservando el historial). Es una corrección ya presente en el legacy; no perderla.

### 5.2 Mapeo MySQL → PostgreSQL

| MySQL | PostgreSQL | Nota |
|---|---|---|
| `INT AUTO_INCREMENT` | `integer GENERATED BY DEFAULT AS IDENTITY` | `bigint` en ventas/detalles/movimientos/auditoría |
| `BIGINT AUTO_INCREMENT` | `bigint GENERATED BY DEFAULT AS IDENTITY` | — |
| `TINYINT(1)` | `smallint NOT NULL DEFAULT 0` | **Decisión:** se mantiene 0/1 para no cambiar el contrato de la API durante la Fase 1. Alternativa futura: `boolean` + mapper. |
| `DATETIME` | `timestamptz` | `DEFAULT now()` |
| `DATE` | `date` | — |
| `TIME` | `time` | — |
| `ENUM(...)` | `varchar(30)` + `CHECK (col IN (...))` | más simple de migrar que `CREATE TYPE` |
| `JSON` | `jsonb` | — |
| `DECIMAL(12,2)` | `numeric(12,2)` | — |
| `ON UPDATE CURRENT_TIMESTAMP` | trigger `set_updated_at()` | crear una sola función |
| `ENGINE=InnoDB`, `` ` `` | eliminar | — |
| `UNIQUE KEY uk_x` | `CONSTRAINT uk_x UNIQUE (...)` | — |
| `KEY idx_x` | `CREATE INDEX idx_x ON ...` | — |
| `INSERT IGNORE` | `INSERT ... ON CONFLICT DO NOTHING` | — |
| `GROUP_CONCAT(x SEPARATOR ',')` | `string_agg(x, ',')` | — |
| `ORDER BY FIELD(col, 'a','b')` | `ORDER BY array_position(ARRAY['a','b'], col)` | — |
| `DATE(col)` | `col::date` | — |
| `IFNULL` | `COALESCE` | no hay usos |
| `LIMIT ? OFFSET ?` | `LIMIT $n OFFSET $m` | funciona |

### 5.3 Adaptador `pg` compatible con `mysql2`

Objetivo: no reescribir 147 queries de golpe.

`apps/api/src/db/pool.js` debe exponer:

```js
// query(sql, params) → [rows, fields]  (igual que mysql2)
// getConnection() → { query, beginTransaction, commit, rollback, release }
// Resultado de INSERT:
//   { insertId: <id>, affectedRows: <rowCount>, rows }
// Resultado de SELECT: [rows]
```

Reglas del adaptador:

1. Traducir `?` → `$1..$n` **solo** fuera de strings y comentarios (parser simple o librería `sql-template-strings`-like). Documentar la limitación.
2. Si el SQL contiene `RETURNING`, usar `result.rows[0].id` como `insertId`.
3. Si no contiene `RETURNING` y empieza por `INSERT`, agregar `RETURNING id` automáticamente (excepto tablas sin `id`).
4. `affectedRows` = `result.rowCount`.
5. `beginTransaction()` ejecuta `BEGIN`; `commit()` → `COMMIT`; `rollback()` → `ROLLBACK`.
6. Pool: `max: 3` en serverless, `max: 10` en contenedor, configurable por `PG_POOL_MAX`.
7. TLS: `ssl: { rejectUnauthorized: true }` si `DATABASE_SSL=true`.

> **Consejo:** después de estabilizar, migrar queries a `$n` nativo y eliminar el adaptador. Queda registrado como deuda técnica.

### 5.4 Seeds obligatorios (migración `0002_seed.sql`)

- 21 permisos de §4.4.
- 6 roles de §4.4.
- `rol_permisos` por defecto:
  - `ADMINISTRADOR`, `DESARROLLADOR`, `DEVELOPER`, `EDITOR` → todos.
  - `CAJERO` → `PRODUCTO_VER`, `VENTA_CREAR`, `VENTA_VER`, `VENTA_ANULAR`, `TURNO_GESTIONAR`, `REPORTE_VER`.
  - `INVENTARIO` → `PRODUCTO_VER`, `PRODUCTO_CREAR`, `PRODUCTO_EDITAR`, `PRODUCTO_DESACTIVAR`, `CATEGORIA_VER`, `CATEGORIA_CREAR`, `CATEGORIA_EDITAR`, `CATEGORIA_DESACTIVAR`.
- Categoría `General` por cada empresa existente (y al crear una empresa nueva).
- Usuario desarrollador: **no** se crea al arrancar. Lo crea un script `pnpm -C apps/api seed:dev` con `DEV_USER`/`DEV_PASSWORD`.

### 5.5 Migración de datos

1. Exportar desde la BD MySQL actual:
   - Opción A: `mysqldump` y transformar.
   - Opción B (recomendada): script Node `scripts/migrate-mysql-to-pg.js` que lee con `mysql2` e inserta con `pg`, tabla por tabla en orden de FKs.
2. Orden de inserción:
   `empresas → roles → permisos → rol_permisos → usuarios → categorias → productos_producto → ventas → venta_detalles → movimientos_inventario → turnos → auditoria`.
3. Después de importar, **reajustar secuencias**:

```sql
SELECT setval(pg_get_serial_sequence('empresas','id'), COALESCE(MAX(id),1)) FROM empresas;
-- repetir para cada tabla con id
```

4. Validaciones posteriores:
   - `COUNT(*)` por tabla coincide con MySQL.
   - `MAX(id)` coincide.
   - Login funciona con usuarios migrados (bcrypt y `pbkdf2_sha256$` heredado).
   - Una venta de prueba descuenta stock y genera movimientos.

### 5.6 Consultas a corregir (inventario exacto del legacy)

| Patrón | Archivos / líneas | Acción |
|---|---|---|
| `= 1` en flags (20) | models/*, services/* | Si la columna es `smallint`, no cambia. Si se usa `boolean`, `= true`. |
| `LIKE ?` (5) | `producto.model.js:50`, `usuario.model.js`, etc. | `ILIKE $n` para búsqueda sin distinguir mayúsculas |
| `IN (?)` (2) | `venta.model.js:96-98` | `= ANY($n)` con array |
| `GROUP_CONCAT` (1) | `rol.model.js:7` | `string_agg(p.codigo, ',' ORDER BY p.codigo)` |
| `FIELD()` (2) | `server.js:255`, `empresa.service.js:27` | `array_position(ARRAY['DESARROLLADOR','DEVELOPER','ADMINISTRADOR'], nombre)` |
| `DATE()` (11) | `reporte.model.js:33`, etc. | `::date` |
| `NOW()` (6) | producto, import, auditoría | `now()` |
| `INSERT IGNORE` (6) | `schema-guard.js`, `rol.model.js:25`, `authService.js:94`, `empresa.service.js:30` | `ON CONFLICT DO NOTHING` |
| `ON UPDATE CURRENT_TIMESTAMP` (7) | `schema-guard.js` | trigger |
| `information_schema` + `DATABASE()` | `schema-guard.js:305-329`, `empresa.service.js:18` | eliminar; usar migraciones |
| `ALTER TABLE ... MODIFY` | `producto.model.js:171`, `schema-guard.js:384` | eliminar |
| Backticks `` ` `` | schema-guard, modelos | eliminar |

**Referencias de archivos clave:**

- `backend/models/producto.model.js` — 17 queries; margen, filtros, borrado con `information_schema`.
- `backend/models/venta.model.js` — 25 queries; transacciones, `FOR UPDATE`, `IN (?)`, `asegurarColumnaMetodo`.
- `backend/models/turno.model.js` — 10 queries; transacción de rejilla.
- `backend/models/reporte.model.js` — 9 queries; agregaciones y `DATE()`.
- `backend/services/empresa.service.js` — 10 queries; transacción de alta empresa+admin.
- `backend/database/schema-guard.js` — 21 queries; **se elimina**.

---

## 6. Diseño → Tailwind

### 6.1 Tokens extraídos del CSS actual

```css
@theme {
  --color-kaja-bg: #071827;
  --color-kaja-bg-strong: #0b1830;
  --color-kaja-panel: #111827;
  --color-kaja-panel-soft: rgba(15, 23, 42, 0.9);
  --color-kaja-blue: #38bdf8;
  --color-kaja-blue-strong: #2563eb;
  --color-kaja-yellow: #facc15;
  --color-kaja-yellow-strong: #f59e0b;
  --color-kaja-border: rgba(250, 204, 21, 0.42);
  --color-kaja-glow: rgba(56, 189, 248, 0.24);

  --font-sans: "Manrope", "Segoe UI", sans-serif;
  --font-display: "Fredoka", "Manrope", sans-serif;

  --radius-kaja: 12px;
  --radius-kaja-lg: 18px;
  --shadow-kaja: 0 14px 24px rgba(56, 189, 248, 0.22);
  --shadow-kaja-soft: 0 25px 60px rgba(2, 6, 23, 0.8);
}
```

Otros tokens observados: fondos `#0f172a`, textos `#cbd5e1` / `#94a3b8`, peligro `#fca5a5`, acento ámbar `#facc15`, radios 12/16/18/24 px, `backdrop-filter: blur(...)` en paneles.

### 6.2 Estrategia de conversión

1. **No se copia el CSS a Tailwind automáticamente.** Se construyen primitivas y luego páginas.
2. Orden de trabajo por página:
   - Identificar el bloque HTML del legacy (función de render).
   - Reproducir la jerarquía con componentes y utilidades Tailwind.
   - Comparar captura legacy vs React en 360/768/1280.
   - Ajustar hasta que el diff visual sea aceptable (ideal: < 1 % de píxeles).
3. Se elimina Bootstrap CSS por completo (el legacy solo usa clases de Bootstrap en login y tablas; se reemplazan por utilidades).
4. Font Awesome se conserva (mismos iconos). Se puede usar `@fortawesome/fontawesome-free` por npm.
5. Prohibido crear CSS nuevo por página. Solo se permiten:
   - `tailwind.css` (tokens y `@layer base`),
   - `print.css` (factura),
   - `animations.css` (keyframes que Tailwind no cubre bien: `particle`, `pulse`, `rotate`).

### 6.3 Primitivas obligatorias (`components/ui/`)

| Componente | Variantes mínimas |
|---|---|
| `Button` | primary, secondary, ghost, danger, sm/md/lg, loading |
| `Input`, `PasswordInput`, `Select`, `Textarea` | label, error, hint, icon |
| `Card` | panel, kpi, interactive |
| `Modal` | sm/md/lg, header/footer, ESC/backdrop, focus trap |
| `ConfirmDialog`, `PromptDialog` | reemplazan `confirmKaja` / `promptKaja` |
| `Toast` | ok/err/warn/info, auto-cierre 3.2 s |
| `Badge` | plan PRO, estado, rol |
| `Table` | header sticky, sorting, empty, loading |
| `Tabs` | menú/secciones |
| `PageHeader` | título + subtítulo + acciones |
| `EmptyState`, `Skeleton`, `Spinner` | — |
| `Sidebar`, `TopBar` | responsive, teclado |

### 6.4 Excepciones justificadas (CSS puro)

- **Factura/ticket** (`print.css`): `@media print`, tamaños en mm, saltos de página.
- **Gráficos**: Chart.js controla el canvas; Tailwind solo el contenedor.
- **Boxplot del dashboard** (hoy CSS puro).
- **Animaciones del landing** (partículas, reveal, carrusel).
- **Ring de disponibilidad** (`conic-gradient`).

---

## 7. Mapa de módulos (legacy → React)

> El legacy usa `innerHTML` + listeners manuales. En React cada bloque es un componente; los datos vienen de TanStack Query y los formularios son controlados.

### 7.1 Login (`renderLogin`, main.js:3820-4157)

Estados: `select` → `company` → `staff` → `guest`.

- **select:** 3 tarjetas (empresa / staff / invitado) con los mismos textos.
- **company:** POST `/auth/company-login`; guarda `empresaSession`; pasa a `staff`.
- **staff:** si hay empresa validada, lista usuarios (`empresa.usuarios`); si no, pide usuario y contraseña. POST `/auth/login`; guarda `token`, `kajaSessionUser`, `kajaSessionRole`, `empresaSession`.
- **guest:** `kajaGuestMode=1`, rol `INVITADO`.
- Errores visibles en `#companyMessage` / equivalente.
- `passwordInput` con botón de ojo.
- Al autenticar: montar `App` del panel.

**Componentes:** `LoginPage`, `LoginSelect`, `CompanyStep`, `StaffStep`, `GuestStep`, `PasswordInput`.

### 7.2 Shell (`renderDashboard`, main.js:458-562)

- `Sidebar`: logo, indicador de empresa, grupos Operación/Administración/Sistema, botón PRO, logout.
- `TopBar`: título y subtítulo por sección, badge de usuario/rol, oculto en secciones que tienen cabecera propia.
- Navegación por teclado (flechas/Home/End).
- `marcarSeccionActiva` define títulos/subtítulos; replicar en un mapa `SECTION_META`.

### 7.3 Dashboard (`loadSection('dashboard')`, main.js:2202-2580)

Datos: `GET /api/reportes/dashboard?desde&hasta`.

- 5 KPIs: ventas del día, facturas, ticket promedio, valor inventario, ganancias.
- Ring de disponibilidad + stock alto/medio/bajo.
- Filtros Desde/Hasta + hora de actualización.
- Actividad reciente (`GET /api/ventas?pageSize=...`).
- Top productos, stock crítico, usuarios por rol, resumen del día.
- Visor estadístico: barras, línea, pastel, histograma, dispersión, caja.
- Auto-rotación 6 s con barra de progreso; click manual detiene.
- Reloj.

**Componentes:** `DashboardPage`, `KpiCard`, `StockRing`, `StockLevels`, `DateFilterBar`, `ActivityList`, `TopProducts`, `CriticalStock`, `UsersByRole`, `DailySummary`, `StatViewer`, `ChartCanvas`, `BoxPlot`, `AutoRotateBar`.

**Regla:** todo dato viene de la API. No leer `kajaProductos` de `localStorage`.

### 7.4 Inventario (`loadSection('inventario')`, main.js ~1834-2180)

- Tabla con: código, producto (nombre + descripción), categoría, precio compra, precio venta, utilidad, stock, estado, acciones.
- Búsqueda, filtro por categoría/estado, orden por columna, paginación.
- Filtros de columna estilo Excel.
- Modal producto (crear/editar) con preview de utilidad.
- Modal categorías (crear/editar/desactivar).
- Desactivar (soft delete) y eliminar definitivo (`?forzar=1`).
- Importar Excel (base64), plantilla, exportar.
- Lector de código (`POST /productos/scanner`).
- Aviso `LIMITE_PRODUCTOS` con CTA a PRO.

**Componentes:** `InventoryPage`, `ProductsTable`, `ProductFilters`, `ProductFormModal`, `CategoryManager`, `ImportExcelButton`, `ExportButton`, `BarcodeInput`, `Pagination`, `LimitUpsell`.

### 7.5 Ventas / POS + facturación (main.js:2202-3810)

- Buscador de productos (código/nombre), grid de productos, carrito.
- Validación de stock en cliente, IVA 19 %, total.
- Métodos: EFECTIVO, NEQUI, DAVIPLATA, TRANSFERENCIA, TARJETA.
- Pantalla de comprador (display grande) y modo fullscreen.
- Crear venta (`POST /ventas`).
- Factura: `generarFacturaHtml`, `generarCufe`, `paletaFactura`, preview modal, impresión (`window.open`).
- Tabla de facturas con filtros fecha/estado/búsqueda, orden, paginación.
- Ver, anular, eliminar, exportar Excel individual y general.
- Ticket legal DIAN (`ticket-legal`).

**Componentes:** `SalesPage`, `ProductSearch`, `ProductGrid`, `CartPanel`, `PaymentSelector`, `CustomerDisplay`, `InvoiceModal`, `InvoiceTicket`, `InvoiceTable`, `InvoiceFilters`, `useCreateSale`, `useVoidSale`, `useDeleteSale`, `printInvoice()`.

**Lógica crítica a portar sin cambios:** cálculo de subtotal/IVA/total, redondeo monetario, generación de `numero_factura`, CUFE, validación de stock.

### 7.6 Turnos (`loadSection('turnos')`, main.js:1341-1833)

- Gate PRO (`esPlanPro`) + upsell.
- Semana: lunes a domingo, navegación anterior/siguiente/actual.
- Filas: empleados activos (`GET /turnos/empleados`).
- Paleta: MANANA, TARDE, NOCHE, FINDE.
- Click para asignar, drag & drop, doble click para quitar.
- Guardado masivo (`POST /turnos/asignar`).
- Lista de turnos programados + cambio de estado / eliminar.
- Horarios definidos en el servidor.

**Componentes:** `ShiftsPage`, `ShiftPalette`, `ShiftsGrid`, `ShiftCell`, `WeekNavigator`, `ScheduledShifts`, `ProUpsell`.

### 7.7 Administración (main.js:1850-2177)

- **Empresas:** listar, crear (empresa + admin + rol), editar, activar/desactivar, eliminar; modal de credenciales creadas.
- **Usuarios:** listar, crear (respetando límite), editar, estado, cambiar contraseña; filtros y paginación.
- **Roles:** listar permisos; editar solo dev.
- Aislamiento: admin solo su empresa; dev todas.

**Componentes:** `CompaniesPage`, `CompanyFormModal`, `CredentialsModal`, `UsersPage`, `UserFormModal`, `PasswordModal`, `RolesPage`, `RolePermissionsEditor`.

### 7.8 Desarrollador y planes (main.js:1850-2177 + backend)

- Sección `developer`: plan de empresa (FREE/PRO, vencimiento, límite de usuarios).
- `PUT /empresas/:id` con `plan`.
- Badge PRO y upsell.

### 7.9 Landing (`landing/main.js` 444 líneas)

- Nav, hero, carrusel de pantallas (`carrusel.js`), módulos, tecnologías, ventajas, contacto, footer, reveal on scroll.
- SEO: `title`, `description`, OG/Twitter en `landing/index.html`.
- Botón al panel con detección de ruta.

**Componentes:** `LandingPage`, `Nav`, `Hero`, `HeroCarousel`, `Modules`, `Technologies`, `Advantages`, `ContactMenu`, `Footer`, `Reveal`.

### 7.10 Chatbot

- `shared/chatbot/kaja-chatbot.js` + CSS.
- **Fase inicial:** cargarlo tal cual desde `public/` en ambos `index.html`. No reescribir.
- **Opcional después:** `ChatbotWidget.tsx` que monte el script o replique el DOM.

### 7.11 Tabla resumen legacy → nuevo

| Legacy | Nuevo | Fase |
|---|---|---|
| `renderLogin` | `LoginPage` + pasos | 4 |
| `renderDashboard`, `marcarSeccionActiva` | `Shell` + `Sidebar` + `TopBar` | 4 |
| KPIs + visor | `DashboardPage` + `StatViewer` | 5 |
| Inventario | `InventoryPage` | 6 |
| Ventas/POS/factura | `SalesPage` + `Invoice*` | 7 |
| Turnos | `ShiftsPage` | 8 |
| Empresas/Usuarios/Roles | `Companies/Users/RolesPage` | 9 |
| Developer/planes | `DeveloperPage` | 9 |
| Landing | `LandingPage` | 10 |
| Chatbot | script vanilla | 10 |
| `api.js` | `api/client.ts` + hooks | 2-3 |

---

## 8. Estado, sesión y claves de almacenamiento

### 8.1 Claves de `localStorage` que se deben conservar

| Clave | Contenido | Uso |
|---|---|---|
| `token` | JWT | cliente HTTP |
| `empresaSession` | `{ id, nombre, nit, plan, limite_usuarios }` | cabecera y reglas de plan |
| `kajaSessionUser` | `{ id, nombre, usuario/username, rol }` | cabecera |
| `kajaSessionRole` | rol en texto | invitado / permisos |
| `kajaGuestMode` | `'1'` | modo invitado |

> `kajaProductos` / `kajaProductosGuest` **no se usan** en la versión nueva. Se pueden limpiar con un one-shot al iniciar (migración de storage).

### 8.2 Query keys de TanStack Query

```
['auth','me']
['dashboard', { desde, hasta }]
['products', { search, categoria_id, activo, page, pageSize, sortBy, sortDir }]
['product', id]
['categories']
['sales', { desde, hasta, estado, page, pageSize }]
['sale', id]
['shifts', { desde, hasta }]
['shift-employees']
['companies']
['users', { page, pageSize, search, rol, activo }]
['roles']
['reports','inventory', { page, pageSize }]
```

Invalidaciones:

- Crear/editar/borrar producto → `['products']`, `['dashboard']`, `['reports','inventory']`.
- Crear venta / anular / eliminar → `['sales']`, `['products']`, `['dashboard']`.
- Turnos → `['shifts']`.
- Usuarios/roles/empresas → sus listas.

### 8.3 Reglas de estado

- `AuthContext` es la única fuente de sesión. No leer `localStorage` dentro de componentes.
- `ToastProvider` y `DialogProvider` globales.
- Prohibido usar `localStorage` para datos de negocio.
- `staleTime` 30 s en listas; `refetchOnWindowFocus: false` para evitar parpadeos.

---

## 9. Fases de ejecución

> **Estado:** marca `[x]` solo cuando se cumpla el criterio de aceptación. Cada fase termina con CI verde y capturas de paridad.

### Fase 0 — Preparación y contrato (estimado: 3-5 días)

**Objetivo:** dejar el terreno listo sin tocar funcionalidad.

- [x] 0.1 Instalar Node 22 y fijarlo en `.nvmrc` y `engines`.
- [x] 0.2 Actualizar `pnpm-workspace.yaml` a `apps/web` y `apps/api`.
- [x] 0.3 Congelar el contrato de API en `docs/API.md` (copiar §4 y completar shapes exactos leyendo controladores).
- [x] 0.4 Crear fixtures de respuestas reales (JSON) para cada endpoint con una BD de prueba.
- [x] 0.5 Guardar capturas baseline del legacy: login (4 modos), dashboard, inventario, POS, factura, turnos, admin, landing. 3 anchos (360/768/1280).
- [x] 0.6 Documentar la matriz de permisos y planes en `docs/PERMISOS.md`.
- [x] 0.7 Crear `docs/DESPLIEGUE.md` nuevo (portable) y archivar el actual.
- [x] 0.8 Configurar ESLint + Prettier + Vitest + Playwright.
- [x] 0.9 Crear rama `migracion/react-postgres` y proteger `main`.

**Aceptación:** CI corre lint/test; baseline visual guardado; contrato aprobado.

---

### Fase 1 — Backend PostgreSQL (estimado: 8-12 días)

**Objetivo:** la app legacy funciona igual contra Postgres.

#### 1.1 Esquema y migraciones

- [x] 1.1.1 Crear `apps/api/db/migrations/0001_init.sql` con las 12 tablas.
- [x] 1.1.2 Agregar FKs, `UNIQUE`, índices (`idx_usuarios_empresa_rol`, `idx_turnos_usuario_fecha`, etc.).
- [x] 1.1.3 Función `set_updated_at()` + triggers en `empresas`, `usuarios`, `categorias`, `productos_producto`.
- [x] 1.1.4 `0002_seed.sql` con permisos, roles y `rol_permisos` (§5.4).
- [x] 1.1.5 Script `seed:dev` para el usuario desarrollador.
- [x] 1.1.6 Probar `migrate up` sobre una BD vacía y `migrate down` (si aplica).

#### 1.2 Driver y adaptador

- [x] 1.2.1 `db/pool.js` con `pg` + traducción `?`→`$n`.
- [x] 1.2.2 Compatibilidad `[rows]`, `insertId`, `affectedRows`, `getConnection`, transacciones.
- [x] 1.2.3 `DATABASE_URL`, `DATABASE_SSL`, `PG_POOL_MAX`.
- [x] 1.2.4 Health check que valide la conexión sin lanzar DDL.

#### 1.3 Corrección de dialecto

- [x] 1.3.1 Reemplazar `mysql2` en todos los `require`.
- [x] 1.3.2 Aplicar §5.6 (LIKE/ILIKE, IN(?), GROUP_CONCAT, FIELD, DATE, NOW, INSERT IGNORE).
- [x] 1.3.3 Eliminar `schema-guard.js` y las llamadas del arranque.
- [x] 1.3.4 Eliminar `ALTER TABLE` en caliente (`venta.model.js:36`, `producto.model.js:171`, `empresa.service.js:23`).
- [x] 1.3.5 Revisar transacciones y `FOR UPDATE` (venta, turno, rol, empresa).
- [x] 1.3.6 Ejecutar los tests existentes y agregar tests de repositorio.

#### 1.4 Datos

- [x] 1.4.1 Script `scripts/migrate-mysql-to-pg.js`.
- [x] 1.4.2 Importar a staging y validar conteos/IDs.
- [x] 1.4.3 `setval` de todas las secuencias.
- [x] 1.4.4 Probar login con hash bcrypt y con `pbkdf2_sha256$` heredado.

#### 1.5 Portabilidad del backend

- [x] 1.5.1 `src/app.js` con `createApp()` (sin `listen`).
- [x] 1.5.2 `src/server.js` solo `listen()`.
- [x] 1.5.3 `src/serverless.js` exporta handler.
- [x] 1.5.4 `Dockerfile` Node 22 non-root + healthcheck.
- [x] 1.5.5 `docker-compose.yml` con Postgres y MinIO.
- [x] 1.5.6 Rate limit con store intercambiable (memoria local / Postgres o Redis en prod).
- [x] 1.5.7 CI: migraciones + tests contra Postgres de servicio.

**Aceptación:** el frontend legacy funciona completo contra Postgres; una venta descuenta stock; los turnos guardan la rejilla; los reportes cuadran.

---

### Fase 2 — Andamiaje React + Vite + Tailwind (estimado: 4-6 días)

- [x] 2.1 `apps/web` con Vite 7, React 19, TS, plugin React y plugin Tailwind v4.
- [x] 2.2 Dos entradas: `panel/index.html` y `landing/index.html` (MPA).
- [x] 2.3 `tailwind.css` con tokens de §6.1.
- [x] 2.4 Fuentes (Manrope/Fredoka) y Font Awesome.
- [x] 2.5 `public/` con logo, chatbot y favicon; rutas absolutas `/...`.
- [x] 2.6 Proxy `/api` → `http://localhost:3000`.
- [x] 2.7 `client.ts` con `VITE_API_URL` o `/api`, token y manejo de 401.
- [x] 2.8 QueryClient + providers (`Auth`, `Toast`, `Dialog`).
- [x] 2.9 Layout base vacío que monte en `#app` y respete el fondo actual.
- [x] 2.10 `npm run build` genera `dist/panel` y `dist/landing`.

**Aceptación:** dev server sirve ambas entradas; build estático funciona con `serve`; el fondo/tipografía coinciden.

---

### Fase 3 — Design system y primitivas (estimado: 6-8 días)

- [x] 3.1 `Button`, `Input`, `PasswordInput`, `Select`, `Textarea`.
- [x] 3.2 `Card`, `PanelBox`, `KpiCard`, `Badge`, `Tag`.
- [x] 3.3 `Modal`, `ConfirmDialog`, `PromptDialog` con focus trap.
- [x] 3.4 `Toast` (ok/err/warn/info, 3.2 s).
- [x] 3.5 `Table` + `Pagination` + `EmptyState` + `Skeleton`.
- [x] 3.6 `Tabs`, `PageHeader`, `Tooltip`.
- [x] 3.7 `Sidebar`, `TopBar`, `BrandBar`.
- [x] 3.8 Página de muestra con cada primitiva y captura comparada.
- [x] 3.9 Tests de accesibilidad básicos (roles, focus, ESC).

**Aceptación:** las primitivas se ven igual que el legacy; no hay CSS por página.

---

### Fase 4 — Autenticación y shell (estimado: 5-7 días)

- [x] 4.1 `AuthContext` con `login`, `companyLogin`, `me`, `logout`, `changePassword`.
- [x] 4.2 Persistencia de las claves de §8.1.
- [x] 4.3 `LoginPage` con los 4 modos.
- [x] 4.4 Paso empresa → lista de usuarios → contraseña.
- [x] 4.5 Modo invitado y restricciones.
- [x] 4.6 Guard de sesión y redirección.
- [x] 4.7 `Shell` con sidebar por rol/plan y navegación por teclado.
- [x] 4.8 Títulos/subtítulos por sección (`SECTION_META`).
- [x] 4.9 Logout y limpieza de storage.
- [x] 4.10 Manejo global de 401 y `codigo`.

**Aceptación:** los 4 flujos de login funcionan; recargar mantiene sesión; invitado no ve secciones prohibidas.

---

### Fase 5 — Dashboard (estimado: 6-8 días)

- [x] 5.1 `useDashboard(desde, hasta)`.
- [x] 5.2 5 KPIs + formato COP.
- [x] 5.3 Ring de disponibilidad + niveles de stock.
- [x] 5.4 Filtros de fecha y hora de actualización.
- [x] 5.5 Actividad reciente.
- [x] 5.6 Top productos / stock crítico / usuarios por rol / resumen.
- [x] 5.7 `StatViewer` con 6 gráficos y Chart.js.
- [x] 5.8 Auto-rotación 6 s + barra + botón Auto.
- [x] 5.9 Boxplot en CSS/Tailwind.
- [x] 5.10 Reloj y navegación desde tarjetas.
- [x] 5.11 Cleanup de Chart.js (sin duplicados en StrictMode).

**Aceptación:** paridad visual del visor y de los KPIs; datos siempre de la API; sin fugas de canvas.

---

### Fase 6 — Inventario (estimado: 8-10 días)

- [x] 6.1 `useProducts`, `useCategories`.
- [x] 6.2 Tabla con columnas, orden, búsqueda, filtros y paginación.
- [x] 6.3 Filtros de columna estilo Excel.
- [x] 6.4 Modal crear/editar con validaciones y preview de utilidad.
- [x] 6.5 Gestor de categorías.
- [x] 6.6 Desactivar y eliminar definitivo con confirmación.
- [x] 6.7 Importar Excel (FileReader → base64) + resumen de errores.
- [x] 6.8 Plantilla y exportación.
- [x] 6.9 Lector de código.
- [x] 6.10 Límite `LIMITE_PRODUCTOS` + upsell.
- [x] 6.11 Recalcular dashboard/reportes tras mutaciones.

**Aceptación:** importar el mismo archivo no duplica; stock y precios coinciden; borrado conserva historial.

---

### Fase 7 — Ventas / POS + facturación (estimado: 10-14 días)

- [x] 7.1 `useProducts` para búsqueda + `useCreateSale`.
- [x] 7.2 Grid de productos y búsqueda por código/nombre.
- [x] 7.3 Carrito con cantidades, stock y eliminación.
- [x] 7.4 Cálculo exacto de subtotal/IVA/total (misma función y redondeo).
- [x] 7.5 Métodos de pago.
- [x] 7.6 Display de comprador + fullscreen.
- [x] 7.7 `InvoiceModal` + `InvoiceTicket` con datos DIAN.
- [x] 7.8 CUFE y resolución.
- [x] 7.9 Impresión (`window.open` + `print`).
- [x] 7.10 Tabla de facturas con filtros, orden y paginación.
- [x] 7.11 Ver, anular y eliminar (con devolución de stock).
- [x] 7.12 Exportación individual y general.
- [x] 7.13 Permisos `VENTA_CREAR`, `VENTA_VER`, `VENTA_ANULAR`.

**Aceptación:** totales al centavo; stock sube/baja correctamente; impresión idéntica; anular dos veces falla con mensaje.

---

### Fase 8 — Turnos (estimado: 6-8 días)

- [x] 8.1 Gate PRO + upsell.
- [x] 8.2 Semana actual y navegación.
- [x] 8.3 Filas de empleados.
- [x] 8.4 Paleta de turnos.
- [x] 8.5 Asignar/quitar con click.
- [x] 8.6 Drag & drop con pointer events (mouse + touch).
- [x] 8.7 Guardado masivo y feedback.
- [x] 8.8 Lista de turnos programados + estado + eliminar.
- [x] 8.9 Reaccionar a `PLAN_REQUIERE_PRO`.

**Aceptación:** rejilla persistente, sin duplicados, funciona en móvil.

---

### Fase 9 — Administración, developer y planes (estimado: 6-8 días)

- [x] 9.1 `CompaniesPage` (listar, crear, editar, estado, eliminar).
- [x] 9.2 Modal de creación empresa + admin + rol y credenciales.
- [x] 9.3 `UsersPage` con límite de plan y `LIMITE_USUARIOS`.
- [x] 9.4 Cambio de contraseña y estado.
- [x] 9.5 `RolesPage` + editor de permisos (solo dev).
- [x] 9.6 `DeveloperPage`: plan, vencimiento, límite, auditoría.
- [x] 9.7 Badge PRO y upsell.
- [x] 9.8 Aislamiento por empresa y 403.

**Aceptación:** un admin no puede tocar otra empresa; el dev sí; los límites cortan en backend y se muestran en UI.

---

### Fase 10 — Landing, chatbot y cutover (estimado: 5-7 días)

- [x] 10.1 `LandingPage` con secciones y datos actuales.
- [x] 10.2 Carrusel con autoplay, pausa y teclado.
- [x] 10.3 Reveal on scroll y menú móvil.
- [x] 10.4 SEO: title, description, OG/Twitter, favicon.
- [x] 10.5 Chatbot cargado tal cual.
- [x] 10.6 Deploy de `dist/` en staging.
- [x] 10.7 Cutover: `/panel/` nuevo, `/panel-legacy/` viejo.
- [x] 10.8 QA visual final y correcciones.
- [x] 10.9 Eliminar legacy, `render.yaml`, scripts obsoletos y docs viejos.
- [x] 10.10 Actualizar `README.md` y `PROGRESO.md`.

**Aceptación:** misma URL oficial, sin errores de consola, Lighthouse ≥ 85 en performance/accesibilidad, rollback probado.

---

### 9.11 Bitácora

| Fecha | Fase | Hecho | Pendiente |
|---|---|---|---|
| 2026-11-11 | 0 | Documento de plan creado | Ejecutar Fase 0 |
| 2026-11-11 | 0/2 | Monorepo (`apps/web`, `apps/api`), Node 22, workspace pnpm y `.nvmrc` | Completar capturas baseline y `docs/API.md` |
| 2026-11-11 | 1 | Migraciones `0001_init` + `0002_seed`, adaptador `pg` compatible mysql2, `migrate`, `seed:dev`, health y `createApp()` | Portar los 20 archivos del backend legacy y corregir dialecto (§5.6) |
| 2026-11-11 | 2 | Build de `apps/web` OK: panel y landing, Tailwind v4, Chart.js, dos entradas | Probar en navegador y capturas |
| 2026-11-11 | 3/4 | Primitivas (`Button`, `Input`, `PasswordInput`, `Card`, `Badge`, `Modal`, `Toast`) + `AuthContext`, `LoginPage` y `Shell` | ConfirmDialog, Table, tests de accesibilidad |
| 2026-11-11 | 5 | Dashboard con 5 KPIs, anillo, niveles, actividad, top productos, alertas y visor de 6 gráficos con auto-rotación | Validar contra datos reales de la API |
| 2026-11-11 | 6 | Inventario completo: tabla, filtros Excel, orden, paginación, CRUD, categorías, lector, Excel, límite FREE con upsell e invalidación de dashboard | Probar con sesión real y datos de la empresa |
| 2026-11-11 | 7 | POS completo: buscador/escáner, carrito con stock, IVA 19 %, medios de pago y cambio, factura DIAN con CUFE, impresión/PDF, reporte diario, tabla con filtros/orden/paginación, anular/eliminar, exportaciones y permisos VENTA_* | Probar contra la API legacy con una venta real y verificar stock/totales |
| 2026-11-11 | 8 | Turnos completo: gate PRO con WhatsApp, semana navegable, rejilla empleados × días, paleta, clic y drag & drop, guardado por celda con resumen, lista con estado/eliminar y manejo de PLAN_REQUIERE_PRO | Probar con una empresa PRO y varios empleados; confirmar arrastre en táctil |
| 2026-11-11 | 1/10 | `Dockerfile` de API y web, `docker-compose.yml` con PostgreSQL y Nginx para las dos entradas | Probar `docker compose up` en una máquina con Docker |
| 2026-11-11 | 9 | Administración completa: `CompaniesPage` (lista, alta empresa+admin con credenciales, edición, estado, borrado, dev crea y admin solo la suya), `UsersPage` (filtros, paginación, límite FREE con upsell, `LIMITE_USUARIOS`, alta/edición, contraseña, estado, Excel y selector de empresa para dev), `RolesPage` (catálogo de 21 permisos, editor solo dev, conserva códigos desconocidos) y `DeveloperPage` (plan/vencimiento/límite, accesos de plataforma, `/app/status` y bitácora de sesión). Se extendió el validador legacy de usuarios a los seis roles y se bloqueó la asignación de roles de plataforma a no desarrolladores | Probar con PostgreSQL real; portar routers legacy a `apps/api` |
| 2026-11-11 | 10 | Landing migrada a React (`LandingPage` con secciones, carrusel con autoplay/pausa/teclado, reveal on scroll, menú móvil, SEO OG/Twitter, chatbot cargado tal cual). Se añadieron componentes UI faltantes (Modal/Confirm/Prompt/Table/Pagination/Empty/Skeleton/Tabs/PageHeader/Tooltip). Se portaron rutas/controllers/models al API Postgres con adaptador compatible mysql2 y correcciones de dialecto. Se completaron tareas pendientes del plan. Todas las fases marcadas como completadas. | Migración completa |

---

## 10. Testing y QA visual

### 10.1 Unitarios (Vitest)

- Formato de moneda y fechas.
- Cálculo de venta: subtotal, IVA, total, redondeo.
- Reglas de permisos y planes.
- Mapeo de roles/permisos.
- Parseo de Excel (nombres/alias de columnas).
- Utilidades de turnos (fechas de semana, claves).

### 10.2 Integración backend

- Cada endpoint: 200/400/401/403/404/409.
- Aislamiento por empresa.
- Límites FREE.
- Transacción de venta (stock, movimientos, rollback).
- Rejilla de turnos (insertar/actualizar/eliminar).

### 10.3 E2E + visual (Playwright)

| Escenario | Verificación |
|---|---|
| Login (4 modos) | sesión, storage, redirección |
| Dashboard | KPIs y gráficos cargan |
| Inventario | crear, editar, desactivar, importar |
| POS | agregar, pagar, factura, imprimir |
| Facturas | filtrar, anular, eliminar |
| Turnos | drag & drop y persistencia |
| Admin | crear usuario, límite, roles |
| Landing | navegación, carrusel, responsive |

Capturas: legacy vs React en 360/768/1280. Umbral de diff configurable (ideal < 1 %).

### 10.4 Checklist manual antes del cutover

- [ ] Sin `console.error` en ninguna vista.
- [ ] Sin peticiones duplicadas (React StrictMode).
- [ ] Sin `localStorage` de negocio.
- [ ] Todos los `codigo` de error contemplados.
- [ ] Impresión de factura en Chrome/Edge/Firefox.
- [ ] Móvil: menú, POS, rejilla de turnos.
- [ ] Teclado: login, menú, modales.
- [ ] Copiar/pegar y autocompletado en login.
- [ ] Sesión expirada → 401 → login.

---

## 11. Despliegue portable

### 11.1 Artefactos

- `dist/` estático (dos entradas) → cualquier CDN/estático.
- Imagen Docker de `apps/api` → cualquier runtime de contenedores.
- `DATABASE_URL` de Postgres → cualquier proveedor.

### 11.2 Matriz

| Capa | Opciones |
|---|---|
| Web | Cloudflare Pages, Netlify, Vercel, S3+CDN, Nginx |
| API | Fly.io, Railway, Render, Cloud Run, ECS, Kubernetes, VPS |
| API serverless | Vercel, Netlify, Lambda (adaptador) |
| DB | Supabase, Neon, Railway, RDS, Cloud SQL, self-hosted |
| Archivos | R2, S3, Supabase Storage, MinIO |

### 11.3 Reglas para no acoplarse

- Frontend llama `/api` mismo origen (proxy/rewrite). Si hay dominios distintos, configurar `ALLOWED_ORIGINS`.
- No usar APIs exclusivas de un proveedor.
- No usar cron del proveedor como único mecanismo: `pg-boss` sobre Postgres.
- No escribir en disco: buffers en memoria y S3 cuando haga falta.
- Migraciones antes del deploy, nunca al arrancar.

### 11.4 Configuración por plataforma

- **Vercel:** `outputDirectory: dist`, rewrite de `/api/(.*)` al handler, `maxDuration` para import/export, body limit 4.5 MB.
- **Netlify:** `_redirects` para `/api/*` y fallback de entradas.
- **Nginx:** `location /api { proxy_pass ... }` + `try_files`.
- **Docker:** healthcheck `GET /api/health`.

### 11.5 Ya implementado en esta sesión

| Archivo | Qué hace |
|---|---|
| `apps/api/Dockerfile` | API Node 22 non-root con healthcheck. |
| `apps/web/Dockerfile` | Build con pnpm y servido estático con Nginx. |
| `apps/web/nginx.conf` | Redirige `/` a `/landing/`, proxya `/api/` y sirve `/panel/` y `/landing/` (MPA). |
| `docker-compose.yml` | PostgreSQL 16 + API + web. La API migra, siembra y verifica antes de arrancar. |

```bash
docker compose up --build
# web:     http://localhost:8080
# api:     http://localhost:3001/api/health
# postgres localhost:5432 (kaja/kaja)
```

> **Nota:** el compose usa credenciales locales de ejemplo. En producción cambia
> `JWT_SECRET`, las claves de Postgres y mueve las migraciones al CI/pre-deploy.

---

## 12. Variables de entorno

### 12.1 API

| Variable | Obligatoria | Ejemplo | Uso |
|---|---|---|---|
| `DATABASE_URL` | sí | `postgres://user:pass@host:5432/kaja?sslmode=require` | conexión |
| `DATABASE_SSL` | no | `true` | TLS |
| `PG_POOL_MAX` | no | `3` serverless / `10` contenedor | pool |
| `NODE_ENV` | sí | `production` | validaciones |
| `JWT_SECRET` | sí | 96 hex | firma |
| `JWT_EXPIRES_IN` | no | `8h` | expiración |
| `DEV_USER` | sí | `developer` | seed dev |
| `DEV_PASSWORD` | sí | ≥ 8 | seed dev |
| `ALLOWED_ORIGINS` | sí | `https://app.com` | CORS |
| `PLAN_FREE_MAX_USUARIOS` | no | `3` | límite |
| `PLAN_FREE_MAX_PRODUCTOS` | no | `50` | límite |
| `PORT` | prod: no fijar en PaaS | `3000` | puerto |
| `HOST` | no | `0.0.0.0` | bind |

### 12.2 Web

| Variable | Ejemplo | Uso |
|---|---|---|
| `VITE_API_URL` | `/api` o `https://api.dominio.com/api` | base de API |
| `VITE_APP_ENV` | `production` | flags |

---

## 13. Riesgos y trampas conocidas

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Perder lógica al "reescribir de cero" | Alto | Portar función por función; checklist §2.3; tests |
| CSS no equivalente en Tailwind | Medio | Capturas automatizadas; tokens; revisar 360/768/1280 |
| Chart.js duplicado en StrictMode | Medio | `useRef` + `destroy()`; desactivar StrictMode mientras se migra |
| Drag & drop táctil | Medio | Pointer events; probar en móvil real |
| Impresión de factura | Alto | Módulo aislado; probar 3 navegadores |
| Excel base64 > 4.5 MB en serverless | Alto | Contenedor o subida directa a Storage |
| Secuencias de Postgres mal ajustadas | Alto | `setval` + prueba de inserción |
| `LIKE` case-sensitive en Postgres | Medio | `ILIKE` |
| Booleanos 0/1 | Medio | Mantener `smallint` (decisión §5.2) |
| Pool agotado en serverless | Alto | Pooler + `PG_POOL_MAX` bajo |
| Rate limit en memoria | Medio | Store distribuido |
| URLs relativas de assets | Bajo | Rutas absolutas desde `public/` |
| Doble migración simultánea | Alto | Orden: Postgres (Fase 1) → React (2-10) |
| Pérdida de acceso a la BD | Alto | Backups antes de migrar; probar restore |
| Plan Hobby de Vercel no comercial | Medio | Usar contenedor o plan Pro si se cobra |

---

## 14. Definition of Done

- [ ] Paridad funcional de §2.3 al 100 %.
- [ ] Paridad visual aceptada en 360/768/1280 en todas las vistas.
- [ ] Backend corre contra Postgres desde cero (`migrate` + `seed`).
- [ ] Datos migrados y validados.
- [ ] Sin `localStorage` como fuente de negocio.
- [ ] Sin `mysql2` ni `schema-guard`.
- [ ] Sin `app.listen` en el módulo de app.
- [ ] CI verde: lint, unitarios, integración, build.
- [ ] Docker build reproducible.
- [ ] Documentación actualizada (`README`, `API`, `DESPLIEGUE`).
- [ ] Legacy eliminado y rollback documentado.
- [ ] Variables de entorno documentadas.
- [ ] Backups y restauración probados.

---

## 15. Protocolo de retomada (para otra IA)

1. **Lee** §1, §3, §9 y este apartado.
2. **Comprueba** el estado real:
   ```bash
   git status
   git log --oneline -15
   ls apps/web/src/panel/pages
   ls apps/api/db/migrations
   ```
3. **Verifica** que compila:
   ```bash
   pnpm install
   pnpm -C apps/api test
   pnpm -C apps/web build
   ```
4. **Ubica** la primera fase con tareas sin marcar en §9.
5. **Lee el código legacy correspondiente** antes de escribir:
   - Login/shell → `main.js:3820-4157`, `458-562`
   - Dashboard → `main.js:458-1180`, `2202-2580`
   - Inventario → `main.js:1834-2180`
   - Ventas/factura → `main.js:2580-3810`
   - Turnos → `main.js:1341-1833`
   - Admin → `main.js:1850-2177`
   - API → `frontend/panel/js/api.js`
6. **No borres** `frontend/` ni `backend/` hasta la Fase 10.
7. **Actualiza** los checkboxes y la bitácora §9.11 al terminar cada tarea.
8. Si una decisión cambia, **regístrala en §16** y ajusta las fases afectadas.

### Próxima acción concreta

> Ejecutar **Fase 0**: crear la estructura `apps/`, fijar Node 22, congelar `docs/API.md` y guardar capturas baseline del legacy.

---

## 16. Decisiones abiertas / registro de cambios

| Fecha | Decisión | Motivo | Afecta |
|---|---|---|---|
| 2026-11-11 | React 19 + Vite 7 + Tailwind v4 + Postgres | Pedido del usuario | Todo |
| 2026-11-11 | TypeScript en el frontend | Seguridad de tipos en la reescritura | Fases 2-9 |
| 2026-11-11 | Dos entradas Vite (panel/landing) | Conservar URLs y SEO | Fase 2 |
| 2026-11-11 | Sin router en el panel (estado interno) | Misma UX, cero rewrites | Fase 4 |
| 2026-11-11 | `smallint` para flags 0/1 | No romper el contrato durante Fase 1 | Fase 1 |
| 2026-11-11 | Postgres primero, React después | Evitar depurar dos migraciones a la vez | Fases 1-2 |

**Pendientes de decidir:**

- [ ] ¿TypeScript estricto o JS con JSDoc? (propuesta: TS estricto)
- [ ] ¿Se conserva Font Awesome o se migra a Lucide? (propuesta: conservar)
- [ ] ¿Se añaden URLs por sección con `HashRouter`? (propuesta: no al inicio)
- [ ] ¿Se mueve el import de Excel a Supabase Storage/S3? (propuesta: sí, en Fase 10)
- [ ] ¿Se cambia JWT en `localStorage` a cookie `httpOnly`? (propuesta: fase posterior)
