# Despliegue KAJA

## Variables de entorno

### API (`apps/api/.env`)

| Variable | Descripción | Local | Supabase | Vercel |
|---|---|---|---|---|
| `DATABASE_URL` | Conexión PostgreSQL | `postgres://postgres:postgres@localhost:5432/kaja` | `postgres://postgres.[ref]:[pass]@aws-0-[region].pooler.supabase.com:6543/postgres` | Configurar en Dashboard |
| `DATABASE_SSL` | TLS | `false` | `true` | `true` |
| `PG_POOL_MAX` | Pool máximo | `10` | `3` | `3` |
| `JWT_SECRET` | Firma JWT (≥32 chars) | dev-secret | Generar seguro | Generar seguro |
| `DEV_PASSWORD` | Contraseña dev | Cambiar | Cambiar | Cambiar |
| `ALLOWED_ORIGINS` | CORS | `http://localhost:5173` | Dominio Vercel | Dominio Vercel |
| `PORT` | Puerto | `3001` | N/A | N/A |
| `HOST` | Interfaz | `0.0.0.0` | N/A | N/A |

### Web (`apps/web/.env`)

| Variable | Descripción | Valor |
|---|---|---|
| `VITE_API_URL` | URL del API | `/api` (proxy) o URL completa en prod |
| `VITE_PROXY_TARGET` | Target del proxy dev | `http://localhost:3001` |

## Despliegue local

```bash
# 1. PostgreSQL
# Instalar PostgreSQL 15+ y crear base de datos "kaja"

# 2. API
cd apps/api
cp .env.example .env
# Editar .env con tus valores
pnpm install
pnpm migrate
pnpm seed:dev
pnpm dev

# 3. Web
cd apps/web
pnpm install
pnpm dev
```

## Despliegue en Supabase + Vercel

### Supabase (Base de datos)
1. Crear proyecto en Supabase.
2. Ir a Settings → Database → Connection string.
3. Copiar el connection string (transaction mode, puerto 6543).
4. Agregar `?pgbouncer=true` al final.

### Vercel (API)
1. Crear proyecto en Vercel apuntando a `apps/api`.
2. Configurar variables de entorno (DATABASE_URL, JWT_SECRET, etc.).
3. Deploy automático con cada push.

### Vercel (Frontend)
1. Crear proyecto en Vercel apuntando a `apps/web`.
2. Build command: `pnpm build`
3. Output directory: `apps/web/dist`
4. Configurar `VITE_API_URL` apuntando al API de Vercel.

## Despliegue con Docker

```bash
docker-compose up -d
```

## Despliegue en hosting general

1. Instalar Node.js 22+ y PostgreSQL 15+.
2. Clonar el repositorio.
3. Configurar `.env` en `apps/api/`.
4. Ejecutar migraciones: `pnpm -C apps/api migrate`.
5. Iniciar API: `pnpm -C apps/api start`.
6. Build frontend: `pnpm -C apps/web build`.
7. Servir `apps/web/dist/` con Nginx o Apache.
8. Configurar reverse proxy para `/api` → `http://localhost:3001`.

## Limpieza post-migración

Los siguientes archivos/directorios son legacy y pueden eliminarse:
- `backend/` — Backend MySQL legacy
- `frontend/` — Frontend vanilla legacy
- `render.yaml` — Configuración de despliegue antigua
- `fix.py`, `optimize_inventory.py`, `test.txt` — Archivos de prueba sueltos
- `backend/test_api.js`, `backend/test_index.js`, `backend/test_model.js` — Tests legacy
- `DESPLIEGUE.md` — Documentación de despliegue antigua (reemplazada por este archivo)
