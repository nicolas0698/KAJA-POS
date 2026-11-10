/**
 * GUARDIA DE ESQUEMA (sanador idempotente, compatible con MySQL 8).
 * Se ejecuta en cada arranque del servidor ANTES de aceptar peticiones.
 * - Crea las tablas que falten (esquema unico y completo: era la fuente
 *   de verdad que antes estaba repartida en setup-db.js / migrate.js,
 *   retirados en la fase 2.5).
 * - Agrega las columnas que falten usando information_schema
 *   (NO usa "ADD COLUMN IF NOT EXISTS" porque MySQL lo rechaza: es sintaxis de MariaDB).
 * - Siembra roles, permisos base, permisos por rol y la categoria "General" por empresa.
 * - NUNCA borra datos: solo agrega lo faltante.
 */
const conexionPool = require('../config/conexion');
const logger = require('../utils/logger');

/* LIMITE DE TIEMPO: EVITA QUE EL ARRANQUE O /api/health SE QUEDEN COLGADOS
   CUANDO LA BASE DE DATOS NO RESPONDE (ANTES EL SERVIDOR NO LLEGABA A ESCUCHAR). */
const conLimiteDeTiempo = (promesa, ms, valorPorDefecto) => Promise.race([
    promesa,
    new Promise((resolve) => setTimeout(() => resolve(valorPorDefecto), ms))
]);

/* SONDA RAPIDA DE CONEXION: SOLO ESCRIBE EN LA BASE SI RESPONDE EN POCOS SEGUNDOS */
const baseDisponible = async (db, ms = 6000) => {
    const sonda = (async () => {
        await db.query('SELECT 1');
        return true;
    })();
    const result = await conLimiteDeTiempo(sonda, ms, null);
    if (result === null) {
        console.warn(`⚠️ La base de datos no respondió en ${ms} ms: se omite el saneamiento del esquema por ahora`);
        return false;
    }
    return result;
};


const TABLE_DDLS = [
    ['empresas', `CREATE TABLE IF NOT EXISTS empresas (
        id INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(150) NOT NULL,
        nit VARCHAR(20) NOT NULL UNIQUE,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        password_hash VARCHAR(255) NULL,
        plan ENUM('FREE','PRO') NOT NULL DEFAULT 'FREE',
        plan_vence DATE NULL,
        limite_usuarios INT NOT NULL DEFAULT 3,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uk_empresas_nit (nit)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['roles', `CREATE TABLE IF NOT EXISTS roles (
        id INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(50) NOT NULL,
        descripcion VARCHAR(255) NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uk_roles_nombre (nombre)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['permisos', `CREATE TABLE IF NOT EXISTS permisos (
        id INT NOT NULL AUTO_INCREMENT,
        codigo VARCHAR(80) NOT NULL,
        nombre VARCHAR(150) NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uk_permisos_codigo (codigo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['rol_permisos', `CREATE TABLE IF NOT EXISTS rol_permisos (
        rol_id INT NOT NULL,
        permiso_id INT NOT NULL,
        PRIMARY KEY (rol_id, permiso_id),
        CONSTRAINT fk_rol_permisos_rol FOREIGN KEY (rol_id) REFERENCES roles (id),
        CONSTRAINT fk_rol_permisos_permiso FOREIGN KEY (permiso_id) REFERENCES permisos (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['usuarios', `CREATE TABLE IF NOT EXISTS usuarios (
        id INT NOT NULL AUTO_INCREMENT,
        usuario VARCHAR(150) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        nombre VARCHAR(150) NULL,
        email VARCHAR(254) NULL,
        telefono VARCHAR(40) NULL,
        empresa_id INT NULL,
        rol VARCHAR(50) NOT NULL DEFAULT 'CAJERO',
        rol_id INT NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        fecha_creacion DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uk_usuarios_usuario (usuario),
        KEY idx_usuarios_empresa (empresa_id),
        KEY idx_usuarios_activo (activo),
        CONSTRAINT fk_usuarios_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['categorias', `CREATE TABLE IF NOT EXISTS categorias (
        id INT NOT NULL AUTO_INCREMENT,
        empresa_id INT NOT NULL,
        nombre VARCHAR(80) NOT NULL,
        icono VARCHAR(80) NULL DEFAULT NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uk_categorias_empresa_nombre (empresa_id, nombre),
        KEY idx_categorias_empresa_activo (empresa_id, activo),
        CONSTRAINT fk_categorias_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['productos_producto', `CREATE TABLE IF NOT EXISTS productos_producto (
        id BIGINT NOT NULL AUTO_INCREMENT,
        empresa_id INT NOT NULL,
        codigo VARCHAR(40) NOT NULL,
        nombre VARCHAR(150) NOT NULL,
        descripcion TEXT NULL,
        categoria_id INT NULL,
        precio_compra DECIMAL(12,2) NOT NULL DEFAULT 0,
        precio DECIMAL(12,2) NOT NULL DEFAULT 0,
        stock INT NOT NULL DEFAULT 0,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uk_productos_empresa_codigo (empresa_id, codigo),
        KEY idx_productos_empresa_activo (empresa_id, activo),
        KEY idx_productos_categoria (categoria_id),
        CONSTRAINT fk_productos_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id),
        CONSTRAINT fk_productos_categoria FOREIGN KEY (categoria_id) REFERENCES categorias (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['ventas', `CREATE TABLE IF NOT EXISTS ventas (
        id BIGINT NOT NULL AUTO_INCREMENT,
        empresa_id INT NOT NULL,
        usuario_id INT NULL,
        numero_factura VARCHAR(40) NOT NULL,
        caja VARCHAR(80) NOT NULL DEFAULT 'Caja principal',
        metodo_pago VARCHAR(20) NOT NULL DEFAULT 'EFECTIVO',
        subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
        iva DECIMAL(12,2) NOT NULL DEFAULT 0,
        total DECIMAL(12,2) NOT NULL DEFAULT 0,
        estado ENUM('EMITIDA','ANULADA') NOT NULL DEFAULT 'EMITIDA',
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_anulacion DATETIME NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uk_ventas_empresa_factura (empresa_id, numero_factura),
        KEY idx_ventas_empresa_fecha (empresa_id, fecha_creacion),
        KEY idx_ventas_empresa_estado (empresa_id, estado),
        CONSTRAINT fk_ventas_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id),
        CONSTRAINT fk_ventas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['turnos', `CREATE TABLE IF NOT EXISTS turnos (
        id INT NOT NULL AUTO_INCREMENT,
        empresa_id INT NOT NULL,
        nombre VARCHAR(60) NOT NULL,
        fecha DATE NOT NULL,
        hora_inicio TIME NOT NULL,
        hora_fin TIME NOT NULL,
        usuario_id INT NULL,
        estado ENUM('PROGRAMADO','EN_CURSO','CERRADO') NOT NULL DEFAULT 'PROGRAMADO',
        notas VARCHAR(255) NULL,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_turnos_empresa_fecha (empresa_id, fecha),
        CONSTRAINT fk_turnos_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id),
        CONSTRAINT fk_turnos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['venta_detalles', `CREATE TABLE IF NOT EXISTS venta_detalles (
        id BIGINT NOT NULL AUTO_INCREMENT,
        venta_id BIGINT NOT NULL,
        producto_id BIGINT NULL,
        codigo VARCHAR(40) NOT NULL,
        nombre_producto VARCHAR(150) NOT NULL,
        cantidad INT NOT NULL,
        precio_unitario DECIMAL(12,2) NOT NULL,
        subtotal DECIMAL(12,2) NOT NULL,
        PRIMARY KEY (id),
        KEY idx_venta_detalles_venta (venta_id),
        CONSTRAINT fk_venta_detalles_venta FOREIGN KEY (venta_id) REFERENCES ventas (id),
        CONSTRAINT fk_venta_detalles_producto FOREIGN KEY (producto_id) REFERENCES productos_producto (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['movimientos_inventario', `CREATE TABLE IF NOT EXISTS movimientos_inventario (
        id BIGINT NOT NULL AUTO_INCREMENT,
        empresa_id INT NOT NULL,
        producto_id BIGINT NOT NULL,
        usuario_id INT NULL,
        tipo ENUM('ENTRADA','SALIDA','AJUSTE','VENTA','ANULACION_VENTA') NOT NULL,
        cantidad INT NOT NULL,
        referencia VARCHAR(120) NULL,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_movimientos_empresa_fecha (empresa_id, fecha_creacion),
        CONSTRAINT fk_movimientos_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id),
        CONSTRAINT fk_movimientos_producto FOREIGN KEY (producto_id) REFERENCES productos_producto (id),
        CONSTRAINT fk_movimientos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
    ['auditoria', `CREATE TABLE IF NOT EXISTS auditoria (
        id BIGINT NOT NULL AUTO_INCREMENT,
        empresa_id INT NULL,
        usuario_id INT NULL,
        entidad VARCHAR(80) NOT NULL,
        entidad_id BIGINT NULL,
        accion VARCHAR(80) NOT NULL,
        detalle JSON NULL,
        fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_auditoria_empresa_fecha (empresa_id, fecha_creacion),
        CONSTRAINT fk_auditoria_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id),
        CONSTRAINT fk_auditoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`]
];

const COLUMNS = [
    ['empresas', 'password_hash', 'VARCHAR(255) NULL'],
    /* PLAN COMERCIAL (fase 3): FREE/PRO + vencimiento + limite de usuarios */
    ['empresas', 'plan', "ENUM('FREE','PRO') NOT NULL DEFAULT 'FREE'"],
    ['empresas', 'plan_vence', 'DATE NULL'],
    ['empresas', 'limite_usuarios', 'INT NOT NULL DEFAULT 3'],
    ['roles', 'activo', 'TINYINT(1) NOT NULL DEFAULT 1'],
    ['usuarios', 'nombre', 'VARCHAR(150) NULL'],
    ['usuarios', 'email', 'VARCHAR(254) NULL'],
    ['usuarios', 'telefono', 'VARCHAR(40) NULL'],
    ['usuarios', 'rol_id', 'INT NULL'],
    ['usuarios', 'fecha_creacion', 'DATETIME NULL DEFAULT CURRENT_TIMESTAMP'],
    ['usuarios', 'updated_at', 'DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ['categorias', 'icono', 'VARCHAR(80) NULL DEFAULT NULL'],
    ['productos_producto', 'categoria_id', 'INT NULL'],
    /* ESTA ES LA COLUMNA QUE HOY ROMPE /api/productos EN PRODUCCION */
    ['productos_producto', 'precio_compra', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
    ['productos_producto', 'updated_at', 'DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ['ventas', 'usuario_id', 'INT NULL'],
    ['ventas', 'metodo_pago', "VARCHAR(20) NOT NULL DEFAULT 'EFECTIVO'"],
    ['ventas', 'fecha_anulacion', 'DATETIME NULL']
];

/* COLUMNAS QUE DEBEN SER NULLABLES.
   En bases viejas venta_detalles.producto_id quedo NOT NULL y eso impedia borrar un producto
   que ya tenia ventas (error FK ER_ROW_IS_REFERENCED_2). Al volverla NULL el detalle de la
   venta se conserva (codigo, nombre, cantidad y precio) y solo se desasocia del producto. */
const NULLABLES = [
    ['venta_detalles', 'producto_id']
];

/* INDICES (5.9). Lista aparte de TABLE_DDLS a proposito: un
   CREATE TABLE IF NOT EXISTS NO añade claves a una tabla que ya existe,
   asi que los indices se crean aqui, de forma idempotente, tanto para
   bases nuevas como para las viejas. Se comprueba antes en
   information_schema.STATISTICS para no repetir el ALTER. */
const INDEXES = [
    /* El listado de usuarios SIEMPRE filtra por empresa y a veces por rol
       (usuario.model.js: u.empresa_id = ? [AND u.rol = ?]): el compuesto
       sirve para ambas cosas y para el ORDER BY u.rol. */
    ['usuarios', 'idx_usuarios_empresa_rol', ['empresa_id', 'rol']],
    /* Consulta de turnos por empleado: rejilla y listado por usuario
       (turno.model.js: usuario_id = ? [AND fecha entre ? y ?]). */
    ['turnos', 'idx_turnos_usuario_fecha', ['usuario_id', 'fecha']]
];

/* PERMISOS BASE (idempotente: INSERT IGNORE es valido en MySQL).
   Sin la fila en la tabla permisos, authService no podria asignar el permiso al rol.
   Esta lista es la FUENTE UNICA desde la fase 2.5: los scripts antiguos
   (migrate.js, setup-db.js, kaja_complete.sql) se retiraron y todo lo que
   faltaba se sanaba aqui, al arrancar. */
const PERMISOS = [
    ['EMPRESA_VER', 'Ver empresas'],
    ['EMPRESA_CREAR', 'Crear empresas'],
    ['EMPRESA_EDITAR', 'Editar empresas'],
    ['USUARIO_VER', 'Ver usuarios'],
    ['USUARIO_CREAR', 'Crear usuarios'],
    ['USUARIO_EDITAR', 'Editar usuarios'],
    ['USUARIO_DESACTIVAR', 'Activar o desactivar usuarios'],
    ['CATEGORIA_VER', 'Ver categorías'],
    ['CATEGORIA_CREAR', 'Crear categorías'],
    ['CATEGORIA_EDITAR', 'Editar categorías'],
    ['CATEGORIA_DESACTIVAR', 'Activar o desactivar categorías'],
    ['PRODUCTO_VER', 'Ver productos'],
    ['PRODUCTO_CREAR', 'Crear productos'],
    ['PRODUCTO_EDITAR', 'Editar productos'],
    ['PRODUCTO_DESACTIVAR', 'Activar o desactivar productos'],
    ['VENTA_CREAR', 'Crear ventas'],
    ['VENTA_VER', 'Ver ventas'],
    ['VENTA_ANULAR', 'Anular ventas'],
    ['TURNO_GESTIONAR', 'Programar y eliminar turnos'],
    ['REPORTE_VER', 'Ver reportes'],
    ['REPORTE_EXPORTAR', 'Exportar reportes']
];

const ROLES = [
    ['ADMINISTRADOR', 'Acceso completo al sistema'],
    ['CAJERO', 'Operación de ventas y caja'],
    ['INVENTARIO', 'Gestión de productos y categorías'],
    ['DESARROLLADOR', 'Superusuario con acceso total al backend'],
    ['EDITOR', 'Editor con permisos administrativos amplios'],
    ['DEVELOPER', 'Alias de desarrollador y mantenimiento técnico']
];

/* PERMISOS POR ROL (semillas por defecto de una instalacion nueva).
   Solo se asignan a un rol que NO tiene ningun permiso registrado:
   asi jamas se pisa una personalizacion hecha por el cliente. */
const TODOS_LOS_CODIGOS = PERMISOS.map(([codigo]) => codigo);
const ROL_PERMISOS = {
    ADMINISTRADOR: TODOS_LOS_CODIGOS,
    DESARROLLADOR: TODOS_LOS_CODIGOS,
    EDITOR: TODOS_LOS_CODIGOS,
    DEVELOPER: TODOS_LOS_CODIGOS,
    CAJERO: ['PRODUCTO_VER', 'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR', 'TURNO_GESTIONAR', 'REPORTE_VER'],
    INVENTARIO: ['PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR', 'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR']
};

const tableExists = async (db, table) => {
    const [rows] = await db.query(
        `SELECT 1 FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
        [table]
    );
    return rows.length > 0;
};

const columnExists = async (db, table, column) => {
    const [rows] = await db.query(
        `SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        [table, column]
    );
    return rows.length > 0;
};

const indexExists = async (db, table, indexName) => {
    const [rows] = await db.query(
        `SELECT 1 FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
        [table, indexName]
    );
    return rows.length > 0;
};

/* SANA LA ESTRUCTURA. Devuelve el resumen de lo reparado. */
const ensureSchema = async (db = conexionPool) => {
    const resumen = { tablasCreadas: [], columnasAgregadas: [], columnasAjustadas: [], indicesCreados: [], rolesCreados: 0, permisosCreados: 0, permisosAsignados: 0, categoriasCreadas: 0 };

    /* SI LA BASE NO RESPONDE RAPIDO, NO SE INTENTA SANEAR (EVITA COLGAR EL ARRANQUE). */
    if (!(await baseDisponible(db))) return resumen;

    for (const [table, ddl] of TABLE_DDLS) {
        try {
            if (await tableExists(db, table)) continue;
            await db.query(ddl);
            resumen.tablasCreadas.push(table);
        } catch (error) {
            console.warn(`⚠️ No se pudo crear la tabla ${table}:`, error.message || error);
        }
    }

    for (const [table, column, definition] of COLUMNS) {
        try {
            if (!(await tableExists(db, table))) continue;
            if (await columnExists(db, table, column)) continue;
            await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
            resumen.columnasAgregadas.push(`${table}.${column}`);
        } catch (error) {
            console.warn(`⚠️ No se pudo agregar ${table}.${column}:`, error.message || error);
        }
    }

    /* COLUMNAS QUE DEBEN SER NULLABLES (idempotente: solo altera si hoy son NOT NULL).
       OJO: information_schema devuelve las claves EN MAYUSCULAS (IS_NULLABLE,
       COLUMN_TYPE). Leerlas en minusculas devolvia undefined y el ALTER quedaba
       "MODIFY COLUMN producto_id undefined NULL", que es SQL invalido. */
    for (const [table, column] of NULLABLES) {
        try {
            if (!(await tableExists(db, table))) continue;
            const [cols] = await db.query(
                `SELECT IS_NULLABLE AS is_nullable, COLUMN_TYPE AS column_type
                 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
                [table, column]
            );
            if (!cols.length) continue;

            const info = cols[0];
            const tipo = info.column_type || info.COLUMN_TYPE;
            const nullable = info.is_nullable || info.IS_NULLABLE;

            if (!tipo) {
                console.warn(`⚠️ No se pudo leer el tipo de ${table}.${column}: information_schema no devolvio COLUMN_TYPE`);
                continue;
            }
            if (String(nullable).toUpperCase() === 'YES') continue;

            await db.query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` ${tipo} NULL`);
            resumen.columnasAjustadas.push(`${table}.${column} -> NULL`);
        } catch (error) {
            console.warn(`⚠️ No se pudo hacer nullable ${table}.${column}:`, error.message || error);
        }
    }

    /* INDICES (5.9): solo si no existen ya (information_schema.STATISTICS). */
    for (const [table, indexName, columnas] of INDEXES) {
        try {
            if (!(await tableExists(db, table))) continue;
            if (await indexExists(db, table, indexName)) continue;
            const columnasSql = columnas.map((column) => `\`${column}\``).join(', ');
            await db.query(`CREATE INDEX \`${indexName}\` ON \`${table}\` (${columnasSql})`);
            resumen.indicesCreados.push(`${indexName} (${columnas.join(', ')})`);
        } catch (error) {
            console.warn(`⚠️ No se pudo crear el índice ${indexName}:`, error.message || error);
        }
    }

    /* EL ENUM DE ROLES DEBE ACEPTAR LOS ROLES TECNICOS */
    try {
        await db.query(`ALTER TABLE usuarios MODIFY COLUMN rol
            ENUM('ADMINISTRADOR','CAJERO','INVENTARIO','DESARROLLADOR','EDITOR','DEVELOPER')
            NOT NULL DEFAULT 'CAJERO'`);
    } catch (error) {
        console.warn('⚠️ No se pudo ampliar el ENUM de roles:', error.message || error);
    }

    /* PERMISOS BASE */
    try {
        for (const [codigo, nombre] of PERMISOS) {
            const [existentes] = await db.query('SELECT id FROM permisos WHERE codigo = ? LIMIT 1', [codigo]);
            if (existentes.length) continue;
            await db.query('INSERT IGNORE INTO permisos (codigo, nombre) VALUES (?, ?)', [codigo, nombre]);
            resumen.permisosCreados += 1;
        }
    } catch (error) {
        console.warn('⚠️ No se pudieron sembrar los permisos:', error.message || error);
    }

    /* ROLES BASE (por nombre, sin depender de claves unicas heredadas) */
    try {
        for (const [nombre, descripcion] of ROLES) {
            const [rows] = await db.query('SELECT id FROM roles WHERE nombre = ? LIMIT 1', [nombre]);
            if (rows.length) continue;
            await db.query('INSERT INTO roles (nombre, descripcion, activo) VALUES (?, ?, 1)', [nombre, descripcion]);
            resumen.rolesCreados += 1;
        }
    } catch (error) {
        console.warn('⚠️ No se pudieron sembrar los roles:', error.message || error);
    }

    /* PERMISOS POR ROL (2.5): semillas por defecto SOLO para roles que hoy
       no tienen ningun permiso asignado (instalacion nueva). Un rol ya
       personalizado por el cliente nunca se toca. */
    try {
        for (const [rol, codigos] of Object.entries(ROL_PERMISOS)) {
            const [filasRol] = await db.query('SELECT id FROM roles WHERE nombre = ? LIMIT 1', [rol]);
            if (!filasRol.length) continue;

            const [yaAsignados] = await db.query(
                'SELECT 1 FROM rol_permisos WHERE rol_id = ? LIMIT 1',
                [filasRol[0].id]
            );
            if (yaAsignados.length) continue;

            for (const codigo of codigos) {
                await db.query(
                    `INSERT IGNORE INTO rol_permisos (rol_id, permiso_id)
                     SELECT ?, id FROM permisos WHERE codigo = ?`,
                    [filasRol[0].id, codigo]
                );
                resumen.permisosAsignados += 1;
            }
        }
    } catch (error) {
        console.warn('⚠️ No se pudieron asignar permisos por rol:', error.message || error);
    }

    /* CATEGORIA "GENERAL" POR EMPRESA */
    try {
        const [empresas] = await db.query('SELECT id FROM empresas');
        for (const empresa of empresas) {
            const [rows] = await db.query(
                'SELECT id FROM categorias WHERE empresa_id = ? AND LOWER(nombre) = LOWER(?) LIMIT 1',
                [empresa.id, 'General']
            );
            if (rows.length) continue;
            await db.query('INSERT INTO categorias (empresa_id, nombre, icono, activo) VALUES (?, ?, ?, 1)', [empresa.id, 'General', null]);
            resumen.categoriasCreadas += 1;
        }
    } catch (error) {
        console.warn('⚠️ No se pudo sembrar la categoría General:', error.message || error);
    }

    /* VINCULA usuarios.rol_id CON LA TABLA roles Y RELLENA NOMBRE */
    try {
        await db.query(`
            UPDATE usuarios u
            LEFT JOIN roles r ON r.nombre = u.rol
            SET u.rol_id = r.id,
                u.nombre = COALESCE(NULLIF(u.nombre, ''), u.usuario)
            WHERE u.rol_id IS NULL OR u.nombre IS NULL OR u.nombre = ''
        `);
    } catch (error) {
        console.warn('⚠️ No se pudo vincular rol_id de usuarios:', error.message || error);
    }

    if (resumen.tablasCreadas.length || resumen.columnasAgregadas.length || resumen.indicesCreados.length || resumen.rolesCreados || resumen.permisosCreados || resumen.permisosAsignados || resumen.categoriasCreadas) {
        logger.info('Esquema sanado', { resumen });
    } else {
        logger.info('Esquema verificado: sin cambios pendientes');
    }
    return resumen;
};

/* LECTURA DE TABLAS Y COLUMNAS CRITICAS (SIN LIMITE DE TIEMPO PROPIO). */
const leerEstadoEsquema = async (db) => {
    const tablas = {};
    for (const [table] of TABLE_DDLS) {
        tablas[table] = await tableExists(db, table);
    }
    const columnas = {};
    for (const [table, column] of [
        ['productos_producto', 'precio_compra'],
        ['productos_producto', 'categoria_id'],
        ['categorias', 'icono'],
        ['ventas', 'metodo_pago']
    ]) {
        columnas[`${table}.${column}`] = tablas[table] ? await columnExists(db, table, column) : false;
    }
    const criticas = ['productos_producto', 'categorias', 'ventas', 'venta_detalles'];
    const ok = criticas.every((table) => tablas[table]) &&
        ['productos_producto.precio_compra', 'categorias.icono'].every((key) => columnas[key]);
    return { ok, tablas, columnas };
};

/* ESTADO DEL ESQUEMA PARA /api/health (nunca lanza y nunca se queda colgado). */
const getSchemaStatus = async (db = conexionPool) => {
    try {
        return await conLimiteDeTiempo(
            leerEstadoEsquema(db),
            8000,
            { ok: false, error: 'La base de datos no respondió a tiempo' }
        );
    } catch (error) {
        return { ok: false, error: error.message || String(error) };
    }
};

module.exports = { ensureSchema, getSchemaStatus };
