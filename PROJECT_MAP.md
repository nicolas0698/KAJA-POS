# KAJA POS — Mapa completo del proyecto

## 1. Resumen ejecutivo

**KAJA** es un sistema web de gestión empresarial / POS. Permite administrar empresas, usuarios, roles y permisos, catálogo, inventario, ventas, facturación, pagos mixtos, IVA, preventas por mesa, compras a proveedores, devoluciones, cierres y arqueo de caja, turnos, notificaciones, reportes, exportación Excel, MFA, recuperación de contraseña, chatbot básico, modo invitado, cola offline y sincronización de ventas.

Arquitectura:

```text
React 19 + Vite + TypeScript + Tailwind CSS v4
        │
        │ HTTP JSON / FormData / SSE
        ▼
Express 5 API + JWT + zod + multitenant
        │
        │ pg / pg-mem
        ▼
PostgreSQL 15+ / 16 + SQL migrations versionadas
```

Monorepo **pnpm workspaces**:

- `frontend/` → `@kaja/web`
- `backend/` → `@kaja/api`
- paquete raíz `kaja`

Node.js **22+**. `.nvmrc` = `22`. pnpm `11.18.0`. Node `>=22`. Licencia **ISC**.

## 2. Estructura raíz

```text
KAJA-POS/
├── .dockerignore                 # excluye .git, node_modules, dist, *.md, .env*, docs, .kombai
├── .gitignore                    # secretos, node_modules, dist, temporales, .kombai/
├── .nvmrc                        # Node 22
├── .github/workflows/ci.yml      # CI GitHub Actions
├── README.md                     # documentación principal
├── PROJECT_MAP.md                # este mapa completo
├── package.json                  # workspace root + scripts
├── pnpm-workspace.yaml           # paquetes frontend/backend + allowBuilds esbuild
├── pnpm-lock.yaml                # lockfile pnpm
├── docker-compose.yml            # Docker local: db + api + web
├── docker-compose.prod.yml       # override producción
├── backend/
├── frontend/
└── deploy/
```

No source en `node_modules/`, `.git/`, `frontend/dist`, `backend/dist`, `.kombai`. `frontend/dist` es artefacto de build; `node_modules` no se documenta archivo por archivo. `.kombai` fue eliminado. `.dockerignore` tiene `*.md`, así que `PROJECT_MAP.md` no entra en imágenes Docker.

### `package.json` raíz

Scripts:

- `dev`: API + Web con `concurrently`
- `dev:api`
- `dev:web`
- `build`, `build:web`
- `preview:web`
- `start:api`
- `migrate`
- `check:api`
- `test`: backend tests + frontend typecheck
- `lint`: frontend lint

### `docker-compose.yml`

**Local, no producción.**

- `db`: PostgreSQL 16, `kaja/kaja`, puerto `5432`, volumen `kaja-pgdata`, healthcheck.
- `api`: build `backend/Dockerfile`, `NODE_ENV=development`, `TZ=America/Bogota`, `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS`, `PLAN_FREE_*`, `DEV_*`, puerto `3001`. Comando: `migrate && seed-dev && check && server`.
- `web`: build `frontend/Dockerfile`, puerto `8080:80`.

### `docker-compose.prod.yml`

Override producción:

- DB no expone puertos, `POSTGRES_*` reales, restart always.
- API `NODE_ENV=production`, `USE_PG_MEM=false`, `MIGRATE_ON_BOOT=false`, puerto `127.0.0.1:3001`, comando `migrate && seed-prod && check && server`.
- Web restart always, `80`/`443`.
- Requiere `.env.prod`; plantilla `backend/.env.production.example`.

## 3. Backend `backend/`

### Archivos de paquete y entorno

- `backend/package.json` — `@kaja/api`, Express 5, Node 22. Scripts: `dev`, `start`, `migrate`, `migrate:status`, `seed:dev`, `seed:prod`, `smoke`, `check`, `test`. Dependencias: `bcryptjs`, `compression`, `cors`, `dotenv`, `exceljs`, `express`, `express-rate-limit`, `helmet`, `jsonwebtoken`, `multer`, `pg`, `zod`. Dev: `pg-mem`.
- `backend/.env.example` — plantilla no secreta. `USE_PG_MEM=true`, `DATABASE_URL`, `DATABASE_SSL`, `JWT_SECRET`, `DEV_USER`, `DEV_PASSWORD`, `ALLOWED_ORIGINS`, `TZ=America/Bogota`, `PLAN_FREE_*`, `EMAIL_*`, `DIAN_*`.
- `backend/.env.production.example` — producción. `USE_PG_MEM=false`, `MIGRATE_ON_BOOT=false`, `DATABASE_SSL`, `JWT_SECRET`, `DEV_*`, `ALLOWED_ORIGINS`, `TZ`.
- `backend/.env` — **local ignorado, no se imprime ni se commitea**.
- `backend/Dockerfile` — imagen Node 22 Alpine, pnpm frozen lockfile, prod filter `@kaja/api`, copia backend, `PORT=3001`, `USER node`, healthcheck `/api/health`, `node src/server.js`.
- `backend/vercel.json` — serverless Vercel `api/index.js`, rutas todas a `api/index.js`, `NODE_ENV=production`.
- `backend/api/index.js` — entrypoint serverless. `TZ=America/Bogota`, `module.exports=createApp()`, sin `listen`, migraciones en CI/pre-deploy.

### `backend/src`

- `app.js` — `createApp()`. Helmet, CORS, compression, `requestId`, JSON/urlencoded `12mb`, `/api/health`, `/api`, monta rutas `/api/*`, puente móvil `/api/app/status`, `/api/app/sync`, 404 `/api`, error handler JSON. No `listen`.
- `server.js` — `TZ`, crea app, espera `ready`, `migrateOnBoot`, `app.listen`, `SIGINT/SIGTERM`, `pool.end`, `EADDRINUSE`, `unhandledRejection`.
- `check.js` — verifica conexión, `version()`, tablas públicas, tablas requeridas `empresas`, `usuarios`, `roles`, `permisos`, `productos_producto`, `ventas`, `pool.end`.
- `config/env.js` — configuración central; producción falla si faltan `DATABASE_URL`, `JWT_SECRET`, `DEV_PASSWORD`; `JWT_SECRET>=32`; `DEV_PASSWORD` no ejemplo; defaults locales; `allowedOrigins`; `migrateOnBoot`; `TZ`/`NODE_TZ`.
- `config/conexion.js` — reexporta `query`, `getConnection` del pool.
- `config/secretos.js` — `JWT_SECRET`, `JWT_EXPIRES_IN` desde `env`.
- `db/pool.js` — adaptador `pg` estilo `mysql2`; `?`→`$n`; `RETURNING *` en INSERT; `[rows]`; `insertId`, `affectedRows`; transacciones; `pg-mem`; `USE_PG_MEM=true`; migra todo y seed dev; remueve funciones/triggers no soportados; `ready`; `pool.end`; `TZ`.
- `db/migrate.js` — runner SQL. `schema_migrations`, transacción por migración, `up`, `status`, `main`; `MIGRATE_ON_BOOT`; `node src/db/migrate.js up/status`.

### `backend/src/routes` — 16 routers

Todos montados en `app.js`. `auth` no permite registro público; resto usa `authMiddleware`; multitenant `empresa_id`; permisos; `requirePlan('PRO')` donde aplica.

- `auth.routes.js` — `/login`, `/company-login`, `/forgot-password`, `/reset-password`, `/me`, `/password`, `/mfa/*`; rate limit credenciales `10/15min`; zod; no registro público.
- `categoria.routes.js` — `GET`, `POST`, `PUT`, `PATCH /estado`; `CATEGORIA_*`.
- `chat.routes.js` — `POST /`; rate limit `30/min`; chatbot no IA.
- `cierre.routes.js` — `GET /`, `GET/POST /arqueo`, `POST /`; `VENTA_VER`; `/api/caja`.
- `compra.routes.js` — facturas de compra; `POST` solo admin; `GET /`, `GET /:id` con `COMPRA_VER`; `GET /:id` incluye `detalles` que se compró; `empresaObjetivo`; inventario +1; notificación.
- `empresa.routes.js` — `GET`, `POST`, `PUT`, `PATCH /estado`, `DELETE`; `EMPRESA_VER`; crear/borrar solo desarrollador; `gestionarEmpresa`.
- `export.routes.js` — `GET /ventas.xlsx`, `/inventario.xlsx`, `/usuarios.xlsx`; `REPORTE_EXPORTAR`.
- `inventario.routes.js` — `POST /ajuste`; `INVENTARIO_AJUSTAR`; `empresaObjetivo`; transacción; stock no negativo.
- `notificacion.routes.js` — SSE `/stream` con token query; `GET`, `/count`, `/leer-todas`, `/leida`, `DELETE`, `POST`; eventos `cambios`.
- `preventa.routes.js` — mesas; `PREVENTA_VER`, `PREVENTA_CREAR`, `PREVENTA_CERRAR`; `PUT/PATCH`, `/cerrar`, `/cancelar`.
- `producto.routes.js` — productos; `PRODUCTO_*`; `/plantilla`, `/importar`, `/eliminar-masivo`, `/:id/movimientos`, `/scanner`; multer memory 10 MB.
- `reporte.routes.js` — `/dashboard`, `/inventario`, `/resumen-dia`; `REPORTE_VER`.
- `rol.routes.js` — roles globales; `GET` `USUARIO_VER`; `PUT` `USUARIO_EDITAR` + `soloDesarrollador`.
- `turno.routes.js` — `TURNO_GESTIONAR` + `requirePlan('PRO')`; `GET/POST/PUT/PATCH/DELETE`, `/asignar`, `/empleados`.
- `usuario.routes.js` — `USUARIO_*`; `GET/POST/PUT/PATCH`, `/password`, `DELETE` `soloDesarrollador`.
- `venta.routes.js` — `VENTA_*`; `POST`, `GET`, `GET /:id`, `PATCH /anular`, devoluciones, `DELETE`, `DELETE /purgar`; `soloAdministrador`; anulación lógica; purga física solo anuladas.

### `backend/src/controllers` — 15 controladores

Solo HTTP, validación, llamadas a servicios/modelos, respuestas `{mensaje,...}`.

- `auth.controller.js` — login, company login, me, change password, forgot/reset password, MFA; `password_actual`; token reset SHA-256 1h; no token en respuesta; correo opcional.
- `categoria.controller.js` — listar/crear/actualizar/cambiarEstado.
- `chat.controller.js` — `POST` `message` → `{reply}`; KB local.
- `cierre.controller.js` — crear/listar/arqueo preview/guardar arqueo.
- `devolucion.controller.js` — crear/listar devoluciones.
- `empresa.controller.js` — listar/crear/actualizar/cambiarEstado/eliminar.
- `export.controller.js` — Excel ventas/inventario/usuarios.
- `notificacion.controller.js` — listar/contar/marcarLeida/marcarTodas/eliminar/eliminarTodas/crear.
- `preventa.controller.js` — mesas/obtener/abrir/editar/cancelar/cerrar.
- `producto.controller.js` — productos, crear, actualizar, movimientos, eliminar, eliminarMasivo, importar, plantilla, scanner.
- `reporte.controller.js` — dashboard/inventario/resumenDia.
- `rol.controller.js` — listar/actualizar.
- `turno.controller.js` — listar/crear/actualizar/cambiarEstado/eliminar/asignar/empleados.
- `usuario.controller.js` — listar/crear/actualizar/cambiarEstado/cambiarPassword/eliminar.
- `venta.controller.js` — crear/listar/obtener/anular/eliminar/purgar.

### `backend/src/services` — 15 servicios

Reglas de negocio, transacciones, externos.

- `auditoria.service.js` — `registrar`; no rompe operación; `pg-mem` omite auditoría.
- `auth.service.js` — login; bcrypt + Django `pbkdf2_sha256`; timing; permisos; JWT; MFA; company login; change password; sincroniza `empresas.password_hash`; defaults roles; plan.
- `empresa.service.js` — crear empresa + admin transacción; borrar empresa cascade manual; no borrar `es_casa`; solo inactiva; usuarios quedan sin empresa; plan/fiscal.
- `export.service.js` — ExcelJS; estilos; `ventas`, `inventario`, `usuarios`.
- `facturacion.service.js` — facturación electrónica adaptador HTTP; `DIAN_API_URL/KEY`; `cufe`, `qr`, estado; local si no proveedor; persiste.
- `inventario.service.js` — `ajustarStock`, `ajustarInventario`; `FOR UPDATE`; no stock negativo; `movimientos_inventario`; `roundMoney`.
- `inventario-import.service.js` — Excel import; plantilla; parse/valida; crea/actualiza; categorías; `exceljs`.
- `notificaciones-events.service.js` — `EventEmitter`; señal `cambios`; sin datos sensibles.
- `plan.service.js` — plan `FREE/PRO`; `plan_vence`; `PLAN_FREE_MAX_USUARIOS`; contar usuarios activos; no plan en JWT.
- `producto.service.js` — pasarela `ProductoModel`; filtros; scanner por empresa; soft/hard delete; kardex.
- `seed-dev.service.js` — empresa casa; usuario dev; categoría General; 8 productos; 10 ventas demo; `runSeedDev`; `crearEmpresaCasa`.
- `usuario.service.js` — validar roles; bcrypt; crear/actualizar; `cambiarPassword`; sincroniza admin empresa; soft delete.
- `usuario`, `rol`, etc. no tienen archivo extra separado; los modelos proveen persistencia.

### `backend/src/models` — 14 modelos

SQL + datos.

- `categoria.model.js`
- `cierre.model.js`
- `devolucion.model.js`
- `empresa.model.js`
- `facturaCompra.model.js`
- `notificacion.model.js`
- `preventa.model.js`
- `producto.model.js`
- `reporte.model.js`
- `rol.model.js`
- `turno.model.js`
- `usuario.model.js`
- `venta.model.js`
- `categoria` etc. — todos `empresa_id`; transacciones; stock; kardex; combos; pagos; IVA; numeración; soft delete; auditoría; notificaciones. `venta.model.js` es el más grande.

### `backend/src/middlewares`

- `authMiddleware.js` — Bearer JWT; revalida usuario/empresa en BD; `req.usuario`; `401`; `503`.
- `empresaMiddleware.js` — exige `empresa_id`; desarrollador exento.
- `permisoMiddleware.js` — `requirePermission`; `soloDesarrollador`; `gestionarEmpresa`; `soloAdministrador`; OR permisos; desarrollador total.
- `planMiddleware.js` — `requirePlan('PRO')`; `codigo` `PLAN_REQUIERE_PRO`; `PLAN_*`.
- `requestId.js` — `X-Request-Id`; `req.requestId`.
- `validate.js` — zod `body`, `query`, `params`; `400 VALIDACION_FALLIDA`; reexporta `z`.

### `backend/src/utils`

- `fecha.js` — `hoyISO`, `esFechaISO`, `zonaHoraria`; `NODE_TZ`; `America/Bogota`.
- `logger.js` — JSON prod, pretty dev; `info/warn/error`.
- `paginacion.js` — `page`, `pageSize`, `limit`, `offset`; seguro; `porDefecto`, `maximo`.
- `toBool.js` — booleano estricto.
- `totp.js` — TOTP; base32; `verificarCodigo`; `otpauthUrl`; recovery codes SHA-256.

### `backend/scripts`

- `seed-dev.js` — seed dev; `DEV_USER`; `DEV_PASSWORD`; `pg-mem` no re-seed.
- `seed-prod.js` — producción sin demo; `crearEmpresaCasa`; no sobrescribir usuario existente.
- `smoke.js` — smoke E2E; `--base`; auth; reportes; CRUD; POS; idempotencia; permisos; rate limit; cleanup. **Corre contra BD dev/pruebas, no producción.**
- `backup.sh` — backup PostgreSQL `pg_dump | gzip`; Docker `kaja-db`; `DATABASE_URL`; retención `RETENCION_DIAS`; domingos; `BACKUP_DIR`; `APP_DIR`.

### `backend/test`

- `combo.test.js` — combos; stock componentes; no combo anidado; anular restaura.
- `idempotencia.test.js` — `client_uuid`; no duplica venta ni stock.
- `iva-pagos.test.js` — IVA; pagos mixtos; BANCOLOMBIA; preventa; mesas.
- `preventa-compra.test.js` — preventa; no stock antes cerrar; cancelar; factura compra; ajuste inventario; paginación; `toBool`; `requirePermission`; chat.
- `unit.test.js` — chat responder; setup; etc. Ejecuta `node --test test/*.test.js`.

## 4. Base de datos `backend/db/migrations`

SQL PostgreSQL versionado. Runner aplica `NNNN_*.sql` ordenado, una vez, transacción por archivo, registra en `schema_migrations`. No DDL al arrancar excepto `migrateOnBoot`; producción `MIGRATE_ON_BOOT=false`. `pg-mem` aplica automáticamente en desarrollo.

Convenciones: `id` identity; `activo`/`leida`/`usado` `smallint 0/1`; `timestamptz`; `numeric(12,2)`; `CHECK`; FK; índices; `empresa_id`; `set_updated_at()`; `ON DELETE` explícito; idempotencia `IF NOT EXISTS`, `ON CONFLICT`, `DROP IF EXISTS`; `schema_migrations`.

### Migraciones

- `0001_init.sql` — esquema base. Tablas: `empresas`, `roles`, `permisos`, `rol_permisos`, `usuarios`, `categorias`, `productos_producto`, `ventas`, `venta_detalles`, `movimientos_inventario`, `turnos`, `auditoria`. `set_updated_at`. PostgreSQL 15+.
- `0002_seed.sql` — seed idempotente. 21 permisos; 6 roles `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `EDITOR`, `DESARROLLADOR`, `DEVELOPER`; matriz `rol_permisos`; categoría `General`. Comentario de backfill `rol_id` sin SQL adicional.
- `0003_historial_productos.sql` — `movimientos_inventario.producto_id` nullable; FK `ON DELETE SET NULL`; conservar historial.
- `0004_empresa_casa.sql` — `empresas.es_casa`; empresa interna KAJA; no cliente; no eliminar/desactivar.
- `0005_notificaciones.sql` — tabla `notificaciones`; tipo/título/mensaje/leída; empresa; índices.
- `0006_password_resets.sql` — `password_resets`; token hash; expiración; usado; usuario/empresa.
- `0007_fix_permisos_roles.sql` — reconstruye matriz roles/permisos correcta.
- `0008_empresa_fiscal.sql` — `empresas.direccion`, `telefono`, `regimen`, `resolucion`, `prefijo`.
- `0009_permisos_por_nombre.sql` — matriz por **nombre**; `ADMINISTRADOR` todo menos `EMPRESA_CREAR/EDITAR`; `CAJERO`; `INVENTARIO`; `EDITOR`; `DESARROLLADOR/DEVELOPER`. *(si tienes cambios sin commitear, revisarlos antes)*.
- `0010_facturacion_electronica.sql` — `ventas.cufe`, `qr_data`, `dian_estado`, `dian_respuesta`, `dian_enviada_at`.
- `0011_venta_pagos.sql` — `venta_pagos`; mixtos; `empresa_id`; `venta_id`; monto; método.
- `0012_devoluciones.sql` — `devoluciones`, `devolucion_detalles`; notas crédito; `numero_nota`; motivo; total; estado; producto nullable.
- `0013_iva_configurable.sql` — `empresas.iva_tasa`; `ventas.iva_tasa`; default 19; congelado por venta.
- `0014_cierres_caja.sql` — `cierres_caja`; totales efectivo/nequi/tarjeta; `estado`; `notas`; `fecha`.
- `0015_mfa.sql` — `usuarios.mfa_secret`, `mfa_enabled`, `mfa_recovery_codes`.
- `0016_venta_client_uuid.sql` — `ventas.client_uuid`; unique `(empresa_id, client_uuid)`; idempotencia offline; NULL no colisiona.
- `0017_arqueo_caja.sql` — `cierres_caja` arqueo; `tipo`, base, contado, esperado, diferencia, otros, devoluciones, anuladas, ingresos/egresos, denominaciones, usuario.
- `0018_preventas_mesas.sql` — `mesas` 1-12 por empresa; `preventas`; `preventa_detalles`; `ABIERTA/CERRADA/CANCELADA`; no toca stock hasta cerrar; `FOR UPDATE`; no contaminar `ventas`.
- `0019_notificaciones_usuario.sql` — `notificaciones.usuario_id`; null=empresa; específico; FK cascade.
- `0020_facturas_compra.sql` — `facturas_compra`, `factura_compra_detalles`; permisos `PREVENTA_*`, `INVENTARIO_AJUSTAR`, `COMPRA_CREAR`, `COMPRA_VER`; stock +1; `precio_compra`; notificación; no `CAJERO` crear.
- `0021_preventas_aplicar_iva.sql` — `preventas.aplicar_iva`; default 1; mesas nuevas no automático en POS.
- `0022_combos.sql` — `productos_producto.es_combo`; `combo_items`; componentes; no auto-inclusión; no anidado; stock descuenta N×componente; precio combo no recalculado.
- `0023_factura_compra_ver_cajero.sql` — solo admin registra; `CAJERO` visualiza factura de compra (`COMPRA_VER`) y aumento de inventario; no `COMPRA_CREAR` para cajero; idempotente.

### Tablas finales

`schema_migrations`, `empresas`, `usuarios`, `roles`, `permisos`, `rol_permisos`, `categorias`, `productos_producto`, `combo_items`, `ventas`, `venta_detalles`, `venta_pagos`, `movimientos_inventario`, `devoluciones`, `devolucion_detalles`, `mesas`, `preventas`, `preventa_detalles`, `cierres_caja`, `facturas_compra`, `factura_compra_detalles`, `notificaciones`, `password_resets`, `turnos`, `auditoria`.

## 5. Frontend `frontend/`

### Paquete, build, entorno

- `frontend/package.json` — `@kaja/web`; React 19; React DOM; TanStack Query; Chart.js; Vite 6; TypeScript 5.7; Tailwind 4; ESLint; scripts `dev/build/preview/typecheck/lint`.
- `frontend/.env.example` — `VITE_API_URL=/api`.
- `frontend/.env` — local ignorado si existe; no commitear.
- `frontend/index.html` — raíz; `lang=es`; redirige `/landing/`.
- `frontend/landing/index.html` — landing; SEO; manifest; FontAwesome; chatbot; `main-landing.tsx`.
- `frontend/panel/index.html` — panel; no cache; manifest; fonts; FontAwesome; chatbot; `main-panel.tsx`.
- `frontend/vite.config.ts` — React + Tailwind; dev `5173`; proxy `/api`→`VITE_PROXY_TARGET||http://localhost:3001`; build multi-entry `index`, `panel`, `landing`.
- `frontend/tsconfig.json` — TS strict; ES2022; noEmit; `noUnused*`; `isolatedModules`; `moduleResolution=bundler`; `vite/client`,`node`.
- `frontend/eslint.config.js` — TS ESLint; ignora dist/public; `no-explicit-any` off; `no-unused-vars` warn.
- `frontend/Dockerfile` — multi-stage Node→nginx; copia lockfile; build `@kaja/web`; `dist`; `nginx.conf`.
- `frontend/nginx.conf` — root; `/`→`/landing/`; `/api` proxy `api:3001`; cache assets; `/panel/` fallback `/panel/index.html`; `/landing/`; no-cache HTML; gzip.
- `frontend/vercel.json` — `/api/*`→`https://kaja-api.vercel.app/api/*`.
- `frontend/src/vite-env.d.ts` — `ImportMetaEnv` `VITE_API_URL`, `VITE_PROXY_TARGET`.

### `frontend/src`

- `main-landing.tsx` — renderiza `LandingPage`; StrictMode; service worker prod.
- `main-panel.tsx` — StrictMode; `QueryClientProvider`; `ToastProvider`; `AuthProvider`; `App`; `staleTime=30s`; `retry=1`; service worker.
- `styles/tailwind.css` — Tailwind v4; tokens KAJA; base; custom utilities; landing animations; scrollbar.

### Panel `frontend/src/panel`

- `App.tsx` — rutas hash `#/...`; secciones `dashboard`, `ventas`, `mesas`, `inventario`, `ajuste-inventario`, `compras`, `turnos`, `empresas`, `usuarios`, `roles`, `developer`; login/guest; `iniciarSync`.
- `layout/Shell.tsx` — chrome; sidebar; menú por permiso; notificaciones; MFA; offline; `SECTION_META`; `Section`.
- `store/auth.tsx` — `AuthProvider`; `useAuth`; JWT; localStorage; `/auth/me`; `companyLogin`; `login`; `guestLogin`; `logout`; `resetCompany`; `can`; `isDeveloper`; `isPro`; `simulatePro`; `patchEmpresa`; higiene sesión.
- `components/ui.tsx` — UI kit; `Button`, `Input`, `PasswordInput`, `Select`, `Textarea`, `Card`, `Badge`, `Modal`, `Skeleton`, `Spinner`, `ToastProvider`, `useToast`, `EmptyState`, `cn`.
- `components/ArqueoModal.tsx` — modal arqueo caja.
- `components/CameraScanner.tsx` — cámara scanner.
- `components/EmpresaDetalleModal.tsx` — detalle empresa.
- `components/InvoiceTicket.tsx` — ticket factura.
- `components/NotificationsBell.tsx` — campana + SSE.
- `hooks/useInventario.ts` — `useProducts`, `useCategories`; React Query.

#### Páginas `frontend/src/panel/pages`

- `AjusteInventarioPage.tsx` — aumentar/descontar stock; motivo.
- `CompaniesPage.tsx` — empresas; multiempresa; PRO; fiscal; admin.
- `CompraPage.tsx` — factura compra proveedor; admin registra; cajero visualiza qué se compró y aumento inventario; detalle `factura_compra_detalles`; entrada inventario.
- `DashboardPage.tsx` — KPIs; gráficos Chart.js; reportes; actividad.
- `DeveloperPage.tsx` — desarrollador; empresas; PRO simulación; configuración avanzada.
- `InventoryPage.tsx` — inventario; productos; categorías; scanner; Excel; combos; kardex; CRUD.
- `LoginPage.tsx` — login 2 pasos; empresa NIT + password; usuario; rol; MFA; guest; reset token.
- `PreventaPage.tsx` — mesas 1-12; preventa; IVA; cerrar/cobrar; cancelar; pagos.
- `RolesPage.tsx` — roles; permisos.
- `SalesPage.tsx` — POS; carrito; pagos; IVA; factura; offline queue; print; devolución; anular.
- `TurnosPage.tsx` — turnos; calendario semanal; arrastre; asignar; `PRO`.
- `UsersPage.tsx` — usuarios; roles; permisos; MFA; plan FREE/PRO; CRUD.

### Landing `frontend/src/landing`

- `LandingPage.tsx` — landing pública; SEO; marketing; chatbot.
- `AppScreens.tsx` — pantallas simuladas `DashboardScreen`, `PosScreen`, `InventoryScreen`, `InvoiceScreen`; no API real.

### Librería `frontend/src/lib`

- `api.ts` — cliente HTTP; `ApiError`; JWT; `empresa_id`; FormData; errores `{mensaje,codigo}`; `kaja:unauthorized`; `downloadFile`; endpoints completos `auth/productos/categorias/ventas/preventas/compras/inventario/turnos/empresas/usuarios/roles/app/caja/exportaciones/notificaciones`; offline snapshot; API base producción `https://kaja-api.vercel.app/api`.
- `types.ts` — tipos contrato API; `Empresa`, `Usuario`, `Rol`, `Producto`, `Categoria`, `Venta`, `VentaPago`, `Preventa`, `Mesa`, `Turno`, `Notificacion`, `DashboardData`, etc.
- `format.ts` — dinero; fecha; `todayISO`; `lunesDe`; `semanaDesde`; `initials`.
- `money.ts` — COP; `roundCOP`; `roundMoney`; subtotal; IVA; `aplicarIva`; `TOLERANCIA_PAGO`.
- `invoice.ts` — datos fiscales; `invoiceNumber`; `invoiceItems`; CUFE; `printInvoice`; CSV; `printArqueo`.
- `prefactura.ts` — preventa→prefactura; `printPrefactura`.
- `categories.ts` — icono categoría; `isFaClass`.
- `permisos.ts` — `PERMISOS_KAJA`; `GRUPOS_PERMISO`; roles; `esRolPlataforma`; `nombrePermiso`.
- `offline/cola.ts` — IndexedDB queue; ventas offline; `client_uuid`; estados; `suscribirCola`; `EVENTO_COLA`.
- `offline/snapshot.ts` — snapshot productos; service worker cache; offline POS.
- `offline/sync.ts` — sincronización automática; `iniciarSync`; `EVENTO_SYNC`; retry; `kaja:sync-estado`.

### `frontend/public`

- `landing/assets/logo-kaja.png` — logo.
- `manifest.webmanifest` — PWA; `start_url=/panel/`; `scope=/`; `display=standalone`; tema.
- `robots.txt` — allow landing; disallow panel/api; sitemap.
- `sitemap.xml` — `https://kaja-app.com/landing/`.
- `sw.js` — service worker offline; cache shell; API productos snapshot; no cachear sensible; `kaja-shell-v3`.
- `shared/chatbot/kaja-chatbot.js` — widget sin framework; KB local; fallback; `data-logo`.
- `shared/chatbot/kaja-chatbot.css` — estilos chatbot.
- `vendor/fontawesome/css/all.min.css` — FontAwesome CSS.
- `vendor/fontawesome/webfonts/fa-brands-400.woff2`
- `vendor/fontawesome/webfonts/fa-regular-400.woff2`
- `vendor/fontawesome/webfonts/fa-solid-900.woff2`
- `vendor/fontawesome/webfonts/fa-v4compatibility.woff2`

### `frontend/dist`

Artefacto de `pnpm build`; no fuente; ignorado `dist/`. Puede borrarse.

## 6. Seguridad, multitenant, reglas de negocio

- **Multitenant:** `empresa_id`; `req.usuario.empresa_id`; no confiar `empresa_id` cliente; `empresaObjetivo` solo desarrollador; no IDOR; `FOR UPDATE`.
- **Auth:** JWT; bcrypt; `password_actual`; no registro público; rate limit; `401` genérico; revalidar usuario/empresa; `MFA`; reset token hash; no token respuesta; `JWT_SECRET`.
- **Roles:** `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `EDITOR`, `DESARROLLADOR`, `DEVELOPER`; `INVITADO`; `ROLES_PRIVILEGIADOS`; permisos; `soloDesarrollador`; `soloAdministrador`.
- **Permisos:** `EMPRESA_*`, `USUARIO_*`, `CATEGORIA_*`, `PRODUCTO_*`, `VENTA_*`, `TURNO_GESTIONAR`, `REPORTE_*`, `PREVENTA_*`, `INVENTARIO_AJUSTAR`, `COMPRA_*`.
- **Plan:** `FREE/PRO`; `plan_vence`; `PLAN_FREE_MAX_*`; `TURNO_GESTIONAR` PRO; no plan en JWT; `simulatePro` solo desarrollador no producción.
- **Inventario:** stock no negativo; transacción; `FOR UPDATE`; kardex; `ENTRADA`,`SALIDA`,`AJUSTE`,`VENTA`,`ANULACION_VENTA`; combos; compra aumenta; venta descuenta; anular restaura; soft delete producto.
- **Ventas:** `EMITIDA/ANULADA`; `numero_factura`; IVA seleccionable; `venta_pagos`; `client_uuid`; `DELETE` anulación lógica; `/purgar` físico solo admin + anulada; facturación electrónica opcional; devoluciones.
- **Caja:** `cierres_caja`; arqueo; `tipo`; efectivo; no romper cierres.
- **Notificaciones:** no datos sensibles; SSE; `empresaId`; `usuarioId`; `EventEmitter`.
- **Errores:** `mensaje`, `codigo`, `requestId`; no stack en producción; `helmet`, `cors`, `compression`, `rateLimit`; `X-Request-Id`.
- **Tiempo:** `America/Bogota`; `NODE_TZ`; `TZ`; `hoyISO`; no UTC accidental.
- **Offline:** IndexedDB; snapshot; service worker; `client_uuid`; no cachear mutaciones ni datos sensibles; no cachear `/api` salvo `/api/productos`; cola sync.

## 7. CI, despliegue, scripts

- `.github/workflows/ci.yml` — API con PostgreSQL 16; `pnpm install --frozen-lockfile`; `pnpm migrate`; `pnpm seed:dev`; `pnpm check`; `pnpm test`; smoke; frontend lint+typecheck+build; Docker build API/Web.
- `deploy/deploy.sh` — `git pull --ff-only`; install; `pnpm migrate`; build frontend; restart `kaja-api`; reload nginx.
- `deploy/kaja-api.service` — systemd; `/opt/kaja/backend`; `.env`; `TZ=America/Bogota`; hardening; `node src/server.js`.
- `deploy/nginx.conf` — HTTPS; `/api`→`127.0.0.1:3001`; cache; SPA fallback; `panel`; `landing`; `/opt/kaja/frontend/dist`.
- `backend/scripts/backup.sh` — backup; retención.
- `backend/scripts/smoke.js` — E2E no producción.
- `backend/scripts/seed-dev.js`, `seed-prod.js`.
- `backend/api/index.js` — Vercel.
- `frontend/vercel.json`, `backend/vercel.json`.
- `.gitignore`, `.dockerignore`, `.nvmrc`.

## 8. README, limpieza y este `.md`

- `README.md` — documentación principal; comandos; env; Docker; estructura; API; convenciones 2.10; no referencias rotas.
- `PROJECT_MAP.md` — este mapa completo en raíz.
- `.md` auxiliares eliminados: `REVISION-KAJA-POS.md`, `backend/README.md`, `frontend/README.md`, `docs/*`.
- `.docx` eliminados.
- `.kombai` eliminado; `.gitignore` `.kombai/`; `.dockerignore` `.kombai`.
- `docs/` vacía/eliminada.
- `.dockerignore` `*.md`, `.env*`, `node_modules`, `dist`, `docs`, `.kombai`.
- Si hubo regla “solo README.md .md”, este archivo `PROJECT_MAP.md` es una excepción explícita pedida por el usuario. `.dockerignore` no lo incluye en Docker por `*.md`.

## 9. 2.10 Buenas prácticas

**Nomenclatura:** `*.controller.js`, `*.routes.js`, `*.service.js`, `*.model.js`, `*.middleware.js`; frontend PascalCase componentes, `useXxx`, `*Page.tsx`, `*.ts`, `*.tsx`; SQL `NNNN_nombre.sql`; no renombrar BD sin migración. La limpieza previa normalizó backend controllers/routes/services; aún queda mezcla español/inglés y `facturaCompra.model.js` vs `factura-compra` como posible mejora futura, sin romper API.

**Comentarios:** explicar *por qué*; JSDoc/TSDoc público; documentar seguridad, `empresa_id`, permisos, transacciones, `pg-mem`, `requestId`, `America/Bogota`, facturación, migraciones; sin código comentado; sin obsoletos; no comentar obvio.

**Modularización:** `app`→`routes`→`controllers`→`services`→`models`→SQL; no SQL en rutas/controladores; no lógica en componentes React; `lib/api`, `lib/types`, `offline`, `components`, `hooks`, `store`; migraciones SQL separadas; `pg-mem` solo dev; CI. Páginas grandes `InventoryPage`, `SalesPage`, `UsersPage`, `LandingPage`, `venta.model` son candidatas a extraer componentes/hooks/servicios.

**Calidad:** `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm check:api`, `pnpm migrate`, smoke CI; `strict`, `noUnused*`, ESLint; `node --test`; no romper contrato API; no modificar migraciones aplicadas; `git status`.
