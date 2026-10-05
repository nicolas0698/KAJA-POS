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
│   ├── database/                 schema-guard.js, migrate.js, setup-db.js, *.sql
│   ├── .env.example              Variables de entorno de ejemplo
│   └── package.json
├── frontend/                     Interfaz web estática
│   ├── landing/                  Página pública de presentación
│   ├── panel/                    Panel interno: login + sistema
│   │   ├── index.html
│   │   ├── css/style.css
│   │   └── js/api.js, js/main.js
│   └── shared/chatbot/           Asistente virtual (usado por landing y panel)
├── deploy/
│   └── nginx-kaja.conf.example    Nginx + HTTPS + systemd para servidor propio
├── Dockerfile                     Imagen de producción (Railway y servidor propio)
├── .dockerignore
├── railway.json                   Configuración de despliegue en Railway
└── README.md
```

El frontend es HTML/CSS/JS puro (sin build). `backend/server.js` lo sirve como
estáticos desde `frontend/` usando `FRONT_DIR = path.join(__dirname, '..', 'frontend')`.

### Variables de entorno

Todas se configuran en `backend/.env` (copia de `backend/.env.example`):

| Variable | Para qué | Nota |
|----------|----------|------|
| `MYSQLHOST/PORT/USER/PASSWORD/DATABASE` | Conexión a la BD | Railway: usar `MYSQL_URL` |
| `JWT_SECRET` | Firma de los tokens | **Cambiar en producción** |
| `PORT` | Puerto del servidor | Railway lo inyecta solo |
| `HOST` | Interfaz de escucha | **`0.0.0.0`**, nunca `127.0.0.1` |
| `ALLOWED_ORIGINS` | Orígenes CORS permitidos | Agregar aquí tu dominio |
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
- Backend: Node.js, Express, JWT, bcryptjs, CORS, ExcelJS
- DB: MySQL 8 (Laragon/XAMPP)
- Herramientas: npm, Git

## Instalación
```bash
# 1. Base de datos
# El esquema se crea solo al arrancar el servidor (database/schema-guard.js).
# Si prefieres crearla a mano: npm run setup-db

# 2. Backend
cd "PROYECTO KAJA/backend"
cp .env.example .env  # DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, DB_PORT, PORT, JWT_SECRET
npm install
npm start
# página pública: http://localhost:3000/landing/
# panel:          http://localhost:3000/panel/
```

No hace falta instalar nada en `frontend/`: es HTML/CSS/JS puro que sirve el backend.

El esquema se sanea solo al arrancar (`database/schema-guard.js`): crea tablas y
columnas faltantes, de forma compatible con MySQL 8.

## Acceso y empresas

- **No hay registro público.** El login solo autentica cuentas de empresa ya creadas.
- El acceso es en **dos pasos**:
  1. Se valida el **NIT** y la contraseña de la empresa.
  2. El sistema muestra los **usuarios activos** de esa empresa; eliges uno y escribes su contraseña.
- Las empresas las crea el **desarrollador** desde `Empresas → Nueva empresa` (formulario con datos de la empresa, del administrador y del rol). Al guardar, se muestran las **credenciales** creadas y quedan en MySQL (endpoint `POST /api/empresas`, solo `DESARROLLADOR`/`DEVELOPER`).
- El usuario desarrollador se crea/habilita al arrancar con `DEV_USER` y `DEV_PASSWORD`.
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

## Credenciales demo
```text
Usuario desarrollador: developer / KajaDev2026!  (Rol: DESARROLLADOR)
Empresa: KAJA Empresa Principal
```
Las cuentas de cajero e inventario las crea el desarrollador.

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
- Funciones en `LOGIN-KAJA/js/main.js` (comentadas en español): `dibujarEstadisticasKaja`, `mostrarStatKaja`, `dibujarCajaKaja`, `activarBotonesStatKaja`, `iniciarAutoStatKaja`, `detenerAutoStatKaja`.

## Logins (nuevo)
- Logo único `frontend/landing/assets/logo-kaja.png` en empresa, admin y brand-bar (antes admin usaba otro archivo pequeño).
- CSS iguala tamaño: `.card-logo 72px` (60px móvil), `.brand-mini-logo 64px`, `object-fit:contain`, responsive.
- Mismo estilo, sin romper conexión `KajaApi.companyLogin/login`.

## Buenas prácticas aplicadas
- Funciones pequeñas, nombres claros, sin duplicar lógica.
- Se eliminó `renderDashboardStats` en desuso; `renderDashboardChart` queda solo como compatibilidad del mini-chart oculto.
- Comentarios en español en `main.js` (cabecera + visor), `api.js` (endpoints), `server.js` (rutas/estáticos), `style.css` (secciones KAJA fix/viewer).
- Validaciones: pass ≥8, rol válido, fechas Desde/Hasta, manejo try/catch con mensajes.
- Conexión intacta: `server.js` sirve `/landing` y `/panel` (y redirige las rutas viejas), CORS abierto, `/api/health`; `api.js` con `health/syncCache/badge`.

## API principal
- `POST /api/auth/empresa` `POST /api/auth/login` `GET /api/auth/perfil`
- `GET /api/reportes/dashboard?desde&hasta` `GET /api/reportes/inventario`
- `GET/POST /api/productos` `PUT /api/productos/:id` `PATCH /api/productos/:id/estado`
- `GET/POST /api/categorias` `PUT /api/categorias/:id`
- `GET/POST /api/ventas` `GET /api/ventas/:id` `PATCH /api/ventas/:id/anular`
- `GET/POST /api/empresas` `GET/POST /api/usuarios` `GET /api/roles`
- `GET /api/exportaciones/*` (inventario, ventas, usuarios en Excel)

## Archivos clave comentados
- `frontend/panel/js/main.js`: cabecera + visor + CRUD, todo en español.
- `frontend/panel/js/api.js`: puente fetch + token + exports Excel.
- `frontend/panel/css/style.css`: secciones `KAJA fix barra filtros`, `logos mismo tamaño`, `visor grande con rotación`.
- `backend/server.js`: Express + estáticos + rutas API + health.

## Mejoras 2026-09-12 (entrega por partes completas, sin dejar a medias)
- [x] Toasts `toastKaja(msg,tipo)` en `frontend/panel/js/main.js`: reemplaza `alert()` bloqueante, auto-cierra 3.2s, tipos ok/err/warn.
- [x] Bloqueo stock frontend en `addProductToCart`: valida `stock` vs carrito, toast `STOCK INSUFICIENTE`, no deja agregar de más.
- [x] Medio de pago + stock backend: `ventas.metodo_pago` (EFECTIVO/NEQUI/DAVIPLATA/TRANSFERENCIA/TARJETA), auto-crea columna, valida stock en transacción, selector en caja, columna Pago en facturas y ticket, filtro `?metodo_pago=`.
- [x] Inventario: columna **Categoría** en la tabla + botón **Eliminar definitivo** real (`DELETE /api/productos/:id?forzar=1`), desvincula detalles de venta y borra movimientos para no romper historial.
- [x] Landing (`/landing/`): el panel del hero ahora es un **mockup del dashboard real** (sidebar, 4 KPIs, gráfico de ventas y top productos) en `main.js` + estilos `.kaja-dash-*` en `style.css`.
- [x] Iconos del dashboard: reemplazados por **Font Awesome** (`fa-sack-dollar`, `fa-file-invoice`, `fa-receipt`, `fa-boxes-stacked`) en `frontend/panel/index.html` + KPIs.
- [x] Factura **legislación colombiana (DIAN)**: encabezado con NIT, régimen, dirección/teléfono, resolución de facturación, adquiriente consumidor final, IVA 19% discriminado, **CUFE**, leyenda Art. 774 C.Co. y pie legal (`.ticket-legal`).

## Despliegue

El proyecto está preparado para funcionar **en Railway** y **en un servidor propio
con dominio propio**, sin cambiar código: todo se configura por variables de entorno.

El `Dockerfile` es la vía común. Railway lo detecta solo; en un servidor propio
puedes usar el mismo Dockerfile o instalar el servicio con systemd.

### Opción A — Railway

1. Conecta el repositorio de GitHub en Railway.
2. Railway detecta el `Dockerfile` automáticamente.
   - **Root Directory**: déjalo en la raíz del repo (vacío).
3. Crea una base de datos MySQL (plugin de Railway o externa) y define:

```bash
MYSQL_URL=mysql://usuario:clave@host:3306/kaja
JWT_SECRET=<genera uno aleatorio>
ALLOWED_ORIGINS=https://tu-proyecto.up.railway.app
DEV_USER=developer
DEV_PASSWORD=<contraseña fuerte>
```

4. `railway.json` ya define el **healthcheck** en `/api/health` y el reinicio automático.
5. El esquema de la base de datos se crea solo al arrancar (`database/schema-guard.js`).

Para generar un `JWT_SECRET` seguro:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Opción B — Servidor propio con dominio

Guía completa paso a paso (Nginx + HTTPS + systemd) en
**`deploy/nginx-kaja.conf.example`**. Resumen:

```bash
# 1. Construir la imagen
docker build -t kaja .

# 2. Ejecutarla
docker run -d --name kaja --restart unless-stopped \
  -p 3000:3000 \
  --env-file backend/.env \
  kaja

# 3. Nginx como proxy inverso con HTTPS (ver deploy/nginx-kaja.conf.example)
sudo certbot --nginx -d tudominio.com -d www.tudominio.com
```

En `backend/.env` para tu dominio:
```bash
HOST=0.0.0.0
ALLOWED_ORIGINS=https://tudominio.com,https://www.tudominio.com
```

### Al comprar el dominio

1. Apunta el dominio a la IP del servidor (o al dominio de Railway).
2. Agrega `https://tudominio.com` a `ALLOWED_ORIGINS` y reinicia el servicio.
3. En Railway puedes dominio propio en *Settings → Networking → Custom Domain*;
   Railway gestiona el certificado HTTPS automáticamente.

### Checklist antes de publicar

- [ ] `JWT_SECRET` aleatorio y distinto al de ejemplo
- [ ] `DEV_PASSWORD` cambiada (viene una de fábrica en `.env.example`)
- [ ] `ALLOWED_ORIGINS` con tus dominios reales (nadie más puede llamar a la API)
- [ ] `HOST=0.0.0.0` (si no, el proxy no alcanza el servidor)
- [ ] HTTPS habilitado
- [ ] `MySQL` con usuario sin privilegios de root
- [ ] Backup periódico de la base de datos

### Si Railway no muestra los cambios

Casi siempre es una de estas dos cosas:

1. **Root Directory mal configurado.** En Railway → *Settings → Build*,
   el **Root Directory debe estar vacío** (raíz del repo). Si todavía dice
   `kaja-server`, el build falla porque esa carpeta ya no existe y Railway
   sigue sirviendo el despliegue anterior.
2. **Caché del navegador.** El backend ya envía `Cache-Control: no-store`,
   pero el navegador puede tener el `index.html` viejo en su disco.
   Haz una recarga forzada: **Ctrl+Shift+R** (o **Ctrl+F5**).

Cada archivo del frontend lleva un `?v=` en el `index.html`. Al publicar
cambios, sube ese número para forzar al navegador a recargar el archivo.

## Estado
Demo local funcional. Para producción: JWT secreto fuerte, HTTPS, paginación total, permisos por rol en backend y backup de la base de datos.
