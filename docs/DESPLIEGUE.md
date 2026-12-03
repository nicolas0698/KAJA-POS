# Despliegue KAJA

## Variables de entorno

### API (`backend/.env`)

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
| `NODE_ENV` | Entorno | `development` | `production` | `production` |
| `JWT_EXPIRES_IN` | Vigencia JWT | `8h` | `8h` | `8h` |
| `DEV_USER` | Usuario desarrollador | `developer` | Configurar | Configurar |
| `USE_PG_MEM` | BD en memoria (solo dev) | `true` | `false` | `false` |
| `MIGRATE_ON_BOOT` | Aplicar migraciones al arrancar | `true` | `false` | `false` |
| `LOG_LEVEL` | Nivel de log | `debug` | `info` | `info` |
| `NODE_TZ` | Zona horaria por conexión (Vercel reserva `TZ`) | `America/Bogota` | `America/Bogota` | `America/Bogota` |
| `PLAN_FREE_MAX_USUARIOS` | Límite FREE de usuarios | `3` | `3` | `3` |
| `PLAN_FREE_MAX_PRODUCTOS` | Límite FREE de productos | `50` | `50` | `50` |
| `EMAIL_API_URL` / `EMAIL_API_KEY` / `EMAIL_FROM` / `FRONTEND_URL` | Correo de recuperación (opcional) | — | Configurar | Configurar |
| `DIAN_API_URL` / `DIAN_API_KEY` | Proveedor de facturación electrónica (opcional) | — | Configurar | Configurar |

### Web (`frontend/.env`)

| Variable | Descripción | Valor |
|---|---|---|
| `VITE_API_URL` | URL del API | `/api` (proxy) o URL completa en prod |
| `VITE_PROXY_TARGET` | Target del proxy dev | `http://localhost:3001` |

## Despliegue local

```bash
# 1. Sin PostgreSQL: .env.example trae USE_PG_MEM=true (migraciones + seed automáticos)
#    Con PostgreSQL real: instalar PostgreSQL 15+, crear BD "kaja" y poner USE_PG_MEM=false

# 2. API
cd backend
cp .env.example .env
# Editar .env con tus valores
pnpm install
pnpm seed:dev
pnpm dev

# 3. Web
cd frontend
pnpm install
pnpm dev
```

## Despliegue en Supabase + Vercel

### Supabase (Base de datos)
1. Crear proyecto en Supabase.
2. Ir a Settings → Database → Connection string.
3. Copiar el connection string (transaction mode, puerto 6543).
4. Agregar `?pgbouncer=true` al final.
5. Aplicar migraciones **manualmente** (en Vercel `MIGRATE_ON_BOOT=false`, el
   servidor nunca ejecuta DDL al arrancar):

   ```bash
   DATABASE_URL="postgresql://...supabase...?pgbouncer=true" pnpm -C backend migrate
   DATABASE_URL="..." pnpm -C backend migrate:status   # verificar
   ```

   Cada archivo `backend/db/migrations/NNNN_*.sql` corre una sola vez y queda
   registrado en `schema_migrations`. Al agregar una migración nueva (p.ej.
   `0016_venta_client_uuid.sql` para la venta offline) hay que volver a correr
   `migrate` contra Supabase antes de desplegar el código que la usa.

### Vercel (API)
1. Crear proyecto en Vercel apuntando a `backend`.
2. Configurar variables de entorno (DATABASE_URL, JWT_SECRET, etc.).
3. Deploy automático con cada push.

### Vercel (Frontend)
1. Crear proyecto en Vercel apuntando a `frontend`.
2. Build command: `pnpm build`
3. Output directory: `frontend/dist`
4. `frontend/vercel.json` ya proxya `/api/*` → `https://kaja-api.vercel.app/api/*`,
   así que **no hace falta** definir `VITE_API_URL` en Vercel: el panel llama
   `/api` (mismo origen) y Vercel lo reenvía al backend sin CORS.
   `VITE_API_URL` solo se usa si quieres apuntar a otro backend; en ese caso
   debe ser de tipo **Config** (nunca Secret) para que Vite la inyecte al build.
5. `ALLOWED_ORIGINS` en el API debe incluir la URL del frontend (CORS
   fail-closed: sin esa variable el navegador bloquea todo). Si usas el proxy
   del paso 4 el navegador no hace peticiones cross-origin al API.

### Verificación posterior al despliegue
- `node backend/scripts/smoke.js --base https://tu-api.vercel.app` (incluye la
  prueba de idempotencia: reenviar un `client_uuid` no duplica la venta).
- En el navegador: cerrar DevTools → Network → Offline, vender, y confirmar
  que el indicador del header pasa a "Sin conexion" y las ventas quedan "en
  cola"; al volver la red se sincronizan solas sin facturas duplicadas.

## Despliegue con Docker

```bash
# Produccion: requiere .env.prod con los secretos (JWT_SECRET, POSTGRES_PASSWORD,
# DEV_PASSWORD, ALLOWED_ORIGINS...). Ver backend/.env.production.example.
docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

> El compose base (`docker-compose.yml`) es el entorno LOCAL de desarrollo
> (`NODE_ENV=development`): no sirve para poner en produccion.

### Backups (obligatorio con datos de clientes)

```bash
# Manual
bash backend/scripts/backup.sh

# Cron: diario a las 02:00 (retencion 7 diarios + 4 semanales)
0 2 * * * /opt/kaja/backend/scripts/backup.sh >> /var/log/kaja-backup.log 2>&1
```

Restaurar:

```bash
gunzip -c /opt/kaja/backups/kaja-AAAA-MM-DD_HHMM.sql.gz | \
  docker exec -i kaja-db psql -U kaja -d kaja
```

## Despliegue en hosting general

1. Instalar Node.js 22+ y PostgreSQL 15+.
2. Clonar el repositorio.
3. Configurar `.env` en `backend/`.
4. Ejecutar migraciones: `pnpm -C backend migrate`.
5. Iniciar API: `pnpm -C backend start`.
6. Build frontend: `pnpm -C frontend build`.
7. Servir `frontend/dist/` con Nginx o Apache.
8. Configurar reverse proxy para `/api` → `http://localhost:3001`.

## Limpieza post-migración

Los archivos legacy de migración MySQL→PG (`migrate-mysql-to-pg.js`),
`api/legacy-serverless.js` y `deploy/legacy-vercel.json` se eliminaron en la
limpieza de código muerto. `backend/` y `frontend/` son los proyectos vigentes.