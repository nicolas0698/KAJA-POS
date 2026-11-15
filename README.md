# KAJA — Sistema de gestión empresarial

Panel de gestión (inventario, ventas/POS, facturación, turnos, usuarios, empresas, reportes) con landing pública y chatbot.

- **`frontend/`** — React 19 + Vite + TypeScript + Tailwind CSS v4 (panel + landing, dos entradas)
- **`backend/`** — Express 5 + Node 22 + PostgreSQL (JWT, migraciones SQL versionadas)

## Arranque rápido

```bash
# 1) API (backend)
cd backend
pnpm install
cp .env.example .env        # ya funciona de fábrica con pg-mem (sin PostgreSQL instalado)
pnpm migrate
pnpm seed:dev               # usuario desarrollador (DEV_USER / DEV_PASSWORD del .env)
pnpm dev                    # API en http://localhost:3001

# 2) Web (frontend) — en otra terminal
cd frontend
pnpm install
pnpm dev                    # http://localhost:5173 → landing
```

URLs locales:

| URL | Qué es |
|---|---|
| `http://localhost:5173/` | Landing pública (redirige a `/landing/`) |
| `http://localhost:5173/panel/` | Panel de gestión |
| `http://localhost:3001/api/health` | Health check de la API |

Comandos desde la **raíz** (opcional):

```bash
pnpm dev        # API + Web juntas en una terminal
pnpm build      # build de producción del frontend
pnpm migrate    # migraciones de la base de datos
```

> En desarrollo la API usa **pg-mem** (PostgreSQL en memoria) si `USE_PG_MEM=true` en `backend/.env`, así no necesitas instalar PostgreSQL. Para producción o persistencia real, pon `DATABASE_URL` en `backend/.env` (ver `docs/DESPLIEGUE.md`).

## Producción (Docker)

```bash
# Requiere .env.prod con los secretos (ver backend/.env.production.example):
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
# Web: http://localhost (nginx)  ·  API: solo 127.0.0.1:3001 (proxy nginx)
```

> El compose base sin override es el entorno **local de desarrollo**
> (`NODE_ENV=development`). Nunca lo uses para poner KAJA en producción.

## Estructura

```text
KAJA/
├── backend/               API Express + PostgreSQL
│   ├── src/               rutas, controladores, servicios, modelos, middlewares
│   ├── db/migrations/     SQL versionado (0001_init, 0002_seed, ...)
│   └── scripts/           seed-dev, migración histórica MySQL→PG
├── frontend/              React + Vite + Tailwind
│   ├── panel/index.html   entrada del panel    → /panel/
│   ├── landing/index.html entrada del landing  → /landing/
│   ├── index.html         raíz → redirige al landing
│   ├── src/panel/         páginas y componentes del panel
│   ├── src/landing/       landing page
│   └── public/            logo, chatbot, favicon
└── docs/                  API.md, PERMISOS.md, DESPLIEGUE.md, ARQUITECTURA...
```

## Credenciales de desarrollo

Las define `backend/.env`: `DEV_USER` (por defecto `developer`) y `DEV_PASSWORD` (`DevPassword123`). **Cámbialas en producción.**

## Documentación

- Contrato de API: `docs/API.md`
- Permisos y roles: `docs/PERMISOS.md`
- Despliegue (Supabase/Vercel/Docker): `docs/DESPLIEGUE.md`
- Arquitectura multitenant: `docs/ARQUITECTURA_PLATAFORMA_MULTITENANT.md`
