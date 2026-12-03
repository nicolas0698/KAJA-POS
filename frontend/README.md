# KAJA Web (`@kaja/web`)

Panel + landing de KAJA. React 19 + Vite 6 + TypeScript + Tailwind CSS v4.

## Arranque

```bash
pnpm install
pnpm dev        # http://localhost:5173/  → landing; /panel/ → panel
pnpm typecheck  # tsc --noEmit
pnpm build      # tsc --noEmit && vite build → dist/
```

La API debe estar en `http://localhost:3001` (o configura `VITE_PROXY_TARGET`).

## Entradas

| Entrada | URL | Descripción |
|---|---|---|
| `index.html` | `/` | Redirige a `/landing/` |
| `landing/index.html` | `/landing/` | Landing pública (sin API) |
| `panel/index.html` | `/panel/` | Panel de gestión (React Query + auth) |

## Variables (`frontend/.env`)

| Variable | Descripción | Valor |
|---|---|---|
| `VITE_API_URL` | Base del API | `/api` (mismo origen, proxy/nginx) |
| `VITE_PROXY_TARGET` | Destino del proxy en desarrollo | `http://localhost:3001` |

## Estructura

```
src/
  main-panel.tsx      entrada del panel (QueryClient + Toast + Auth)
  main-landing.tsx    entrada del landing
  panel/App.tsx       secciones (estado local, sin react-router)
  panel/layout/Shell  chrome, menú, campana de notificaciones
  panel/pages/        dashboard, inventario, ventas, turnos, empresas, usuarios, roles, developer, login
  panel/components/   UI kit, ticket de factura, notificaciones
  panel/hooks/        useProducts / useCategories
  panel/store/auth    JWT en localStorage, company-login, guest, permisos
  lib/                api, tipos, permisos, formato, factura
  landing/            LandingPage + pantallas simuladas
public/               logo, chatbot estático, FontAwesome, robots/sitemap
```

## Notas

- `dist/` es artefacto de build (ignorado por git).
- El chatbot de `public/shared/chatbot/` es un widget estático: intenta `POST /api/chat` y cae a respuestas locales; no es IA.
- El panel usa `localStorage` para `token`, `empresaSession`, `kajaProductos` (modo invitado) y `sessionStorage` para el carrito/factura del POS.
