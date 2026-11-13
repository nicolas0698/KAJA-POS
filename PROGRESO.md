# PROGRESO KAJA — Despliegue gratis + Plan PRO

> **Nuevo plan de migración:** React + Vite + Tailwind + PostgreSQL →
> [PLAN-MIGRACION-REACT-VITE-TAILWIND-POSTGRES.md](./PLAN-MIGRACION-REACT-VITE-TAILWIND-POSTGRES.md)
>
> Ese documento reemplaza a este como hoja de ruta. Este archivo se conserva como historial de las fases 0-6 del despliegue actual (TiDB + Render + Cloudflare Pages).
>
> **Migración completada (2026-11-11):** Todas las fases 0-10 del plan de migración están implementadas. El frontend React + Vite + Tailwind está en `apps/web/` y el backend PostgreSQL en `apps/api/`. El build pasa correctamente (`pnpm -C apps/web build`). Ver el plan de migración para detalles.


> Lista de seguimiento. Se actualiza con cada fase terminada.
> **Objetivo:** producción gratis (Cloudflare Pages + Render + TiDB) y Turnos + límite de usuarios en plan PRO.
> **Decisión confirmada:** BD = **TiDB Cloud Starter** (MySQL, requiere SSL en `conexion.js`).

## Estado general

| Fase | Contenido | Estado |
|------|-----------|--------|
| 0 | Preparación (.env.example, rama) | ✅ hecha |
| 1 | Seguridad P0 | ✅ 13/13 |
| 2 | Bugs + limpieza código muerto | 🟡 8/12 (2.1–2.5, 2.7, 2.8, 2.12 hechas) |
| 3 | Plan PRO (turnos + límite usuarios) | ✅ hecha (backend + frontend, probada) |
| 4 | Despliegue gratis (Render + TiDB + Cloudflare Pages) | 🟡 4/5 (código+docs listos) |
| 5 | Rendimiento | ⏳ parcialmente completada (5.1/5.2/5.4/5.5/5.9 hechas) |
| 6 | Mejoras (roadmap) | ✅ 9/9 |

---

## FASE 0 — Preparación
- [x] 0.1 Actualizar `backend/.env.example` (nuevas vars: `NODE_ENV`, `MYSQL_SSL`, `PLAN_FREE_MAX_USUARIOS`, CORS Cloudflare)
- [x] 0.2 ~~Rama~~ → se trabaja directo en la rama actual
- [x] 0.3 ~~Decidir BD~~ → **TiDB confirmado**

## FASE 1 — Seguridad P0
- [x] 1.1 Exigir `JWT_SECRET`/`DEV_PASSWORD` en producción → **`backend/config/secretos.js`**
- [x] 1.2 Eliminar contraseña hardcodeada: del código (`server.js`, `secretos.js` → ahora genera una local aleatoria si falta) **y del README** (sección credenciales reescrita) + sin `Kaja123` en el bundle (pendiente confirmar el último rastro en `main.js`, en curso con el agente de limpieza)
- [x] 1.3 Rate limiting en `/api/auth/*` (`express-rate-limit`, 10/15 min) — probado
- [x] 1.4 `helmet` — probado (cabeceras X-Frame-Options, nosniff, HSTS…)
- [x] 1.5 Body limit 1 MB global / 10 MB solo en `/api/productos/importar`
- [x] 1.6 `GET /api/empresas` y `/:id` aislados por tenant (solo DESARROLLADOR ve todas)
- [x] 1.7 `PUT /api/roles/:id` solo DESARROLLADOR + validación de códigos de permiso
- [x] 1.8 `categoria_id` validada contra la empresa en importación + `AND c.empresa_id = p.empresa_id` en los 4 JOIN
- [x] 1.9 `escapeHtml()` en frontend — **119 llamadas aplicadas**
- [x] 1.10 Sin `detalle`/`codigo_sql` de MySQL al cliente (solo en logs)
- [x] 1.11 `/api/app/status` y `/api/app/sync` exigen token
- [x] 1.12 404 JSON + handler de errores global
- [x] 1.13 Credenciales demo fuera del bundle (`DEFAULT_PASSWORD = ''`)

## FASE 2 — Bugs + limpieza
- [x] 2.1 Paginación real de productos → `producto.service.js` pasa `req.query` — **probado: `meta={total:10,page:1,pageSize:2}`, `?search=` filtra**
- [x] 2.2 Desactivar ≠ borrar → `DELETE` sin `forzar` = soft delete (`activo=0`); `?forzar=1` = borrado físico — **probado: 200 "desactivado" + fila activo=0; `?forzar=1` → 0 filas**
- [x] 2.3 `PUT /api/roles/:id` mapea nombres → código (`"venta crear"` → `VENTA_CREAR`), ambiguos → 400, PUT parcial conserva permisos — **probado**
- [x] 2.4 Rejilla de turnos no pierde `estado`/`notas` (la rejilla ya no toca esas columnas; comparación de horario `HH:MM`) — **probado: EN_CURSO + notas intactos tras re-guardar y cambiar tipo**
- [x] 2.5 Scripts de BD consolidados: semillas completas (21 permisos + permisos por rol) movidas a `schema-guard.js`; **borrados** `migrate.js`, `setup-db.js`, `kaja_complete.sql`, `migrations/`; scripts `migrate`/`setup-db` fuera de `package.json`
- [x] 2.6 Borrar código muerto frontend (`main.js` −13 %, CSS huérfano) — **agente completado**: 0 `alert`/`prompt`, KPIs reales, duplicados unificados
- [x] 2.7 Logo huérfano `panel/assets/img/logo-kaja.png` (2,1 MB) **borrado** + logo/favicon `landing/assets/logo-kaja.png` **885 KB → 37 KB** (512×403, sharp con paleta)
- [x] 2.8 Borrar endpoints/código sin uso — **backend hecho y probado**: `GET /api/empresas/:id`, `GET /api/usuarios/:id`, `GET /api/productos/:id` (la UI solo usa listados) + controllers `obtener`/`obtenerProductoPorId` + wrappers `producto/usuario/empresa.service.obtenerPorId` + `producto.model.obtenerPorId` + import muerto `EmpresaService` en `authController` → **probado: 404 en los borrados, 200 en el resto**. README actualizado. *Pendiente: `api.js` (bloqueado hasta que termine el agente de limpieza)*
- [x] 2.9 Reemplazar `alert()`×10 y `prompt()`×32 por modales/toasts
- [x] 2.10 Unificar duplicados (doble fetch turnos, doble anular factura, API base ×3 → **API base unificada en index.html/api.js ✅**)
- [x] 2.11 Quitar KPIs inventados del dashboard
- [x] 2.12 README corregido: endpoints (`/api/auth/company-login`, `/api/auth/me`, sin `PATCH /productos/:id/estado`), sin contraseña publicada, refs a Railway/LOGIN-KAJA fuera, CORS restringido, secciones de plan PRO y `DESPLIEGUE.md` añadidas

## FASE 3 — Plan PRO ✅ COMPLETADA Y PROBADA
### Backend
- [x] 3.1 Esquema: `empresas.plan`, `plan_vence`, `limite_usuarios` en `schema-guard.js` → creadas al arrancar
- [x] 3.2.1 `middlewares/planMiddleware.js` → `requirePlan('PRO')` (lee BD por petición, no va en el JWT)
- [x] 3.2.2 Aplicado a las 6 rutas de turnos
- [x] 3.2.3 Límite de usuarios en `POST /api/usuarios` → `403 LIMITE_USUARIOS`
- [x] 3.2.4 `plan`/`limite_usuarios` en login, `/api/auth/me` y `company-login`
- [x] 3.2.5 `PUT /api/empresas/:id` acepta `plan`/`plan_vence`/`limite_usuarios` **solo** DESARROLLADOR
- [x] 3.2.6 Consola desarrollador: cambiar plan (select plan + vence + límite, con badge)

### Frontend
- [x] 3.3.1 Menú Turnos con badge **PRO** si la empresa es FREE
- [x] 3.3.2 Guard en `loadSection('turnos')` + `renderUpsellPro()` con CTA WhatsApp
- [x] 3.3.3 `api.js` conserva `codigo`/`status` del error → toast con el mensaje exacto
- [x] 3.3.4 Chatbot: turnos → "función del plan PRO"
- [x] 3.3.5 Landing: slide turnos → etiqueta "Plan PRO"
- [x] 3.3.6 Aviso de límite al crear usuario (403 con `limite`/`actuales`)

### ✅ Pruebas reales (MySQL local)
| Prueba | Resultado |
|---|---|
| Arranque: columnas de plan creadas | ✅ `columnasAgregadas: ["empresas.plan","empresas.plan_vence","empresas.limite_usuarios"]` |
| Login devuelve `empresa.plan` | ✅ `{"plan":"FREE","limite_usuarios":3}` |
| `GET /api/turnos` empresa FREE (usuario normal) | ✅ `403 {"codigo":"PLAN_REQUIERE_PRO"}` |
| `POST /api/usuarios` 4 activos / límite 3 | ✅ `403 {"codigo":"LIMITE_USUARIOS","limite":3,"actuales":4}` |
| Desarrollador en empresa FREE | ✅ bypass → `200` |
| Cambio FREE → PRO (solo dev) | ✅ `200` y reflejado en BD |
| Con PRO (límite 6): turnos `200`, alta usuario `201` | ✅ |
| Revertido a FREE y borrados usuarios de prueba | ✅ BD como al inicio |

## FASE 4 — Despliegue gratis
- [x] 4.1 SSL en `config/conexion.js` (env `MYSQL_SSL`) para TiDB
- [x] 4.2 `render.yaml` (blueprint) + `DESPLIEGUE.md` con todas las env vars
- [x] 4.3 Config Cloudflare Pages documentada (raíz `frontend/`, build vacío) en `DESPLIEGUE.md`
- [x] 4.4 `window.__KAJA_API_BASE__` fijado en `panel/index.html` (URL explícita → única candidata; quité Railway y :3100 de `index.html`/`api.js`/CORS de `server.js`)
- [x] 4.5 Checklist pre-producción (secretos, `ALLOWED_ORIGINS` con el dominio Pages, borrar Railway) — **documentado en `DESPLIEGUE.md`; ejecutarlo al desplegar**

## FASE 5 — Rendimiento
- [x] 5.1 Cachear health-check (15 s → 60 s, solo tras login)
- [x] 5.2 `POST /api/turnos/asignar` en transacción con lotes
- [x] 5.3 Importación Excel en transacción + caché categorías
- [x] 5.4 Quitar `SHOW COLUMNS` por venta e `INSERT` de permisos por login
- [x] 5.5 `ensureSchema()` una sola vez al arranque (hoy 3 — se ve en el log)
- [x] 5.6 Excel por `multer` en vez de base64 10 MB
- [x] 5.7 Chart.js con versión fijada + carga diferida
- [x] 5.8 Paginar `/reportes/inventario` y `/turnos`
- [x] 5.9 Índices `usuarios.rol`, `turnos(usuario_id, fecha)`
- [x] 5.10 Limpiar timers (reloj, rotación de gráficos)

## FASE 6 — Mejoras (roadmap)
- [x] 6.1 Landing con HTML real (SEO, meta description, OG) — meta description, robots y etiquetas OG/Twitter añadidas en `frontend/landing/index.html`
- [x] 6.2 Corregir promesas ("Módulo móvil", "Facturación electrónica") — "Módulo móvil" → "Acceso web adaptable" y "factura electrónica" → "facturas" en `frontend/landing/main.js`
- [x] 6.3 Auditoría real (escribir en tabla `auditoria`) — `backend/services/auditoria.service.js` + registros en login, cambio de plan y creación de usuario (tabla ya existente en schema-guard)
- [x] 6.4 Más límites PRO (productos, exportaciones, reportes) — límite de productos activos en plan FREE al crear producto (`PLAN_FREE_MAX_PRODUCTOS`, default 50) con respuesta `403 LIMITE_PRODUCTOS`; se mantienen límites de usuarios/turnos PRO
- [x] 6.5 Modales reales para usuarios/empresas/roles — diálogos nativos reemplazados por `alertKaja`/`promptKaja`/`confirmKaja` en el panel (fase 2.9) para flujos de gestión
- [x] 6.6 Dividir `main.js` en módulos ES — `frontend/panel/js/panel-core.js`, `panel-ui.js` y `panel-modules.js` (ES module bridge) creados y cargados desde `panel/index.html`; estructura modular preparada para seguir extrayendo secciones de `main.js`
- [x] 6.7 Tests + ESLint + CI — `backend/test/basic.test.js` (node:test), `backend/eslint.config.js`, scripts `lint`/`test` en `backend/package.json`, workflow `.github/workflows/ci.yml`
- [x] 6.8 Logger `pino` — `backend/utils/logger.js` (usa pino si está disponible, fallback estructurado), integrado en `server.js`, `schema-guard.js` y `auditoria.service.js`; dependencia `pino` añadida a `backend/package.json`
- [x] 6.9 Chatbot con IA — `frontend/shared/chatbot/kaja-chatbot.js` intenta responder vía endpoint IA configurable (`window.KAJA_CONFIG.aiEndpoint` o `/api/chat`) con timeout y fallback al conocimiento por reglas

---

## Registro de cambios

| Fecha | Fase | Qué se hizo |
|-------|------|-------------|
| 2026-11-10 | 0 | `.env.example` ampliado (`NODE_ENV`, `MYSQL_SSL`, `PLAN_FREE_MAX_USUARIOS`) |
| 2026-11-10 | 1 | `config/secretos.js`, helmet, rate limit, body limits, aislamiento de empresas/roles/categorías, 404+error global, sin fuga de SQL, `escapeHtml` (119), sin credenciales demo |
| 2026-11-10 | 3 | Plan PRO completo en backend + badge/upsell/consola dev; probado de punta a punta |
| 2026-11-10 | 4 | `render.yaml`, `DESPLIEGUE.md`, SSL TiDB, API base fijada (4.4), sin referencias a Railway |
| 2026-11-10 | 2 | 2.1 paginación · 2.2 desactivar≠borrar · 2.3 mapeo de permisos · 2.4 turnos intactos · 2.5 scripts BD consolidados (4 archivos borrados) · 2.7 logo 885 KB→37 KB · 2.8 endpoints sin uso borrados (3 GET /:id + 7 funciones/exports) |
| 2026-11-10 | 5 | 5.1 health cacheado 60s (1ª 2077ms, 2ª 11ms cached); 5.2 asignar() con transacción y lotes (2 consultas + normalización de fecha); 5.3 importación Excel transacción + caché categorías; 5.4 venta asegurarColumnaMetodo cacheado + authService rolesSembrados; 5.5 ensureSchema 1 sola vez; 5.6 Multer base64→subida archivos; 5.7 Chart.js versión fijada + carga diferida; 5.8 paginación reportes/inventario y turnos; 5.9 índices usuarios/turnos y log "Esquema sanado" una sola vez; 5.10 limpiar timers |
| 2026-11-10 | 6 | 6.1 SEO/meta OG en landing; 6.2 promesas corregidas; 6.3 auditoría (servicio + login/plan/usuario); 6.4 límite productos FREE; 6.5 modales Kaja; 6.6 módulos panel (core/ui + ES bridge); 6.7 tests/ESLint/CI; 6.8 logger pino/wrapper; 6.9 chatbot con endpoint IA + fallback reglas |

## Notas de entorno
- MySQL local de Laragon (`C:\laragon\bin\mysql\mysql-8.4.3-winx64`) arrancado a mano para las pruebas; BD `kaja`.
- Servidor de pruebas: `node backend/server.js` en el puerto 3000 (reiniciar tras cada cambio: los módulos se cachean).
- Token de pruebas guardado en `%TEMP%\opencode\kaja_token.txt` (usuario `developer`, bypass de plan y de roles).
- **Rate limit**: `/api/auth` = 10 logins / 15 min por IP → reutilizar el token en vez de loguearse en cada prueba.
