# API KAJA (PostgreSQL)

Backend nuevo de KAJA. Convive con el backend legacy (`backend/`) hasta el cutover.

## Requisitos

- Node 22+
- PostgreSQL 15+

## Puesta en marcha local

```bash
# 1. Crear el archivo de entorno
cp apps/api/.env.example apps/api/.env
# edita DATABASE_URL, JWT_SECRET y DEV_PASSWORD

# 2. Instalar dependencias desde la raiz
pnpm install

# 3. Crear el esquema y los seeds
pnpm -C apps/api migrate

# 4. Crear el usuario desarrollador
pnpm -C apps/api seed:dev

# 5. Verificar conexion y esquema
pnpm -C apps/api check

# 6. Arrancar en desarrollo
pnpm -C apps/api dev
```

La API escucha por defecto en `http://localhost:3001`.

## Docker

```bash
docker compose up --build
```

- Web (Nginx + React): `http://localhost:8080`
- API: `http://localhost:3001/api/health`
- PostgreSQL: `localhost:5432` (usuario/clave `kaja`)

El servicio `api` ejecuta `migrate` y `seed:dev` antes de arrancar. En produccion conviene
mover las migraciones al CI/pre-deploy.

## Estructura

```
apps/api/
├── db/migrations/        SQL puro versionado (0001_init, 0002_seed...)
├── scripts/seed-dev.js   Usuario desarrollador idempotente
├── src/
│   ├── app.js            createApp() sin listen
│   ├── server.js         listen + cierre limpio
│   ├── serverless.js     handler para Vercel/Lambda
│   ├── check.js          verificacion de conexion/esquema
│   ├── config/env.js     variables de entorno
│   └── db/
│       ├── pool.js       adaptador pg compatible con mysql2
│       └── migrate.js    runner de migraciones
```

## Adaptador `pg` compatible con `mysql2`

`src/db/pool.js` permite portar las consultas legacy sin reescribir las 147 llamadas de golpe:

```js
const { query, getConnection } = require('./db/pool');

const [rows] = await query('SELECT * FROM usuarios WHERE empresa_id = ?', [1]);
const [result] = await query('INSERT INTO categorias (empresa_id, nombre) VALUES (?, ?)', [1, 'General']);
// result.insertId, result.affectedRows
```

Reglas que aplica:

1. Traduce `?` a `$1..$n` fuera de strings y comentarios.
2. Agrega `RETURNING *` a los `INSERT` que no lo tengan.
3. Expone `insertId`, `affectedRows` y `getConnection()` con transacciones.

Lo que **no** puede traducir y hay que corregir a mano (PLAN §5.6):

- `IN (?)` con array → `= ANY($n)`
- `INSERT ... ON DUPLICATE KEY UPDATE` → `ON CONFLICT ... DO UPDATE`
- `GROUP_CONCAT` → `string_agg`
- `FIELD()` → `array_position`
- `DATE(col)` → `col::date`
- Backticks y `ENGINE=InnoDB`

## Siguiente paso

Portar los routers, controladores, servicios y modelos de `backend/` a `apps/api/src/`,
aplicando las correcciones de dialecto y montandolos en `src/app.js`. Hasta entonces, el
panel React consume el backend legacy mediante el proxy de Vite (`/api` → `:3000`).
