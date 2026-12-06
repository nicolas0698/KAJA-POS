# KAJA — Sistema de gestión empresarial

Panel de gestión para inventario, ventas/POS, facturación, turnos, usuarios, empresas, permisos, notificaciones y reportes, con landing pública y chatbot estático.

- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4. Panel de gestión + landing pública con dos entradas.
- **Backend:** Express 5 + Node 22 + PostgreSQL, JWT, migraciones SQL versionadas, multitenant por `empresa_id`.
- **Monorepo:** pnpm workspaces (`frontend`, `backend`), `pnpm-workspace.yaml`, `pnpm-lock.yaml`.

## Requisitos

- Node.js **22+** (`.nvmrc`).
- pnpm **11.18.0** (`packageManager` en `package.json`).
- PostgreSQL 15+ opcional: en desarrollo se puede usar `pg-mem` con `USE_PG_MEM=true`.

## Arranque rápido

```bash
# 1) Instalar dependencias desde la raíz
pnpm install

# 2) Variables de entorno del backend
cp backend/.env.example backend/.env
# Dejar USE_PG_MEM=true para no instalar PostgreSQL, o configurar DATABASE_URL.

# 3) API en http://localhost:3001
pnpm -C backend seed:dev      # usuario desarrollador
pnpm -C backend dev

# 4) Web en http://localhost:5173 — en otra terminal
pnpm -C frontend dev
```

Si `USE_PG_MEM=true` en `backend/.env`, el backend usa PostgreSQL en memoria, aplica migraciones y seeds automáticamente al arrancar. No persiste datos entre reinicios.

Para **PostgreSQL real**:

```bash
# backend/.env: USE_PG_MEM=false, DATABASE_URL=postgres://...
pnpm -C backend migrate
pnpm -C backend seed:dev
pnpm -C backend dev
```

### URLs locales

| URL | Qué es |
|---|---|
| `http://localhost:5173/` | Landing pública; redirige a `/landing/` |
| `http://localhost:5173/landing/` | Landing pública |
| `http://localhost:5173/panel/` | Panel de gestión |
| `http://localhost:3001/api/health` | Health check de la API |
| `http://localhost:3001/api` | Resumen de la API |

### Comandos desde la raíz

```bash
pnpm dev          # API + Web
pnpm dev:api      # solo API
pnpm dev:web      # solo Web
pnpm build        # build de producción del frontend
pnpm check:api    # verificar conexión/esquema de la API
pnpm migrate      # migraciones (PostgreSQL real; con pg-mem se aplican solas)
pnpm test         # backend tests + frontend typecheck
pnpm lint         # lint del frontend
```

### Comandos del backend

```bash
pnpm -C backend dev
pnpm -C backend start
pnpm -C backend migrate
pnpm -C backend migrate:status
pnpm -C backend seed:dev
pnpm -C backend seed:prod
pnpm -C backend check
pnpm -C backend test
pnpm -C backend smoke
```

### Comandos del frontend

```bash
pnpm -C frontend dev
pnpm -C frontend build
pnpm -C frontend preview
pnpm -C frontend typecheck
pnpm -C frontend lint
```

## Configuración

### Backend (`backend/.env`)

Copiar `backend/.env.example`. No commitear `.env`. Variables principales:

- `NODE_ENV`, `PORT`, `HOST`.
- `USE_PG_MEM`, `DATABASE_URL`, `DATABASE_SSL`, `PG_POOL_MAX`, `MIGRATE_ON_BOOT`.
- `JWT_SECRET`, `JWT_EXPIRES_IN`.
- `DEV_USER`, `DEV_PASSWORD`.
- `ALLOWED_ORIGINS`.
- `TZ=America/Bogota`.
- `PLAN_FREE_MAX_USUARIOS`, `PLAN_FREE_MAX_PRODUCTOS`.
- `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`, `FRONTEND_URL`.
- `DIAN_API_URL`, `DIAN_API_KEY`.

Para producción, usar `backend/.env.production.example` como plantilla, `USE_PG_MEM=false`, `MIGRATE_ON_BOOT=false`, `DATABASE_SSL=true` si el proveedor exige TLS, `JWT_SECRET` seguro y `ALLOWED_ORIGINS` reales.

### Frontend (`frontend/.env`)

Copiar `frontend/.env.example`. Variables:

- `VITE_API_URL` — base de API; por defecto `/api`.
- `VITE_PROXY_TARGET` — destino del proxy en desarrollo; por defecto `http://localhost:3001`.

## Producción con Docker

```bash
# Requiere .env.prod en la raíz con los secretos.
# Plantilla backend: backend/.env.production.example
docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

- Web: `http://localhost` (nginx).
- API: `127.0.0.1:3001`, expuesta vía proxy nginx.
- `docker-compose.yml` sin override es **local de desarrollo**; no usarlo en producción.
- `.dockerignore` excluye `node_modules`, `dist`, `docs`, `.kombai`, `.env*`, `*.md`, etc.

## Estructura del proyecto

```text
KAJA/
├── backend/                    API Express + PostgreSQL
│   ├── api/                    handler serverless
│   ├── db/migrations/          SQL versionado (0001_init, 0002_seed, ...)
│   ├── scripts/                seed-dev, seed-prod, smoke
│   ├── src/
│   │   ├── app.js              createApp(): middlewares, rutas, errores
│   │   ├── server.js           listen + cierre limpio
│   │   ├── check.js            verificación de conexión/esquema
│   │   ├── config/             env, secretos, conexión
│   │   ├── controllers/        *.controller.js
│   │   ├── routes/             *.routes.js
│   │   ├── services/           *.service.js
│   │   ├── models/             *.model.js + SQL
│   │   ├── middlewares/        auth, empresa, permiso, plan, requestId, validate
│   │   ├── db/                 pool + migrate
│   │   └── utils/              fecha, logger, paginación, toBool, totp
│   ├── test/                   node:test
│   ├── .env.example
│   ├── .env.production.example
│   └── package.json
├── frontend/                   React + Vite + TypeScript
│   ├── index.html              raíz → redirige al landing
│   ├── landing/index.html      entrada pública → /landing/
│   ├── panel/index.html        entrada panel → /panel/
│   ├── src/
│   │   ├── main-landing.tsx
│   │   ├── main-panel.tsx
│   │   ├── landing/            landing page
│   │   ├── panel/              App, pages, components, hooks, layout, store
│   │   ├── lib/                api, tipos, permisos, formato, factura, offline
│   │   └── styles/
│   ├── public/                 logo, chatbot, favicon, vendor
│   ├── .env.example
│   └── package.json
├── deploy/                     configuraciones de despliegue
├── .github/workflows/ci.yml   CI
├── docker-compose.yml
├── docker-compose.prod.yml
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md                   única documentación Markdown
```

## API

- Base: `/api`.
- `GET /api/health`.
- `GET /api`.
- JWT en `Authorization: Bearer <token>`.
- Aislamiento multitenant por `empresa_id`.
- Roles/permisos por empresa; `DESARROLLADOR`/`DEVELOPER` con acceso interno donde corresponde.
- Endpoints principales: `/api/auth`, `/api/empresas`, `/api/usuarios`, `/api/roles`, `/api/categorias`, `/api/productos`, `/api/ventas`, `/api/preventas`, `/api/compras`, `/api/inventario`, `/api/turnos`, `/api/caja`, `/api/reportes`, `/api/exportaciones`, `/api/notificaciones`, `/api/chat`, `/api/app/status`, `/api/app/sync`.
- `POST /api/chat` del chatbot estático intenta llamar a `/api/chat` y cae a respuestas locales; no es IA externa.

## 2.10 Código estructurado según buenas prácticas

### Nomenclatura

- Backend:
  - controladores `*.controller.js`, ej. `auth.controller.js`, `venta.controller.js`.
  - rutas `*.routes.js`, ej. `auth.routes.js`, `producto.routes.js`.
  - servicios `*.service.js`, ej. `auth.service.js`, `inventario-import.service.js`.
  - modelos `*.model.js`.
  - middlewares claros, ej. `authMiddleware`, `empresaMiddleware`, `permisoMiddleware`, `requestId`.
- Frontend:
  - componentes React PascalCase, ej. `DashboardPage.tsx`, `NotificationsBell.tsx`.
  - hooks `useXxx`, ej. `useInventario`.
  - páginas `*Page.tsx`.
  - librerías `src/lib` con nombres cortos y responsabilidad única.
- Dominio en español donde el proyecto ya usa español (`empresa`, `usuario`, `venta`, `producto`, `categoria`, `turno`, `cierre`, `devolucion`, `preventa`, `permiso`); no renombrar tablas/columnas SQL sin migración explícita.
- Archivos SQL de migración versionados con prefijo numérico, ej. `0001_init`, `0009_permisos_por_nombre`.

### Modularización

- `app.js` solo conecta middlewares, rutas y manejo de errores; `server.js` hace `listen`.
- Flujo backend: **ruta → controlador → servicio → modelo/SQL**.
- Controladores validan entrada y responden HTTP; no contienen reglas de negocio ni SQL.
- Servicios contienen reglas de negocio, permisos, transacciones y llamadas a modelos.
- Modelos encapsulan SQL.
- Frontend separa `panel`, `landing`, `lib`, `components`, `hooks`, `store`; no mezclar landing y panel.
- Componentes grandes deben extraer componentes, hooks, validaciones y llamadas API; no dejar páginas monolíticas.
- Migraciones SQL versionadas; no modificar migraciones ya aplicadas sin estrategia explícita.

### Comentarios

- Comentar **por qué**, no lo obvio.
- JSDoc/TSDoc en funciones y exportaciones públicas cuando el contrato no es obvio.
- Documentar reglas críticas: seguridad, permisos, `empresa_id`, transacciones, `requestId`, `pg-mem`, migraciones, `America/Bogota`, facturación/cierres.
- No dejar código comentado, comentarios obsoletos ni referencias a documentos eliminados.
- Mantener estilo existente; no reformatear sin necesidad.

### Calidad

- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `pnpm check:api`
- `pnpm -C backend test`
- `pnpm -C frontend typecheck`
- `git status --short`

## Limpieza del proyecto

- No commitear `node_modules`, `dist`, `.env`, `.env.prod`, `.env.production`, logs ni temporales.
- No usar `.kombai`, `kilo`, `KILO`, `KOMBAI`.
- No commitear `.docx`.
- No commitear `.md` adicionales; este `README.md` es la única documentación Markdown.
- `.dockerignore` excluye `*.md`, `docs`, `.kombai`, `node_modules`, `dist`, `.env*`.

## Credenciales de desarrollo

Las define `backend/.env`. `DEV_USER` por defecto `developer`; `DEV_PASSWORD` `CambiaEstaClave123` en `.env.example`. CI/Docker usan `DevPassword123`. **Cámbialas en producción.** No reutilizar secretos de ejemplo.

## CI

GitHub Actions en `.github/workflows/ci.yml`:

- Backend con PostgreSQL 16, migraciones, seed, `pnpm check`, `pnpm test`, smoke E2E.
- Frontend `pnpm lint`, `pnpm typecheck`, `pnpm build`.
- Docker build de API y Web.

## Licencia

ISC.
