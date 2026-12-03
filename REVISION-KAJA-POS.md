# KAJA-POS — Revisión completa + checklist de mejoras

> Generado a partir de un análisis profundo de solo lectura del repo `F:\KAJA-POS`
> (contrastado contra código real, `git ls-files`, `.env.example`, `docker-compose*`,
> `.github/workflows/ci.yml`, middlewares, migraciones, `docs/`).
> **Nada se ha implementado ni modificado en el repo.** Este archivo es el checklist.
>
> **Cómo usarlo:** marca `- [x]` en lo que vayas realizando. `- [ ]` = pendiente.
> Prioridad sugerida: **P0/P1** = alto valor/bajo esfuerzo o riesgo; **P2** = mejora; **P3** = estratégico.

---

## 0. Resumen ejecutivo

**KAJA** = "Sistema de gestión empresarial", **POS + administración multiempresa**.
Monorepo **pnpm** (`pnpm@11.18.0`, Node ≥22 / `.nvmrc`=22; aquí hay Node 24).

- **`frontend/`** `@kaja/web` — React 19 + Vite 6 + TypeScript + Tailwind CSS v4. **Dos apps** (sin react-router):
  - **Panel** `/panel/`: `dashboard`, `inventario`, `ventas` (POS + factura), `turnos`, `empresas`, `usuarios`, `roles`, `developer`, `login`, `ComingSoonPage`(no usada).
  - **Landing** `/landing/`, `/` redirect. **Chatbot público estático** (JS vanilla, no IA).
- **`backend/`** `@kaja/api` — Express 5 + Node 22 + PostgreSQL 15/16 (+ **pg-mem** dev). CommonJS.
  - Routers `/api/auth`, `/api/empresas`, `/api/usuarios`, `/api/roles`, `/api/categorias`, `/api/productos`,
    `/api/ventas`, `/api/turnos`, `/api/reportes`, `/api/exportaciones`, `/api/notificaciones`, `/api/app/*`, `/api/health`, `GET /api`.
  - **JWT** + re-validación contra BD, **`helmet`, `cors`, rate-limit`, `zod` (solo `/api/auth`), `requestId`, `compression`**.
  - **Multiempresa `empresa_id`, `es_casa`, roles globales (6) + 21 permisos, plan `FREE/PRO` + `plan_vence` + `limite_usuarios`.**
  - **`requirePermission`, `soloDesarrollador`, `gestionarEmpresa`, `soloAdministrador`, `requireEmpresa`, `requirePlan('PRO')`.**
  - **Migraciones** `schema_migrations` + `0001..0009`; `migrateOnBoot`/`MIGRATE_ON_BOOT`; **`pnpm migrate` es no-op** (`main()` no se llama). Seeds `seed-dev`/`seed-prod`, `smoke`, `check`, `backup.sh`.
- **Calidad**: sin `test`/lint; **CI** (`api` PG16 + `migrate`+`seed:dev`+`check`+smoke; `web` `typecheck`+`build`; pnpm11/Node22) no documentado.
- **Deploy**: `docker-compose` dev/prod, `Dockerfile`s, `nginx`, `vercel` + **legacy**, `deploy/`, `systemd`, `docs/`.
- **`docs/`**: `API.md` (stub), `PERMISOS.md`, `DESPLIEGUE.md`, `ARQUITECTURA_PLATAFORMA_MULTITENANT.md` — **varias inexactitudes** (ver §6).

---

## 1. Funcionalidades actuales (referencia rápida)

### Backend (`/api`)
- **Auth**: `POST /auth/login`, `POST /auth/company-login`, `POST /auth/forgot-password`, `POST /auth/reset-password`,
  `GET /auth/me`, `PATCH /auth/password`. **`password_actual` + `password`.** `JWT` 8h. `10/15min`. `bcrypt12` + `pbkdf2_sha256`.
  `password_resets` sha256 1h uso único. **`forgot` no envía correo (P2); token en `console.log` non-prod.** **Sin registro público.**
- **Empresas**: `GET/POST/PUT /empresas`, `PATCH /empresas/:id/estado`, `DELETE /empresas/:id`. `EMPRESA_*`, `soloDesarrollador`, `gestionarEmpresa`.
  `nombre/nit`, fiscal `direccion/telefono/regimen/resolucion/prefijo`, `plan`, `plan_vence`, `limite_usuarios`, `es_casa`. `Auditoria`. `Notificacion PLAN`.
- **Usuarios**: `GET/POST/PUT /usuarios`, `PATCH /usuarios/:id/estado`, `PATCH /usuarios/:id/password`. `USUARIO_*`. `LIMITE_USUARIOS`. roles 6. `empresa_id` dev. sync `empresas.password_hash`. `Auditoria`.
- **Roles**: `GET/PUT /roles`, `USUARIO_*`, `soloDesarrollador`, roles globales, 21 permisos, normalización tokens, txn. **No `POST/DELETE`.**
- **Categorías**: `GET/POST/PUT /categorias`, `PATCH /:id/estado`. `CATEGORIA_*`. `General`. `productos_count`.
- **Productos**: `GET/POST/PUT /productos`, `DELETE /:id` (`PRODUCTO_DESACTIVAR`, soft; `?forzar=1` físico), `GET /plantilla`, `POST /importar`
  (multer 10MB + base64; 10000 filas; chunks 500; txn; auto categoría; update por código/nombre; `PRODUCTO_EDITAR`), `POST /scanner`.
  `PRODUCTO_*`. `LIMITE_PRODUCTOS` FREE. `precio_compra/precio`, `stock`, `activo`, `categoria`, `PRD-#####`. `movimientos_inventario`. **`precio/stock` sin validar (NaN→500).**
- **Ventas (POS)**: `POST /ventas`, `GET /ventas`, `GET /ventas/:id`, `PATCH /ventas/:id/anular`, `DELETE /ventas/:id`.
  `VENTA_CREAR/VER/ANULAR`, `DELETE soloAdministrador`. **Txn `FOR UPDATE`, stock, `numero_factura`, IVA 19%, `metodo_pago`, `caja`, retry ×3, 409 `FACTURA_DUPLICADA`, `STOCK_BAJO`, `Auditoria`.**
  **Anular restaura stock.** **`DELETE` NO es físico** (→ `ANULADA`+stock+audit). `EMITIDA/ANULADA`. `venta_detalles`.
- **Turnos**: `GET/POST/PUT /turnos`, `PATCH /turnos/:id/estado`, `DELETE`, `POST /turnos/asignar`, `GET /turnos/empleados`.
  **`requirePlan('PRO')`, `TURNO_GESTIONAR`.** `PROGRAMADO/EN_CURSO/CERRADO`. semana; `MANANA/TARDE/NOCHE/FINDE/DOMINICAL/LIBRE`; txn. (`PUT`, no `PATCH`; comentario dice `PATCH`.)
- **Reportes**: `GET /reportes/dashboard`, `/inventario`, `/resumen-dia`. `REPORTE_VER`. `desde/hasta`, `comparar`, `kpis*`, `ventas_por_*`, `top_productos`, `stock_por_nivel`, `alertas`, `por_metodo`. `resumen-dia` server-side.
- **Exportaciones**: `GET /exportaciones/ventas.xlsx`, `/inventario.xlsx`, `/usuarios.xlsx`. `REPORTE_EXPORTAR`. **No `requirePlan`.** ExcelJS. `desde/hasta/estado`.
- **Notificaciones**: `GET /notificaciones`, `GET /count`, `POST /`, `PATCH /:id/leida`, `PATCH /leer-todas`. **`authMiddleware`; sin `requireEmpresa`, sin permiso.** `STOCK_BAJO/PLAN/info`. **Backend completo; frontend no lo usa; `GET /api` no lo lista.**
- **KAJA APP móvil**: `GET /api/app/status`, `POST /api/app/sync`. `authMiddleware`. **Placeholder `proximamente`, `PENDIENTE`, echo.**
- **`GET /api/health`** (`esquema`, `pg-mem`, 503, no filtra prod), **`GET /api`** (`version 2.0.0`, `endpoints` **incompleto**), **404 `/api/*`**, error `{mensaje,codigo,requestId}`.

### Frontend panel
- **Login** 2 pasos (`company-login`→usuario; `login`), `PasswordInput`, `remember`, `guestLogin`, "olvidé contraseña" **solo texto**, `/landing`.
- **Dashboard** KPIs +Δ, inventario, stock, `comparar`, `React Query`, **Centro estadístico KAJA** Chart.js (`dispersion` no renderiza), `resumen`, `usuarios/rol`.
- **Inventario** CRUD producto + categoría, filtros Excel, búsqueda, paginación, orden, **escáner**, `PRD`, **Excel import + plantilla**, **XLSX**, soft/forzar, `LIMITE_PRODUCTOS`, hardcoded `2000`, `kajaProductos`.
- **Ventas POS** carrito persistido, **IVA 19%**, métodos, `caja`, `recibido/cambio/falta`, `kajaVentaActual`, `kajaFacturaActual`,
  **factura `InvoiceTicket` + DIAN/CUFE-if-resolucion + `FAC-000` + cajero**, `printInvoice`, `exportInvoiceCsv`, `anular`, `eliminar`,
  **reporte diario `resumen-dia`**, **reporte facturas**, **XLSX** + fallback CSV, pantalla cliente, fullscreen. `kaja:unauthorized`. auto `empresa_id`.
- **Turnos** PRO, semana, drag&drop, `asignar`, estados, editar, borrar, `wa.me`. (no usa `Modal`.)
- **Empresas** `EMPRESA_*`, crear+admin, fiscal, `PATCH`, `DELETE`, `es_casa`, `ADMINISTRADOR` propia.
- **Usuarios** `USUARIO_*`, `PAGE_SIZE=25`, `PATCH password/estado`, `LIMITE_USUARIOS`, `XLSX`, roles, dev cross-company.
- **Roles** global, 21 permisos `PERMISOS_KAJA`, grupos, conservar desconocidos, `PUT`, solo dev.
- **Developer** `DESARROLLADOR/DEVELOPER`, `FREE/PRO`, `plan_vence`, `limite`, `simulatePro`, `POST /usuarios`, **KAJA APP `GET /app/status`**, `wa.me`, `GET /empresas`.
- **`simulatePro`**, `isGuest`, `isPrivileged`, `isPro`, `can()`, **`patchEmpresa`**. **No router URL**; `App` **fallback → `DeveloperPage`**.
- **UI kit** `ui.tsx` (muchos componentes no usados, ver §2). `useProducts/useCategories`. `localStorage/sessionStorage`.
- **`api.ts`** `VITE_API_URL`, `ApiError`, `downloadFile`, raw, `401`, no `notificaciones`, no `app.sync`, `forgot/reset` whitelisted no expuestos. (ver §2)
- **Landing** hero + `AppScreens` estáticas, módulos, roles, **Vite 7 vs `vite ^6`**, `Node22`, `Express5`, `PG`, calculadora ROI, **FREE/PRO (50 vs 3 vs PRO…)**, `wa.me`, `mailto`, `/panel`, `/landing`. **Sin `/api`.**
- **Chatbot** `kaja-chatbot.js`+`.css`, `POST /api/chat` **(no existe backend)**, `window.KAJA_CONFIG.aiEndpoint`, fallback regex, `aria`. **No IA.**

### DB (PostgreSQL)
`schema_migrations` + `empresas, roles, permisos, rol_permisos, usuarios, categorias, productos_producto, ventas, venta_detalles,
movimientos_inventario, turnos, auditoria, notificaciones, password_resets`. `0001`…`0009`. `set_updated_at`. `FK`s; `ON DELETE`…
`ON CONFLICT`. `es_casa`. `fiscal`. `notificaciones`. `password_resets`. **`historial` `0003` sin UI.** `pg-mem` aplica todo + `seedDev`.

---

## 2. Código muerto / archivos que no sirven → **quitar**

### Seguro eliminar (verificado sin uso)
- [x] `frontend/src/panel/pages/ComingSoonPage.tsx` — **no referenciado**; `App` cae a `<DeveloperPage>`, no a esta.
- [x] `backend/api/legacy-serverless.js` — no en `vercel.json`, no referenciado.
- [x] `deploy/legacy-vercel.json` — "legacy", no referenciado por docs/compose/CI.
- [x] `backend/scripts/migrate-mysql-to-pg.js` — **stub no-op `process.exit(0)`**; no hace nada; `mysql2` solo por él. (+ quitar `mysql2` devDep si no se usa.)
- [x] `@electric-sql/pglite` (devDependency) — no usada en código.
- [x] `backend/src/db/migrate.js` → `main()` re-añadida con guard `require.main === module`. CLI funcional.
- [x] `backend/src/config/conexion.js` → `connect` + re-export `pool` no usados. (`query/getConnection` sí.)
- [x] `backend/src/config/secretos.js` → `esProduccion`, `DEV_USER`, `DEV_PASSWORD` no usados. (`JWT_SECRET`,`JWT_EXPIRES_IN` sí.)
- [x] `backend/src/db/pool.js` → `convertPlaceholders` / `prepararSql` export `undefined` + inner shadow + duplicados.
- [x] `backend/src/db/pool.js` → `conexion.connect` removido + duplicación `query`/`getConnection` refactorizada (helpers hoisteados). *(`ready=null` en PG se mantiene por diseño.)*
- [x] `backend/src/config/env.js` → `planFreeMaxUsuarios`, `planFreeMaxProductos`, `logLevel` no consumidos. **O usarlos** (mejor usar `planFreeMaxProductos`; ver §3).
- [x] `backend/src/utils/logger.js` → `debug` nunca usado.
- [x] `backend/src/services/authService.js` → `rolesSembrados` (definido, nunca usado; comentario reseed 5.4 no ocurre).
- [x] `backend/src/services/plan.service.js` → `LIMITE_FREE` export (solo interno).
- [x] `backend/src/services/seedDev.js` → `NIT_CASA` export (solo interno).
- [x] `backend/src/controllers/authController.js` → ramas 403 **inalcanzables** `El usuario está desactivado` / `La empresa está desactivada` tras P1.9.
- [x] `backend/src/routes/producto.routes.js` → `/* router.use(upload.single('archivo')) */` comentado.
- [x] `backend/src/app.js` → indentación `app.use('/api/notificaciones'...)`. *(nota: `GET /api` endpoints incompleto y `endpoints`… sigue pendiente §3.)*
- [ ] **Comentarios stale** en todo el repo: **MySQL / `mysql2`**, "backend legacy", "Convive con legacy", `schema-guard.js`, `backend/database/`, `render.yaml`, `fix.py`, `optimize_inventory.py`, `test.txt`, `backend/test_*`, `PLAN §x`, `P1.x`/`P2`, `fase N`, `147 llamadas`, `:3000`, `Vite 7`, `ambos quedan en MySQL`, `MySQL→PG`…
- [x] **`mysql2`, `@electric-sql/pglite`, `mysql2`-stub** deps/usages no necesarios. (`pg-mem` dev ok. `mysql2`…)
- [ ] `conexion.js`, `secretos.js` shims históricos. (`pool` adaptador `mysql2` real; `pbkdf2_sha256` legacy sí funcional.)

### Frontend (no usado, verificado por grep)
- [x] `ComingSoonPage` (arriba).
- [ ] `ui.tsx`: `PanelBox`, `KpiCard`, `Tag`, `ConfirmDialog`, `PromptDialog`, `Table`, `TableHead`, `TableRow`, `TableCell`, `Pagination`, `Tabs`, `PageHeader`, `Tooltip`,
      props `ButtonProps/InputProps/PasswordInputProps/SelectProps/TextareaProps`, `/* SKELETON */`, `Tag` local. **O cablear.**
- [x] `Shell` → `MenuLink.soloPro`. `useCategories(soloActivas)`. *(nota: `histograma` está usado; solo `dispersion` removida + `ScatterController`.)* (`soloPro` no setea.)
- [x] `formatMoneyDecimal`. `CODIGOS_PERMISO`. `ROLES_PLATAFORMA`(re-export). `PermisoKaja`. `EmpresaFiscal`. `generarCufe`. `buildInvoicePrintHtml`. (`LOGO_PATH`…)
- [ ] `api.ts`: `request`, `downloadFile`, `getToken`, `API_BASE`, `RequestOptions.signal`, `api.auth.changePassword`, `api.health`, `api.inventarioReporte`,
      `api.productos.listar`, `api.turnos.crear`, `api.app.sync`, `RUTAS_PUBLICAS_AUTH` `/forgot-password`+`/reset-password` sin caller; sin `api.notificaciones`. **O cablear.**
- [x] `auth.tsx` → `AuthState`. (`AuthProvider/useAuth`,`simulatePro`,`isGuest`,`ROLES_PRIVILEGIADOS`,`patchEmpresa`,`companyValidated`… sí.)
- [x] `types.ts` → `EmpresaUsuario`. `Vite 7`→`vite ^6`. strings `2000` vs `50`. *(pendiente §3 P1 `PLAN_FREE_*`.)*
- [ ] `frontend/dist`, `node_modules`, `.kombai`, `*.log`,… (no source; `.gitignore`).

### Artefactos / no source
- [ ] `frontend/dist/`, `backend/dist`, `node_modules`, `.kombai/`, `backend/.env` (no trackear; `.gitignore`).
- [ ] **`.gitignore` no ignora `.env.prod` / `.env.production`.** Agregar. `.dockerignore`. `.kombai`. 
- [ ] **`docs/DESPLIEGUE.md` "Limpieza post-migración"** apunta a `render.yaml`,`fix.py`,`optimize_inventory.py`,`test.txt`,`backend/test_*`,`backend/database`,`schema-guard`,`DESPLIEGUE.md`… **inexistentes.** Reescribir.

### Legacy explícito → decidir
- [ ] `mysql2`, `@electric-sql/pglite`, `pg-mem`, `config/conexion.js`, `config/secretos.js`, adaptador `mysql2`, `pbkdf2_sha256`, `migrate-mysql-to-pg.js`, `api/legacy-serverless`, `deploy/legacy-vercel`, `backup`, `Vercel` vs Docker… 
- [x] **PWA** implementada (manifest + service worker). *(`/api/app/*` sigue placeholder; sin app nativa.)* 
- [ ] **`POST /api/notificaciones`** público-a-auth sin permiso (si no se usa). `api.*` no usados. 

### Funcionalidades candidatas a quitar/simplificar (si no son objetivo)
- [ ] `POST /api/app/sync` + `GET /api/app/status`. `ComingSoonPage`. `chatbot POST /api/chat`. `histograma/dispersion`. `soloPro`. `simulatePro`. `api.*`. `mysql2`… `pbkdf2`. `fallback metodo_pago`. `rolesSembrados`. `migrate stub`. 

---

## 3. Bugs / correcciones funcionales concretas → **P0/P1**

- [x] **P0 `pnpm migrate` no-op.** `backend/src/db/migrate.js`: `main()` re-añadida con guard `require.main === module`; CLI funcional.
  `package.json` `migrate`/`migrate:status`, compose `node src/db/migrate.js up`, **CI `pnpm migrate`**, `deploy.sh`, `backend README` lo asumen.
  **Arreglar** `main()` + export; revisar **orden** `migrate → seed:dev → check → server`; `MIGRATE_ON_BOOT` no duplicar; `migrate.js` no soporta pg-mem.
  (Funciona hoy solo por `server.js migrate.up()` + `migrateOnBoot`, o pg-mem.)
- [x] **P1 `crearProducto` no valida `precio/stock`.** `Number.isFinite` + `< 0`. `backend/src/controllers/producto.controller.js`:
  `if (!nombre || Number(precio)<0 || Number(stock)<0)` — `Number(undefined)=NaN`, `NaN<0===false`. **Falta `precio/stock` → 500 NOT NULL**; no numérico → 500.
  Usar `zod`/`Number.isFinite`. Mensaje dice "precio,stock requeridos". `actualizarProducto` sin 404.
- [x] **P1 `PLAN_FREE_MAX_PRODUCTOS` inconsistente.** Unificado a 50 (`backend/.env.example`, `.env.production.example`, `docker-compose.prod.yml`, panel). `producto.controller.verificarLimitePlan`: `Math.max(1, Number(process.env.PLAN_FREE_MAX_PRODUCTOS || 50))`
  **ignora `env.planFreeMaxProductos`** (`env.js` `|| 2000`, **no usado**). `.env.example`/`.env.production.example`/`docker-compose.prod`=**2000**; `docker-compose` dev=**50**;
  **panel `InventoryPage` hardcodea "2000"**; **landing "50 productos activos"**; `LIMITE_PRODUCTOS`. **Unificar** + `PLAN_FREE_MAX_USUARIOS` (raw vs `env`; `plan.service` `LIMITE_FREE=3`; landing 3; compose 3).
- [x] **P1 `docs/PERMISOS.md` inexacto.** Línea 7 corregida (solo `DESARROLLADOR/DEVELOPER` bypass).
  `ADMINISTRADOR` usa permisos sembrados (sin `EMPRESA_CREAR/EDITAR`); `EDITOR`…; `solo*`; `requireEmpresa`; `requirePlan('PRO')`; `LIMITE_*`. Frontend `isPrivileged` sí (UI-only; backend autoritativo).
- [x] **P1 `docs/API.md` `PATCH /auth/password`.** Corregido (`{password, password_actual}`).
- [ ] **P1 `docs/API.md` "contrato congelado" incompleto + `PLAN §4` inexistente.** (ver §6).
- [x] `/api/notificaciones` con `requireEmpresa` + `USUARIO_EDITAR` para `POST`. 
- [ ] **P1 `DELETE /api/ventas/:id`** `soloAdministrador` (no `VENTA_ANULAR`); **NO borra físico** (→ `ANULADA`+stock+`VENTA_ELIMINADA`), pero comentario "borrado logico"/docs confunden. `ANULADA` no re-anular. 
- [ ] **P1 `requirePlan('PRO')` solo `/api/turnos`.** Pero landing/PERMISOS dicen **"PRO desbloquea exportaciones"**; **`/api/exportaciones` no es plan-gated**; `/api/reportes` no. **Decidir + documentar.** `PLAN_REQUIERE_PRO`. 
- [ ] **P1 CORS.** `app.js` `corsOptions.origin`: siempre `true` si `!origin` || `*` || **`esLocalhost` (localhost/127.0.0.1/[::1] cualquier puerto)** || `allowedOrigins.includes`; `credentials:true`. Revisar prod. 
- [ ] **P1 `GET /api`** `endpoints` **incompleto** (no `/api/notificaciones`; lista `app/*`; `version`…; no `notificaciones`). 
- [x] `turno.routes` comentario actualizado (`PUT /:id` + `PATCH /:id/estado`). 
- [ ] **P1 `DELETE /api/empresas/:id`** `gestionarEmpresa` + `es_casa`; `usuarios SET empresa_id=NULL`; `notificaciones CASCADE`; `password_resets`…; `Auditoria`… 
- [x] `producto PUT /:id` responde 404 con `error.status=404` desde el modelo. 

---

## 4. Seguridad / permisos / datos → **P1/P2**

- [x] `forgot-password` con proveedor HTTP opcional (`EMAIL_API_URL`/`EMAIL_API_KEY`/`EMAIL_FROM`/`FRONTEND_URL`) + formulario en `LoginPage`; token nunca en la respuesta. 
- [ ] `notificaciones` permiso + `requireEmpresa` + `usuario`. `STOCK_BAJO`/`PLAN`. `leida`. 
- [ ] `PATCH /auth/password` + `forgot`… `Auditoria`. 
- [ ] `authMiddleware` **no revocación/refresh**; `JWT_EXPIRES_IN`. `permisos` en JWT re-validados pero… `me` re-lee. `plan` no en JWT. 
- [x] Notificaciones con tiempo real por SSE. 
- [x] `empresa.eliminar` limpia `password_resets` y `notificaciones` además del resto. 
- [ ] `docs`… `isGuest`. `guest`. 
- [ ] `simulatePro` **frontend local** + `isPro` (backend protege; UI puede confundir). `patchEmpresa`. 
- [ ] `roles` **globales** vs por empresa. `DESARROLLADOR/DEVELOPER`. `EDITOR`. `PERMISOS`. 
- [ ] `auditoria` sin UI + `pg-mem` no-op. `LOGIN/USUARIO_CREADO/PLAN_ACTUALIZADO/VENTA_*`. 
- [ ] `es_casa`. `DESARROLLADOR` `empresa_id`. `requireEmpresa`. 
- [ ] **`zod` validate solo `/api/auth`.** Extender a todos los endpoints. `validate`. 
- [ ] `rate-limit` `/api/*`. `helmet`. `requestId`. `logger`. `size`. `timeout`. 
- [ ] **`CORS` localhost always + `*`.** 
- [ ] `pbkdf2_sha256` legacy + `mysql2` shim + `conexion`… `pool`. 
- [ ] `migrate`. `pg-mem`. `auditoria pg-mem`. 

---

## 5. Funcionalidades nuevas → **opciones** (nada aplicado) **P2/P3**

### POS / facturación
- [x] **Facturación electrónica**: adaptador HTTP configurable (`DIAN_API_URL`/`DIAN_API_KEY`), migración `0010` (cufe/qr/estado/respuesta), `facturacion.service`, ticket con CUFE/QR reales. *(Requiere proveedor autorizado para uso real; sin configurar emite factura local.)* 
- [x] Devoluciones parciales + nota crédito: migración `0012`, `POST /ventas/:id/devolucion`, `GET /ventas/:id/devoluciones`, UI en modal de factura. 
- [x] Pagos mixtos: migración `0011_venta_pagos`, validación de suma, `GET /ventas/:id` con `pagos`, UI en POS y detalle en ticket. *(cierre de caja/arqueos formales siguen pendientes; `resumen-dia` ya existe.)* 
- [x] IVA configurable por empresa (`iva_tasa`, migración `0013`, congelada en cada venta) + edición en CompaniesPage y ticket/factura dinámicos. 
- [ ] **Factura PDF/ticket** cliente; `printInvoice`, `exportInvoiceCsv`. `InvoiceTicket`. 

### Inventario
- [ ] `movimientos_inventario` + `0003 historial` **sin UI**; `ENTRADA/SALIDA/AJUSTE` sin endpoint; **Kardex**; `Ajuste`, `proveedor`, `costo`. 
- [x] Kardex: `GET /api/productos/:id/movimientos` + botón y modal en `InventoryPage`. 
- [ ] **`historial_productos`/`historial`**… `PRODUCTO_DESACTIVAR`, `forzar`. `General`. `PRD`. 
- [x] Escáner con cámara (`CameraScanner` + `BarcodeDetector` cuando existe). 
- [ ] **Importar Excel**: robusto; exportar/importar `movimientos`; `PLAN_FREE`; `chunks`. `plantilla`. `errores`. 
- [ ] **XLSX/CSV**… `PDF`. `notificaciones stock`. 

### Turnos
- [x] Copiar semana anterior en `TurnosPage` (`POST /turnos/asignar`). 
- [ ] **Copiar semana, plantillas, bloqueos, ausencias, conflictos, horas/overtime, `PDF`, `notificaciones`.** `PROGRAMADO/EN_CURSO/CERRADO`. 

### Empresas / multitenant / usuarios
- [ ] `FREE/PRO`, `plan_vence`, `limite`, `empresa` fiscal, `es_casa`, `roles` global. 
- [x] **MFA (TOTP)** implementado (migración `0015`, `totp.js`, `/auth/mfa/*`, login con código, UI en Shell). *Invitaciones/activación, `PLATFORM_OWNER`, `impersonation`, `dominio`, `schema-per-tenant` siguen pendientes. 
- [ ] `POST /usuarios` sin público. `LIMITE_*`. `empresa_id`. 

### Reportes / exportaciones
- [ ] `dashboard`, `inventario`, `resumen-dia`, `comparar`, `XLSX`. 
- [ ] **CSV, PDF, filtros, `por categoría/usuario/método/empresa`, histórico, programados, `email`, `notificaciones`, `auditoria`, `REPORTE_EXPORTAR` no plan, `empresa`.** `ANULADA`. 

### Notificaciones / chatbot / app móvil
- [x] `notificaciones` UI: campana en `Shell` + `api.notificaciones` + `NotificationsBell` (contar, listar, marcar leída/todas). 
- [x] `POST /api/chat` implementado (KB estática con rate-limit); el widget ya no cae al 404. 
- [x] PWA básica: `manifest.webmanifest` + `sw.js` + registro en ambas entradas. *(`/api/app/*` sigue placeholder; sin app nativa.)* 
- [ ] `forgot-password` en UI. `contacto`. `isGuest`. 

### UX / frontend
- [x] URLs por hash (`#/ventas`, etc.) en `App.tsx` + `hashchange`; sin react-router. 
- [x] `ComingSoonPage` removida. `notificaciones` UI implementada. `noUnused*` pendiente. 
- [ ] **Cablear/quitar** `ConfirmDialog/PromptDialog/Table/Pagination/Tabs/PageHeader/Tooltip/Tag/KpiCard/PanelBox`. `Modal` en `Turnos`. 
- [ ] `simulatePro`. `isGuest`. `loading`, `toast`, `invalidation`, `staleTime`, `keys`. 
- [ ] `histograma/dispersion`. `aria`, `móvil`, `i18n`, `dark`. `favicon`. `Vite7→6`. `FontAwesome`. `formatMoney`. `PDF`. `pantalla cliente`. `fullscreen`. 

### API / backend
- [ ] `zod` global. `GET /api` completo. `notificaciones`. `pagination`. `empresa_id`. `requestId`. `logger`. `helmet`. `rate-limit`. `health`. `migrate`. `check`. `smoke`. **`OpenAPI`.** `docs/API`. `Venta`,`conexion`,`pool` mysql2→limpiar. `mysql2`,`pglite`,`legacy`. 

### Calidad / tests / operación
- [x] `pnpm test` (`node --test`) con 4 tests + `pnpm typecheck`; smoke en CI. *(faltan tests de venta/invoice/turnos.)* 
- [x] ESLint 10 + typescript-eslint (`pnpm lint`) en CI. 
- [x] CI con migrate funcionando, tests, lint, typecheck, build y jobs `api`/`web`/`docker`. 
- [ ] `backup.sh`, `deploy.sh`, `systemd`, `nginx`, `TLS`. `MIGRATE_ON_BOOT`, `seed-prod`, `LOG_LEVEL`, `TZ`, `Auditoria`. `.env*`. `.gitignore`. `LICENSE`. 

---

## 6. Documentación → **qué falta en README / qué agregar** 

### Root `README.md`
- [ ] **Quick-start pg-mem FALSO.** `cp .env.example .env` "ya funciona de fábrica con pg-mem"; `.env.example` **sin `USE_PG_MEM`**; `pnpm migrate` no-op; `migrateOnBoot`; `pg-mem` devDep; `migrate.js` no usa pg-mem; `DATABASE_URL` PG.
- [ ] `pnpm migrate` no-op → `migrateOnBoot`/`migrate.up()` **o arreglar `main()`**. `migrateOnBoot`. `MIGRATE_ON_BOOT`. `migrate + seed` orden. 
- [x] `DEV_PASSWORD` aclarado en README + `.env.example`. Unificar. `CLAVES_DE_EJEMPLO`. 
- [x] `--env-file .env.prod` en comandos Docker + `.gitignore` ignora `.env.prod`/`.env.production`. Una sola plantilla. 
- [x] Scripts listados en README (`dev:api`, `dev:web`, `check:api`, `migrate`…). `check`→**`check:api`**; `dev:api`,`dev:web`,`build:web`,`preview:web`,`start:api`,`migrate:status`,`seed:prod`,`smoke`,`typecheck`; root `pnpm check`/`seed:dev`/`smoke`/`test`/`lint` no existen; `pnpm migrate`→`pnpm -C backend migrate`; `pnpm build`=frontend. 
- [ ] **Estructura incompleta.** `deploy/`,`.github`,`backend/api`,`backend/scripts`(+`backup`,`seed-prod`,`smoke`,`migrate-mysql`…),`frontend README`,`docs`,`dist`,`LICENSE`,`.nvmrc`,`.dockerignore`,`docker-compose*`,`backend/vercel`,`envs`. 
- [ ] **Sin CI.** `@.github/workflows/ci.yml`. 
- [ ] `mysql2`, `migración MySQL→PG`, `schema-guard`, `PLAN §x`, `legacy`. 
- [ ] `seed:dev` realmente `runSeedDev` (KAJA `es_casa`, PRO, 8 productos, 10 ventas, **resetea** dev user) vs `seed-prod` no destructivo. `pg-mem`. `MIGRATE_ON_BOOT`. 
- [ ] `"facturación"` vs sin DIAN electrónica. `"chatbot"` vs estático. `"app móvil"`… 
- [ ] `frontend/public` descripción; `favicon`. repo `KAJA-POS`. 
- [ ] `PRO`/`FREE`, `notificaciones`, `forgot-password`, `guest`, `VITE_*`, `prod` web `80`/dev `8080`, `api health`, `backup`, `deploy`. `NOTA pg-mem`. 
- [ ] `pnpm smoke`, `check`, `typecheck`, `migrate:status`. `Node22`. `pnpm install`. `CI=true`. 

### `backend/README.md`
- [ ] **"Convive con backend legacy"** / `backend/` legacy no existe. 
- [ ] **"Siguiente paso: portar routers… `/api`→`:3000`"** vs real portado + **`:3001`**. Vite proxy `http://localhost:3001`. 
- [ ] `pnpm -C backend migrate` **no-op** + "crea esquema". **`migrateOnBoot`/`MIGRATE_ON_BOOT`, `migrate.up()`, arreglar `main`.** `migrate + seed:dev` siempre. `schema_migrations`. 
- [ ] `PostgreSQL 15+` vs pg-mem + root. `USE_PG_MEM`. `MIGRATE_ON_BOOT`. `LOG_LEVEL`. 
- [ ] `docker compose up --build` desde `backend/` vs compose en **raíz**. **web `8080` vs `80`.** prod/dev. `MIGRATE_ON_BOOT`. `seed:prod`. `NODE_ENV`. 
- [ ] **`mysql2` adaptador + "147 llamadas" + `PLAN §5.6` + `ON DUPLICATE KEY UPDATE`/`GROUP_CONCAT`/`FIELD`/`IN (?)`/backticks/`ENGINE=InnoDB`** vs real **`ON CONFLICT`,`string_agg`,`=ANY`,PostgreSQL** + `pool` + sin `mysql2`. 
- [ ] **`backend package.json description`** stale (mysql2 legacy). `backend/database`,`schema-guard`. 
- [ ] **Árbol incompleto.** `routes`,`controllers`,`services`,`models`,`middlewares`,`config/{env,secretos,conexion}`,`utils`,`scripts/*`,`api`,`vercel`,`migrations 0003-9`,`.env*`,`Dockerfile`. `src/db/pool`… 
- [ ] `pnpm check` vs root `check:api`. `seed-dev idempotente` vs reset/demo. `Node22`. 

### `docs/API.md`
- [x] **`docs/API.md` `PATCH /auth/password`** corregido. *(resto de la API sigue pendiente.)* 
- [x] **`docs/API.md` forgot/reset añadidos** + nota de rate-limit. (resto de la API sigue pendiente.) 
- [ ] **Quitar `Ver contrato completo en el plan de migración §4`** (**no hay `PLAN.md`**) o incluirlo. 
- [ ] **`/api/empresas`, `/api/usuarios`, `/api/roles`, `/api/categorias`, `/api/productos`(+`plantilla`,`importar`,`scanner`), `/api/ventas`(+`anular`), `/api/turnos`(+`asignar`,`empleados`,`PUT`), `/api/reportes`, `/api/exportaciones`.** 
- [ ] **`/api/notificaciones`. `/api/app/status`,`POST /api/app/sync`. `GET /api/health`. `GET /api`. `404`.** 
- [ ] **`GET /api` `endpoints`.** 
- [ ] **Error `{mensaje,codigo,requestId}`,`413`,`500`,`429`,`401`,`403`,`404`,`400`,`409`.** `codigo`. `requestId`. 
- [ ] **Permisos por ruta.** `requirePermission`,`soloDesarrollador`,`gestionarEmpresa`,`soloAdministrador`,`requireEmpresa`,`requirePlan('PRO')`,`LIMITE_*`,`PLAN_REQUIERE_PRO`,`FACTURA_DUPLICADA`. 
- [ ] `empresa_id`. `es_casa`. `fiscal`. `IVA19`,`metodo_pago`,`numero_factura`,`EMITIDA/ANULADA`,`ANULACION_VENTA`,`STOCK_BAJO`. `PUT` vs `PATCH`. `PATCH /auth/password`. `soloDesarrollador`. 

### `docs/PERMISOS.md`
- [ ] **Línea 7 bypass** → backend solo `DESARROLLADOR/DEVELOPER`. `ADMINISTRADOR` 19 permisos (no `EMPRESA_CREAR/EDITAR`); `EDITOR`; `frontend isPrivileged`. 
- [ ] `plan` en BD (backend; `simulatePro` frontend local; `PRO`≠…; `plan_vence`→FREE). 
- [ ] **PRO solo `/api/turnos`; `LIMITE_USUARIOS/PRODUCTOS`; exportaciones no plan.** `TURNO_GESTIONAR`. `requirePlan`. 
- [ ] `POST /notificaciones`; `DELETE /ventas` `soloAdministrador`; `gestionarEmpresa`; `empresa_id` dev; `es_casa`; `no público`. `PATCH`… `PUT`. `roles` global. 

### `docs/DESPLIEGUE.md`
- [ ] **Env table.** `NODE_ENV`,`JWT_EXPIRES_IN`,`DEV_USER`,`PLAN_*`,`MIGRATE_ON_BOOT`,`LOG_LEVEL`,`USE_PG_MEM`,`TZ`,`PORT/HOST`,`POSTGRES_*`,`JWT_SECRET`. 
- [ ] `JWT_SECRET≥32` vs 96/64 placeholder. `.env.example`. 
- [ ] **`.env.prod` no `env_file`**; `backend/.env.production.example`; `.gitignore`. **Una plantilla.** 
- [ ] **`MIGRATE_ON_BOOT` conflicts.** prod `false` vs compose `true`+`migrate up`+`migrate.js`; `pnpm migrate` no-op. `CI`. 
- [ ] `PG_POOL_MAX`. `POSTGRES_PASSWORD`. `DATABASE_SSL`. `POSTGRES_USER/DB`. 
- [ ] **`.env.production.example` `DEV_PASSWORD=CambiaEstaClaveSegura123` falla `env.js` prod**; `CLAVES_DE_EJEMPLO`; `JWT_SECRET` placeholder. 
- [ ] `PLAN_FREE_*`. `PG`. `Node22`. `pnpm`. 
- [ ] **Vercel**: `MIGRATE_ON_BOOT=false`, `api/index`, `api/legacy-serverless`, `deploy/legacy-vercel`, `frontend/vercel`, **legacy vs soportado.** Una opción. 
- [ ] **Stale "Limpieza post-migración".** 
- [ ] **`deploy/`, CI, `seed:prod`, `smoke`, `migrate:status`, `check`, `backup`, `backup.sh`, `deploy.sh`, `systemd`, `nginx`, `TLS`, `443`, `/landing`.** 
- [ ] `migrate` no-op. `pnpm`. `MYSQL`… `schema-guard`. `backend/` legacy… 

### `docs/ARQUITECTURA_PLATAFORMA_MULTITENANT.md`
- [ ] **Roadmap ok; "Estado actual" falso.** 
- [x] `docs/ARQUITECTURA`: MySQL→PostgreSQL. `pg`. `schema-guard.js`→**nada**; `migrate`/`migrateOnBoot`; `0001..0009`. 
- [x] `docs/ARQUITECTURA`: `MYSQL_SSL`→`DATABASE_SSL`. `POSTGRES...`. `DATABASE_SSL`. `pg-mem`. 
- [ ] **roles 6 + `EDITOR`,`DEVELOPER`.** `POST /usuarios`. `permisos 21`. 
- [ ] **plan enforcement** solo `requirePlan('PRO')` `/api/turnos` + `LIMITE_*`; **no exports**; `plan_vence`. 
- [ ] `es_casa`. `notificaciones`. `password_resets`. `auditoria`. `fiscal`. `historial`. `DESARROLLADOR` `empresa_id`. `empresa_id`. `requireEmpresa`. 
- [ ] `mysql2` stub. `pbkdf2`. `conexion`. `migrate`. `MIGRATE_ON_BOOT`. 
- [ ] **No `MFA`,`PLATFORM_OWNER`,`impersonation`,`invitaciones`,`dominio`,`schema-per-tenant`,`audit`,… (futuro).** 

### `.env.example` / `.env.production.example` / `frontend/.env.example`
- [x] `.env.example` con `USE_PG_MEM`,`MIGRATE_ON_BOOT`,`LOG_LEVEL` + EMAIL_*. `.env.production`… 
- [ ] `.env.example` `DATABASE_URL postgres:postgres` vs `kaja:kaja` vs `@db`. `JWT_SECRET` `96-hex`. `PG_POOL_MAX`. `TZ`. `JWT_EXPIRES_IN`. `DEV_USER`. `NODE_ENV`. `PORT/HOST`. 
- [x] `PLAN_FREE_MAX_PRODUCTOS` unificado a 50. `PLAN_FREE_MAX_USUARIOS`. **hardcoded `2000`.** 
- [ ] `DEV_PASSWORD` `CambiaEstaClave123`/`CambiaEstaClaveSegura123`/`DevPassword123`; **`CambiaEstaClave*` prod bloqueada `env.js`.** `README`. 
- [ ] `.env.production.example` `MIGRATE_ON_BOOT=false` vs compose `true`. `PG_POOL_MAX 3` vs `10`. `Supabase`. `Vercel`. `DATABASE_SSL`. `USE_PG_MEM=false`. `DEV_PASSWORD`. 
- [ ] `frontend/.env.example` + `VITE_PROXY_TARGET`. `VITE_API_URL`. 
- [x] `.gitignore` ignora `.env.prod` / `.env.production`. 

### Otros
- [x] `frontend/README.md` creado. **`docs/CI`** no existe. **`docs/deploy`** no existe. **raíz `.env` template compose.** `LICENSE`. `CONTRIBUTING`. `CHANGELOG`. 
- [ ] `backend package.json description`. `app.js GET /api`. `turno.routes`. `migrate`… `Vite7`. 
- [ ] `GET /api`… `notificaciones`. `PATCH`… 

---

## 7. Calidad, tests, operación → **checklist**

- [ ] `pnpm install` reparar **`node_modules` rotos** (junctions → `F:\PROYECTO KAJA\...` inexistente; `Cannot find module 'dotenv'`).
- [ ] **pnpm v11 `verifyDepsBeforeRun`** intenta `pnpm install`+purgar; `CI=true`. `pnpm -C backend check` no-TTY. 
- [ ] **Node 22** (`.nvmrc`, `engines`, Docker, CI) vs aquí Node 24. 
- [ ] `pnpm@11.18.0`. `pnpm-lock`. `frozen-lockfile`. 
- [ ] `pnpm check`, `pnpm typecheck`, `pnpm build`, `pnpm smoke`, `pnpm migrate`, `pnpm seed`. 
- [ ] `pnpm test`. `lint`. `noUnused`. **`noUnused*` no atrapa exports muertos.** 
- [ ] `smoke.js`. `seed`. `backup`. `migrate`. `CI`. 
- [ ] `node_modules`/`dist`/`.env`/`.kombai`. `.gitignore`. `.dockerignore`. 
- [ ] `backend/.env` untracked. `.env*`. `secrets`. `JWT`. `DEV_PASSWORD`. `CLAVES_DE_EJEMPLO`. `DATABASE_URL`. 
- [ ] `.gitignore` `.env.prod`. `.env.production`. 
- [ ] `backup.sh`, `deploy.sh`, `systemd`, `nginx`, `TLS`, `MIGRATE_ON_BOOT`, `seed-prod`, `LOG_LEVEL`, `TZ`, `CI`, `deploy`. 
- [ ] `docker-compose` orden + `MIGRATE_ON_BOOT` + `seed` + `check`. `PG16`. `PG_POOL`. `443`. `env_file`. `DEV_PASSWORD`. `JWT`. 

---

## 8. Entorno / repo (no es código de app)

- [ ] **`node_modules`**: junctions/symlinks a **`F:\PROYECTO KAJA\...` inexistente**; `Cannot find module 'dotenv'`; `pnpm install`. (No es repo; no commit.)
- [ ] `pnpm -C backend check` no funciona sin reinstalar + `CI=true`. 
- [ ] Node 24.18.0 real vs Node22. 
- [ ] `F:\PROYECTO KAJA` ruta vieja. 
- [ ] `git status` clean; `main`. no commits. 

---

## 9. Fases sugeridas (no aplicado)

- [ ] **Fase 0 (horas):** arreglar `migrate main()`, re-`pnpm install`, Node22, `CI=true`, `.gitignore`, `pnpm smoke`.
- [ ] **Fase 1 (días):** bug `NaN crearProducto`, `PERMISOS.md`, `PATCH /auth/password`, `GET /api`, `notificaciones` permiso, unificar `PLAN_FREE_*`,
      quitar `migrate stub`/`legacy`/`ComingSoonPage`/exports muertos.
- [ ] **Fase 2 (docs):** `README`, `backend README`, `docs/API` completo, `DESPLIEGUE`, `ARQUITECTURA`, `.env*`, `frontend README`, `CI`, `deploy`, `PLAN`. 
- [ ] **Fase 3 (funcional):** `notificaciones` UI, `forgot-password` email, `PUT /turnos` completo, `movimientos` UI, `exports`/`PRO`, `PRO gating`, `zod` global, `router`, tests/lint. 
- [ ] **Fase 4 (estratégico):** DIAN/e-factura vs renombrar, pagos mixtos/cierre de caja, `chatbot LLM`, **KAJA APP móvil**, `MFA`/`PLATFORM_OWNER`/invitaciones, `schema-per-tenant`. 

---

## Apéndice A. Lo que está bien (no romper)

- **Seguridad**: `helmet`,`cors`,`requestId`,`12mb`,`trust proxy`,`rate-limit`,`zod`,`bcrypt12`,`JWT`+re-validación BD, `solo*`,`requireEmpresa`,`requirePlan`, `empresa_id` por JWT no cliente, `scanner` no cross-tenant, `es_casa`, `migrations` txn, `pool`, `auditoria`, `logger`, `no public register`, `password_resets` hasheado, `pbkdf2`. 
- **`Venta`** txn+stock+IVA+anulación+retry+409+`Auditoria`. **`Producto`** merge+auto+soft/hard+`movimientos`. **`InventarioImportService`.** **`Turno.asignar`.** **`Rol.actualizar`.** **`Empresa`.** 
- **Roles/permisos 6+21.** `can/isPrivileged/isDeveloper/isPro`. **Reportes + XLSX.** `resumen-dia`. 
- **Dos entradas + landing + chatbot + calculadora + `AppScreens`.** 
- **CI + smoke + seeds + Docker + deploy + docs.** 
- `pnpm`. `gitignore`. `dockerignore`. `nvmrc`. `TZ`. `pg-mem`+PG. `migrate`+`0001..0009`. 

## Apéndice B. Archivos clave

- Backend: `backend/src/app.js`,`server.js`,`check.js`,`config/*`,`db/pool.js`,`db/migrate.js`,`routes/*`,`controllers/*`,`models/*`,`middlewares/*`,`services/*`,`utils/*`,`api/index.js`,`Dockerfile`,`package.json`,`db/migrations/0001..0009`,`scripts/{seed-dev,seed-prod,smoke,backup.sh}`,`vercel.json`.
- Frontend: `frontend/src/main-*`,`panel/App`,`panel/layout/Shell`,`panel/pages/*`,`panel/components/*`,`panel/hooks/*`,`panel/store/*`,`lib/*`,`landing/*`,`styles`,`public/*`,`panel/index.html`,`landing/index.html`,`index.html`,`vite.config.ts`,`tsconfig`,`Dockerfile`,`nginx.conf`,`.env.example`.
- Raíz/docs: `README.md`,`backend/README.md`,`docs/{API,PERMISOS,DESPLIEGUE,ARQUITECTURA_PLATAFORMA_MULTITENANT}.md`,`docker-compose*.yml`,`docker-compose.prod`,`.github/workflows/ci.yml`,`deploy/*`,`backend/.env.example`,`backend/.env.production.example`,`frontend/.env.example`,`.gitignore`,`.dockerignore`,`.nvmrc`,`package.json`,`pnpm-workspace.yaml`,`pnpm-lock.yaml`,`.env*` (backend `.env` untracked).
