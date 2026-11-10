# DESPLIEGUE GRATIS DE KAJA (guía paso a paso)

Esta guía deja KAJA funcionando en internet **sin pagar nada**:

| Parte | Plataforma | Plan |
|---|---|---|
| Frontend (HTML/CSS/JS puro) | **Cloudflare Pages** → `https://<proyecto>.pages.dev` | Free |
| Backend (API Express) | **Render Web Service** → `https://<servicio>.onrender.com` | Free (duerme a los 15 min) |
| Base de datos (MySQL) | **TiDB Cloud Starter** (MySQL-compatible, puerto 4000, TLS obligatorio) | Free |

> Todo lo que sigue es copy-pasteable. Donde veas `<...>` reemplázalo con tu valor.
> No necesitas tarjeta de crédito en ninguno de los tres pasos.

---

## Paso 1 — Base de datos en TiDB Cloud

1. **Crear cuenta**: entra a <https://tidbcloud.com> y regístrate (se puede con GitHub o email).
2. **Crear la instancia**: en el dashboard → **Create Cluster** → elige la opción **Starter / Serverless (MySQL-compatible)** (la gratuita) → región cercana a tu usuarios → déjalo en el plan gratis.
3. **Obtener los datos de conexión**: en la instancia → pestaña **Connect** (o *Overview → Connection Info*) → elige **Public** endpoint y copia:
   - **Host** (algo como `gateway01.<region>.tidbcloud.com`)
   - **Port**: `4000` (siempre 4000 en TiDB, no es 3306)
   - **User** (normalmente `root` o el que te asigne)
   - **Password** (guárdala: no se vuelve a mostrar)
4. **Crear la base de datos**: el usuario por defecto no ve más que la base `test`. Crea la tuya desde el **SQL Window** del dashboard de TiDB:

   ```sql
   CREATE DATABASE IF NOT EXISTS kaja;
   ```

   > El nombre `kaja` es el que usa el backend por defecto (`MYSQLDATABASE`/`DB_NAME`). Si eliges otro, cámbialo en las variables del backend.

5. **SSL obligatorio**: el endpoint público de TiDB **exige TLS**; sin SSL la conexión es rechazada. Por eso el backend lleva `MYSQL_SSL=true` (nuevo soporte en `backend/config/conexion.js`: activa `ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true }`). También se puede forzar desde la propia URL con `?ssl=true`.

6. **Construir la `MYSQL_URL`** (así queda en Render):

   ```
   mysql://USUARIO:CLAVE@HOST:4000/kaja?ssl=true
   ```

   - `USUARIO`, `CLAVE` y `HOST` salen del paso 3. **El `?ssl=true` al final es lo que activa el TLS** (el backend también acepta `MYSQL_SSL=true` por separado).
   - **No te olvides el `/kaja`** (el nombre de la base de datos después del host: es la parte que el backend interpreta como `database`).
   - Si la contraseña tiene caracteres especiales (`@ # : / %` etc.), escápala con:

     ```bash
     node -e "console.log(encodeURIComponent('TU_CLAVE'))"
     ```

   - Verificación rápida (opcional) desde tu máquina:

     ```bash
     mysql -h HOST -P 4000 -u USUARIO -p --ssl-mode=REQUIRED kaja
     ```

> **Alternativa sin URL**: también puedes usar variables sueltas (`MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`) y activar `MYSQL_SSL=true`; la URL es solo más cómoda porque junta todo.

---

## Paso 2 — Backend en Render

1. Sube este repositorio a **GitHub** (si aún no está).
2. Entra a <https://render.com> → **New** → **Web Service** → conecta tu cuenta de GitHub → selecciona el repo de KAJA.
3. Render detecta el `package.json` de la **raíz** (el que usa pnpm workspaces para instalar `backend/`). Si te pide confirmar la configuración:
   - **Runtime**: Node
   - **Build Command**: `pnpm install`
   - **Start Command**: `pnpm start` (ejecuta `node backend/server.js`)
   - **Health Check Path**: `/api/health`
   - **Plan**: Free
4. **Variables de entorno** (botón *Environment* → *Add Environment Variable*). Lista completa:

   | Variable | Valor | Sensible | ¿Para qué sirve? |
   |---|---|---|---|
   | `NODE_ENV` | `production` | no | Modo producción: si `JWT_SECRET` o `DEV_PASSWORD` faltan o siguen con valores de ejemplo, el servidor **cancela el arranque** (fail-closed) en lugar de quedar abierto. |
   | `HOST` | `0.0.0.0` | no | Obligatorio para escuchar tras el proxy de Render (si es `localhost`, el proxy externo no conecta). |
   | `PORT` | **NO la definas** | — | **La inyecta Render automáticamente.** El backend ya la lee (`process.env.PORT`); fijarla a mano rompe el enlace con el proxy. |
   | `MYSQL_URL` | `mysql://USER:CLAVE@HOST:4000/kaja?ssl=true` | **sí** | Conexión a TiDB (Paso 1). |
   | `MYSQL_SSL` | `true` | no | Fuerza TLS aunque uses variables sueltas de BD. Requerido con TiDB. |
   | `JWT_SECRET` | *(generar abajo)* | **sí** | Firma de los tokens JWT. Mínimo 32 caracteres; si falta o es de ejemplo, el arranque se cancela. |
   | `DEV_USER` | `developer` | no | Usuario desarrollador que el servidor crea/verifica al arrancar. |
   | `DEV_PASSWORD` | *(poner una nueva)* | **sí** | ⚠️ **La contraseña de fábrica está publicada en el repo** (`backend/config/secretos.js` y README): si no la cambias, cualquiera entra como desarrollador. Mínimo 8 caracteres. |
   | `ALLOWED_ORIGINS` | `http://localhost:3000` *(de momento)* | no | Dominios del frontend permitidos por CORS (es **fail-closed**: sin el dominio de Pages el navegador bloquea todo). Se completa en el Paso 4. |
   | `PLAN_FREE_MAX_USUARIOS` | `3` | no | Tope de usuarios por empresa cuando su plan es FREE (las empresas PRO usan su propio límite). |
   | `JWT_EXPIRES_IN` | `8h` (opcional) | no | Duración del token de sesión; por defecto 8 h. |

5. **Generar `JWT_SECRET`** (cópialo y pégalo en Render):

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   Salen 96 caracteres hexadecimales, suficientes. Guárdalo en un lugar seguro (si lo pierdes, todos los usuarios se desconectan).

6. **Crea el servicio** y mira los **Logs** hasta ver algo como:

   ```
   ✅ Conectado a la base de datos
   Servidor escuchando en 0.0.0.0:<puerto>
   ```

   > Nota: el backend **crea las tablas solas** al arrancar (no hace falta importar el SQL a mano) y también crea/verifica el usuario `DEV_USER`. El esquema está en `backend/database/*.sql` por si quieres verlo o exportarlo.

7. **Cold start**: el plan gratis **duerme a los 15 minutos** sin tráfico y tarda **~1 minuto en despertar** (ver Paso 5). El dominio del servicio queda en `https://<tu-servicio>.onrender.com`.

---

## Paso 3 — Frontend en Cloudflare Pages

1. Entra a <https://dash.cloudflare.com> → **Workers & Pages** → **Create application** → pestaña **Pages** → **Connect to Git** → elige el repo de KAJA.
2. Configura el build (es HTML/CSS/JS puro, **no hay nada que compilar**):
   - **Framework preset**: `None`
   - **Build command**: *(vacío)*
   - **Build output directory**: *(vacío)*
   - **Root directory**: `frontend` ← **este es el punto clave**: la raíz del sitio es la carpeta `frontend/`, así que `/panel/`, `/landing/` y `/shared/` quedan en su lugar.
3. Despliega. Al terminar tendrás `https://<tu-proyecto>.pages.dev` (con HTTPS automático). Prueba `https://<tu-proyecto>.pages.dev/panel/` y `/landing/`.

### Fijar la URL de la API

Cloudflare Pages **no tiene el backend**: sin configurar nada, el panel intentaría llamar a `https://<tu-proyecto>.pages.dev/api` (que no existe) o a localhost. Hay que decirle dónde está la API de Render.

Edita **`frontend/panel/index.html`** y agrega `window.__KAJA_API_BASE__` **antes del bloque de configuración** (es decir, como primera línea del `<script>` que empieza con `window.KAJA_CONFIG = ...`, y en todo caso **antes de** `const candidateApis = [...]`):

```html
  <script>
    /* URL DE LA API EN PRODUCCION (Render) */
    window.__KAJA_API_BASE__ = 'https://<tu-servicio>.onrender.com/api';

    window.KAJA_CONFIG = window.KAJA_CONFIG || {};
    const candidateApis = [
      window.KAJA_CONFIG.apiBase,
      window.__KAJA_API_BASE__,
      /* ...el resto se queda igual... */
    ].filter(Boolean).map((value) => String(value).replace(/\/+$/, ''));
    /* ... */
  </script>
```

- `frontend/panel/js/api.js` y `frontend/panel/js/main.js` leen `window.KAJA_CONFIG.apiBase` y `window.__KAJA_API_BASE__`; con esta línea, la API queda fija en `https://<tu-servicio>.onrender.com/api` (termina en `/api`, sin barra final).
- **La landing no usa la API hoy** (`frontend/landing/` no hace `fetch`), así que no hay nada que configurar ahí; si en el futuro la usa, aplica la misma línea antes de su script.
- Sube el cambio (commit + push): Pages redespliega solo.

---

## Paso 4 — CORS (obligatorio: hoy es fail-closed)

El backend solo acepta peticiones desde orígenes listados en `ALLOWED_ORIGINS`. Si no agregas el dominio de Pages, el navegador bloquea el login con un error de CORS.

1. En Render → tu servicio → **Environment** → edita `ALLOWED_ORIGINS`.
2. Agrega el dominio de Cloudflare Pages **separado por coma**, con `https` y **sin** `/api`:

   ```
   http://localhost:3000,https://<tu-proyecto>.pages.dev
   ```

3. Guarda (Render reinicia el servicio automáticamente).

> `localhost` en cualquier puerto queda permitido por defecto para desarrollo. Usa `*` **solo** para pruebas rápidas: en producción deja la lista exacta.

---

## Paso 5 — Verificación

1. **Health check** (espera ~1 min la primera vez por el cold start):

   ```bash
   curl https://<tu-servicio>.onrender.com/api/health
   ```

   Debe responder JSON: `{"ok":true,"servicio":"kaja-api","hora":"...","esquema":{...}}`. También puedes abrir la URL en el navegador.

2. **Login**: entra a `https://<tu-proyecto>.pages.dev/panel/` e inicia sesión con `DEV_USER` y la `DEV_PASSWORD` que pusiste en Render.

3. **Probar CORS** (consola del navegador, estando en `pages.dev`):

   ```js
   fetch('https://<tu-servicio>.onrender.com/api/health').then(r => r.json()).then(console.log)
   ```

   Si falla, revisa `ALLOWED_ORIGINS` (Paso 4).

### Checklist de seguridad antes de abrir al público

- [ ] `JWT_SECRET` generado con el comando de arriba (96 hex) y **no** es uno de los valores de ejemplo.
- [ ] `DEV_PASSWORD` **cambiada** (la de fábrica está publicada en el repo).
- [ ] `ALLOWED_ORIGINS` contiene exactamente el dominio de Pages (`https://...pages.dev`, sin `/api`).
- [ ] `NODE_ENV=production` (así el servidor rechaza arrancar con secretos débiles).
- [ ] HTTPS en las tres piezas: Pages ✓, Render ✓, TiDB con `MYSQL_SSL=true` ✓.
- [ ] **Backups**: el plan gratis **no garantiza retención**; exporta periódicamente:

  ```bash
  mysqldump -h HOST -P 4000 -u USUARIO -p --ssl-mode=REQUIRED kaja > kaja_backup.sql
  ```

- [ ] Revisar los logs de Render el primer día y, cuando ya no lo necesites, desactivar el usuario `developer` desde el panel (el servidor solo lo crea si no existe).

---

## Alternativas gratis (por si alguna no te convence)

| Necesidad | Opción | Notas |
|---|---|---|
| Frontend | **Cloudflare Pages** (elegido) | `*.pages.dev`, HTTPS y CDN gratis. |
| | **Netlify** | Plan free con ~300 créditos/mes. |
| | **Vercel Hobby** | ⚠️ licencia **solo para uso no comercial**. |
| | **GitHub Pages** | Gratis, pero solo estático (sin funciones serverless). |
| Base de datos | **TiDB Cloud Starter** (elegido) | MySQL-compatible gratis, pero puerto 4000 con TLS obligatorio → requiere `MYSQL_SSL=true` (ya soportado). |
| | **Layerbase MariaDB Free** | MariaDB real en puerto estándar **sin TLS obligatorio → cero cambios de código**: no necesitas `MYSQL_SSL` ni `?ssl=true`. |
| Backend | **Render Web Service** (elegido) | Detecta pnpm/Node sin tocar nada (`render.yaml` incluido). |
| | Railway / Fly.io | Free tier muy reducido o de pago en 2026; comparar antes. |

---

## Limitaciones honestas del tier gratis (2026)

- **Render duerme**: sin tráfico a los **15 min**, el servicio se apaga; el primer request tarda **~1 minuto** en responder (cold start). Para demos puedes hacer un ping de mantenimiento cada ~10 min (consumes horas del plan) o simplemente avisar "espera un minuto la primera vez".
- **Render: horas y ancho de banda limitados por mes** (techo de GB transferidos y de horas de cómputo). Con tráfico bajo basta; una racha de visitas o descargas pesadas lo agota. Revisa el límite vigente en tu panel.
- **Render: poca RAM** (entorno pequeño, ~512 MB) y sin cron/triggers en el plan gratis.
- **Cloudflare Pages**: límites de builds por mes y de transferencia; el sitio con mucho tráfico pide plan de pago.
- **TiDB Starter**: cuota de almacenamiento y de operaciones; si la base crece, hay que subir de plan. **Sin backups garantizados** → exporta el SQL tú mismo (arriba).
- **Sin dominio propio gratis**: usarás `*.pages.dev` y `*.onrender.com`; el dominio propio aparte se paga (luego puedes apuntarlo sin tocar código).
- **Conclusión**: para un MVP, demo o uso interno con pocas empresas es perfecto. Si KAJA cobra clientes reales, el conjunto de herramientas suele salir entre ~USD 5 y 15/mes: es el primer dinero que hay que presupuestar.
