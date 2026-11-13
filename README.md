# KAJA — Sistema de gestión empresarial

Migración completa a React 19 + Vite + Tailwind CSS v4 + Express 5 + PostgreSQL.

## Estructura

```text
PROYECTO KAJA/
├── apps/
│   ├── web/                      React + Vite (panel + landing)
│   │   ├── src/panel/            Componentes React del panel
│   │   ├── src/landing/          Landing page
│   │   └── vite.config.ts
│   └── api/                      Express 5 + PostgreSQL
│       ├── src/                  Rutas, controladores, servicios, modelos
│       ├── db/migrations/        SQL puro versionado
│       └── package.json
├── backend/                      Backend legacy (MySQL) — se mantiene hasta cutover
├── frontend/                     Frontend legacy — se mantiene hasta cutover
├── PLAN-MIGRACION-REACT-VITE-TAILWIND-POSTGRES.md
├── PROGRESO.md
└── README.md
```

## Instalación

### API (PostgreSQL)

```bash
cd "PROYECTO KAJA/apps/api"
cp .env.example .env  # Configurar DATABASE_URL, JWT_SECRET, DEV_PASSWORD
pnpm install
pnpm migrate           # Ejecutar migraciones
pnpm seed:dev          # Crear usuario desarrollador
pnpm dev               # Iniciar servidor en :3001
```

### Web (React + Vite)

```bash
cd "PROYECTO KAJA/apps/web"
pnpm install
pnpm dev               # Dev server en :5173
pnpm build             # Build de producción
```

## Tecnologías

- Frontend: React 19, Vite 7, TypeScript, Tailwind CSS v4, Chart.js, Font Awesome 6
- Backend: Node.js 22, Express 5, PostgreSQL 15+, JWT, bcryptjs
- Despliegue: Portable (estáticos + contenedor Node + Postgres)

## Documentación

- Contrato de API: `docs/API.md`
- Permisos y roles: `docs/PERMISOS.md`
- Plan de migración: `PLAN-MIGRACION-REACT-VITE-TAILWIND-POSTGRES.md`
