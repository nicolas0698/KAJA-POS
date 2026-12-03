# CI

`.github/workflows/ci.yml` — se ejecuta en `push` (todas las ramas) y `pull_request`.

## Job `api`

- PostgreSQL 16 (usuario/base `kaja`), `USE_PG_MEM=false`, `TZ=America/Bogota`.
- pnpm 11 / Node 22, `pnpm install --frozen-lockfile`.
- `pnpm migrate` → `pnpm seed:dev` → `pnpm check` → `pnpm test` (`node --test`).
- Arranca `node src/server.js` y ejecuta `node scripts/smoke.js --base http://localhost:3001` (96 comprobaciones de API, permisos, facturación, stock, importación XLSX, exportaciones, regresiones P0/P1).

## Job `web`

- pnpm 11 / Node 22, `pnpm install --frozen-lockfile`.
- `pnpm lint` (ESLint 10 + typescript-eslint), `pnpm typecheck` y `pnpm build` (tres entradas: `/`, `/panel/`, `/landing/`).

## Job `docker`

Construye las dos imágenes (`backend/Dockerfile` y `frontend/Dockerfile`) sin publicarlas.

## No incluido

Despliegue. `pnpm migrate` requiere PostgreSQL real (con `USE_PG_MEM=true` las migraciones se aplican solas al arrancar).
