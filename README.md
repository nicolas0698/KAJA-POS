# KAJA — Sistema de gestión empresarial

KAJA centraliza inventario, ventas, usuarios, roles, turnos y acceso por empresa en una sola interfaz.
Frontend estático + backend Node.js + Express + MySQL + JWT.

## Estructura

```text
PROYECTO KAJA/
├── backend/                      API REST (Node.js + Express)
│   ├── server.js                 Punto de entrada: estáticos, rutas API, health
│   ├── config/                   conexion.js (pool MySQL)
│   ├── routes/                   Rutas de la API (auth, empresas, productos, ventas, turnos…)
│   ├── controllers/              Validan entrada y responden HTTP
│   ├── services/                 Lógica de negocio (auth, empresa, importacion, export)
│   ├── models/                   Consultas SQL (producto, venta, usuario, turno, categoria…)
│   ├── middlewares/              Autenticación, empresa y permisos
│   ├── database/                 schema-guard.js (esquema, roles y permisos al arrancar)
│   ├── .env.example              Variables de entorno de ejemplo
│   └── package.json
├── frontend/                     Interfaz web estática
│   ├── landing/                  Página pública de presentación
│   ├── panel/                    Panel interno: login + sistema
│   │   ├── index.html
│   │   ├── css/style.css
│   │   └── js/api.js, js/main.js
│   └── shared/chatbot/           Asistente virtual (usado por landing y panel)
└── README.md
```

El frontend es HTML/CSS/JS puro (sin build). `backend/server.js` lo sirve como
estáticos desde `frontend/` usando `FRONT_DIR = path.join(__dirname, '..', 'frontend')`.

### Variables de entorno

Todas se configuran en `backend/.env` (copia de `backend/.env.example`):

| Variable | Para qué | Nota |
|----------|----------|------|
| `MYSQL_URL` (o `MYSQLHOST/PORT/USER/PASSWORD/DATABASE`) | Conexión a la BD | En producción: TiDB Cloud (ver `DESPLIEGUE.md`) |
| `MYSQL_SSL` | TLS hacia TiDB | `true` en TiDB, `false` en MySQL local |
| `NODE_ENV` | Entorno | `production` activa los chequeos de seguridad |
| `JWT_SECRET` | Firma de los tokens | **Obligatorio cambiarlo en producción** (si no, el servidor no arranca) |
| `PORT` | Puerto del servidor | Render/Railway lo inyectan solo |
| `HOST` | Interfaz de escucha | **`0.0.0.0`**, nunca `127.0.0.1` |
| `ALLOWED_ORIGINS` | Orígenes CORS permitidos | Lista separada por coma; **sin tu dominio, el navegador no puede usar la API** |
| `PLAN_FREE_MAX_USUARIOS` | Límite de usuarios del plan FREE | Por defecto `3` |
| `DEV_USER` / `DEV_PASSWORD` | Usuario desarrollador | **Cambiar la contraseña** |

### Rutas del servidor

| Ruta | Contenido |
|------|-----------|
| `/landing/` | Página pública (antes `KAJA-FRONTED`) |
| `/panel/` | Login y sistema (antes `LOGIN-KAJA`) |
| `/api/...` | API REST |

Las rutas viejas `/KAJA-FRONTED` y `/LOGIN-KAJA` redirigen a las nuevas.

## Tecnologías
- Frontend: HTML5, CSS3, JS vanilla, Bootstrap 5, Chart.js, ExcelJS
- Backend: Node.js, Express, JWT, bcryptjs, CORS, helmet, express-rate-limit, ExcelJS
- DB: MySQL 8 (TiDB Cloud Starter en producción gratis; Laragon/XAMPP en local)
- Despliegue gratis: Cloudflare Pages (frontend) + Render (backend) → ver `DESPLIEGUE.md`
- Herramientas: pnpm, Git

## Instalación
```bash
# 1. Base de datos
# El esquema, los roles y los permisos se crean SOLOS al arrancar el
# servidor (database/schema-guard.js): no hay scripts manuales.

# 2. Backend
cd "PROYECTO KAJA/backend"
cp .env.example .env  # MYSQL*, PORT, HOST, JWT_SECRET, ALLOWED_ORIGINS
pnpm install
pnpm start
# página pública: http://localhost:3000/landing/
# panel:          http://localhost:3000/panel/
```

No hace falta instalar nada en `frontend/`: es HTML/CSS/JS puro que sirve el backend.

El esquema se sanea solo al arrancar (`database/schema-guard.js`): crea tablas y
columnas faltantes, de forma compatible con MySQL 8.

## Acceso

- **No hay registro público.** El login solo autentica cuentas de empresa ya creadas.
- El acceso es en **dos pasos**:
  1. Se valida el **NIT** y la contraseña de la empresa (`POST /api/auth/company-login`).
  2. El sistema muestra los **usuarios activos** de esa empresa; eliges uno y escribes su contraseña (`POST /api/auth/login`).
- Las empresas las crea el **desarrollador** desde `Empresas → Nueva empresa` (formulario con datos de la empresa, del administrador y del rol). Al guardar, se muestran las **credenciales** creadas y quedan en MySQL (endpoint `POST /api/empresas`, solo `DESARROLLADOR`/`DEVELOPER`).
- El usuario desarrollador se crea/habilita al arrancar con `DEV_USER` y `DEV_PASSWORD` (valores de `backend/.env`; **no están publicados**).
- La cabecera del panel muestra siempre **usuario, rol y empresa** de la sesión actual.

## Turnos (rejilla tipo Excel)

Sección **Turnos** del menú: las filas son los **empleados activos** de la empresa y las
columnas los días de la semana.

- Arrastra una etiqueta (`MANANA`, `TARDE`, `NOCHE`, `FINDE`) sobre la celda y se guarda sola.
- Arrastra una celda ya rellena a otra para mover el turno.
- Doble clic en la celda para quitar el turno.
- Botones para cambiar de semana y volver a la actual.

Endpoints: `GET /api/turnos/empleados`, `GET /api/turnos?desde&hasta`,
`POST /api/turnos/asignar` (guardado masivo de celdas). Los horarios se definen en el
servidor según el tipo de turno.

## Planes: FREE y PRO

El sistema tiene dos planes por empresa (columnas `empresas.plan`, `plan_vence`,
`limite_usuarios`):

| | FREE | PRO |
|---|---|---|
| Inventario, ventas, usuarios, roles, reportes | ✅ | ✅ |
| **Turnos** (rejilla semanal) | ❌ → aviso de mejora | ✅ |
| **Cantidad de usuarios** | hasta `PLAN_FREE_MAX_USUARIOS` (3 por defecto) | hasta el límite de su contrato |

- El backend aplica el plan con `requirePlan('PRO')`: sin PRO, `GET/POST /api/turnos*`
  responde `403 {"codigo":"PLAN_REQUIERE_PRO"}` y crear un usuario por encima del
  límite responde `403 {"codigo":"LIMITE_USUARIOS"}`.
- El frontend muestra el badge **PRO** en el menú y una pantalla de mejora con CTA.
- El **desarrollador** (`DESARROLLADOR`/`DEVELOPER`) tiene bypass: ve todo aunque la
  empresa sea FREE, y puede cambiar el plan desde la sección *Desarrollador web →
  Plan de la empresa* (o con `PUT /api/empresas/:id`, solo dev).
- El plan se lee de la base de datos en cada petición (no viaja en el JWT).

## Asistente virtual (chatbot)

Widget flotante disponible en la página pública y en el panel.
Archivos compartidos en `shared/chatbot/`:

```text
shared/chatbot/kaja-chatbot.js    Lógica y base de conocimiento
shared/chatbot/kaja-chatbot.css   Estilos y animaciones
```

Se carga con:

```html
<link rel="stylesheet" href="/shared/chatbot/kaja-chatbot.css">
<script src="/shared/chatbot/kaja-chatbot.js" data-logo="/landing/assets/logo-kaja.png"></script>
```

## Importar inventario desde Excel

En `Inventario` hay tres botones nuevos:

- **Plantilla** → descarga un `.xlsx` vacío con las columnas esperadas.
- **Importar Excel** → sube tu archivo; el sistema crea o actualiza productos.
- **Exportar** → descarga el inventario actual.

Reglas de la importación:

| Columna (acepta alias) | Uso |
|------------------------|-----|
| `codigo`, `cod`, `sku` | Clave. Si ya existe, **actualiza**; si no, crea. |
| `nombre`, `producto` | Obligatorio. Sin código se genera uno `PRD-#####`. |
| `categoria`, `grupo` | Se busca por nombre y se crea si no existe. |
| `precio_compra`, `costo` | Acepta formatos colombianos (`1.200,50`). |
| `precio`, `precio_venta`, `pvp` | Precio de venta. |
| `stock`, `existencias` | Cantidad inicial. |
| `descripcion`, `activo` | Opcionales. |

Sin código, la coincidencia se hace por nombre, así que recargar el mismo archivo
no duplica productos.

## Credenciales de prueba locales

```text
Usuario desarrollador: developer  (contraseña en backend/.env → DEV_PASSWORD)
Empresa:               KAJA Empresa Principal (NIT 900000001-1)
```

**No hay ninguna contraseña publicada en este repositorio** (ni en el código ni en el
bundle del frontend). Si es tu primera vez en local, define `DEV_PASSWORD` en
`backend/.env` y arranca: el usuario `developer` se crea o actualiza solo.
Las cuentas de cajero e inventario las crea el desarrollador desde el panel.

## Flujo
1. Login empresa (NIT+pass) → guarda empresaSession → habilita login staff.
2. Login usuario (usuario+rol+pass, JWT) → guarda token → carga productos → dashboard.
3. Dashboard: 4 KPIs + filtros Desde/Hasta + visor estadístico + Top/Stock crítico/Cajeros/Resumen.
4. Ventas: buscar por código/nombre, carrito, IVA 19%, crear venta (descuenta stock), ver/anular factura, exportar Excel.
5. Inventario: tabla real API, crear/editar/desactivar, categorías, exportar.
6. Admin: empresas/usuarios/roles CRUD real con validación pass ≥8.

## Dashboard estadístico (nuevo)
- Solo 4 cuadros: Ventas día, Facturas día, Ticket promedio, Valor inventario.
- Filtro `dash-filter-bar` responsive (antes se cortaba): Desde/Hasta/Filtrar a `/api/reportes/dashboard`.
- Visor grande `kaja-viewer` (canvas 340px) con selector:
  BARRAS (ventas por categoría), LÍNEA (ventas por día), PASTEL (proporción), HISTOGRAMA (6 intervalos precios), DISPERSIÓN (scatter stock vs precio), CAJA/Boxplot (min/Q1/mediana/Q3/max con CSS).
- Rotación automática: botón Auto ▶/Pausar, barra `kaja-rotate-bar` (6s por gráfico), click manual detiene auto.
- Funciones en `frontend/panel/js/main.js` (comentadas en español): `dibujarEstadisticasKaja`, `mostrarStatKaja`, `dibujarCajaKaja`, `activarBotonesStatKaja`, `iniciarAutoStatKaja`, `detenerAutoStatKaja`.

## Logins (nuevo)
- Logo único `frontend/landing/assets/logo-kaja.png` en empresa, admin y brand-bar (antes admin usaba otro archivo pequeño).
- CSS iguala tamaño: `.card-logo 72px` (60px móvil), `.brand-mini-logo 64px`, `object-fit:contain`, responsive.
- Mismo estilo, sin romper conexión `KajaApi.companyLogin/login`.

## Buenas prácticas aplicadas
- Funciones pequeñas, nombres claros, sin duplicar lógica.
- Se eliminó `renderDashboardStats` en desuso; `renderDashboardChart` queda solo como compatibilidad del mini-chart oculto.
- Comentarios en español en `main.js` (cabecera + visor), `api.js` (endpoints), `server.js` (rutas/estáticos), `style.css` (secciones KAJA fix/viewer).
- Validaciones: pass ≥8, rol válido, fechas Desde/Hasta, manejo try/catch con mensajes.
- Conexión intacta: `server.js` sirve `/landing` y `/panel` (y redirige las rutas viejas), **CORS restringido a `ALLOWED_ORIGINS`** (más localhost), `/api/health`; `api.js` con `health/syncCache/badge`.

## API principal
- `POST /api/auth/company-login` · `POST /api/auth/login` · `GET /api/auth/me`
- `GET /api/reportes/dashboard?desde&hasta` · `GET /api/reportes/inventario`
- `GET/POST /api/productos` · `PUT/DELETE /api/productos/:id` (sin `forzar` = desactivar; `?forzar=1` = borrado físico) · `POST /api/productos/importar` · `GET /api/productos/plantilla`
- `GET/POST /api/categorias` · `PUT/DELETE /api/categorias/:id`
- `GET/POST /api/ventas` · `GET /api/ventas/:id` · `PATCH /api/ventas/:id/anular`
- `GET/POST /api/empresas` · `PUT/DELETE /api/empresas/:id` · `PATCH /api/empresas/:id/estado` (plan solo con rol DESARROLLADOR)
- `GET/POST /api/usuarios` · `PUT/DELETE /api/usuarios/:id` · `PATCH /api/usuarios/:id/estado|password` (alta limitada por plan)
- `GET /api/roles` · `PUT /api/roles/:id` (solo DESARROLLADOR)
- `GET/POST /api/turnos` · `PATCH /api/turnos/:id/estado` · `DELETE /api/turnos/:id` · `POST /api/turnos/asignar` · `GET /api/turnos/empleados` (**plan PRO**)
- `GET /api/exportaciones/ventas.xlsx` · `inventario.xlsx` · `usuarios.xlsx`
- `GET /api/health` · `GET|POST /api/app/status|sync` (con token)

## Archivos clave comentados
- `frontend/panel/js/main.js`: cabecera + visor + CRUD, todo en español.
- `frontend/panel/js/api.js`: puente fetch + token + exports Excel.
- `frontend/panel/css/style.css`: secciones `KAJA fix barra filtros`, `logos mismo tamaño`, `visor grande con rotación`.
- `backend/server.js`: Express + estáticos + rutas API + health.

## Mejoras 2026-09-12 
- [x] Toasts `toastKaja(msg,tipo)` en `frontend/panel/js/main.js`: reemplaza `alert()` bloqueante, auto-cierra 3.2s, tipos ok/err/warn.
- [x] Bloqueo stock frontend en `addProductToCart`: valida `stock` vs carrito, toast `STOCK INSUFICIENTE`, no deja agregar de más.
- [x] Medio de pago + stock backend: `ventas.metodo_pago` (EFECTIVO/NEQUI/DAVIPLATA/TRANSFERENCIA/TARJETA), auto-crea columna, valida stock en transacción, selector en caja, columna Pago en facturas y ticket, filtro `?metodo_pago=`.
- [x] Inventario: columna **Categoría** en la tabla + botones **Desactivar** (soft delete, conserva historial) y **Eliminar** definitivo real (`DELETE /api/productos/:id?forzar=1`), que desvincula detalles de venta y borra movimientos para no romper historial.
- [x] Landing (`/landing/`): el panel del hero ahora es un **mockup del dashboard real** (sidebar, 4 KPIs, gráfico de ventas y top productos) en `main.js` + estilos `.kaja-dash-*` en `style.css`.
- [x] Iconos del dashboard: reemplazados por **Font Awesome** (`fa-sack-dollar`, `fa-file-invoice`, `fa-receipt`, `fa-boxes-stacked`) en `frontend/panel/index.html` + KPIs.
- [x] Factura **legislación colombiana (DIAN)**: encabezado con NIT, régimen, dirección/teléfono, resolución de facturación, adquiriente consumidor final, IVA 19% discriminado, **CUFE**, leyenda Art. 774 C.Co. y pie legal (`.ticket-legal`).







### Checklist antes de publicar

- [ ] `JWT_SECRET` aleatorio y distinto al de ejemplo
- [ ] `DEV_PASSWORD` cambiada (viene una de fábrica en `.env.example`)
- [ ] `ALLOWED_ORIGINS` con tus dominios reales (nadie más puede llamar a la API)
- [ ] `HOST=0.0.0.0` (si no, el proxy no alcanza el servidor)
- [ ] HTTPS habilitado
- [ ] `MySQL` con usuario sin privilegios de root
- [ ] Backup periódico de la base de datos

## Despliegue en producción (gratis)

Guía paso a paso en **`DESPLIEGUE.md`**: TiDB Cloud Starter (BD) + Render Web
Service (backend) + Cloudflare Pages (frontend), con todas las variables de
entorno y el checklist de seguridad.

## Estado
- Funcional en local y **lista para producción gratis** (ver `DESPLIEGUE.md`).
- Plan PRO implementado y probado: Turnos + límite de usuarios con bloqueo en
  backend (`403 PLAN_REQUIERE_PRO` / `LIMITE_USUARIOS`) y aviso en el frontend.
- Pendiente (ver `PROGRESO.md`): limpieza/rendimiento restantes de la fase 2 y 5.
