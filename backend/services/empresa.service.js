const bcrypt = require('bcryptjs');
const conexion = require('../config/conexion');
const Empresa = require('../models/empresa.model');

const ensureRegistrationSchema = async (connection) => {
    const columnsToAdd = [
        ['empresas', 'password_hash', 'VARCHAR(255) NULL'],
        ['usuarios', 'nombre', 'VARCHAR(150) NULL'],
        ['usuarios', 'email', 'VARCHAR(254) NULL'],
        ['usuarios', 'telefono', 'VARCHAR(40) NULL'],
        ['usuarios', 'rol_id', 'INT NULL'],
        ['usuarios', 'fecha_creacion', 'DATETIME NULL DEFAULT CURRENT_TIMESTAMP'],
        ['usuarios', 'updated_at', 'DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP']
    ];

    for (const [table, column, definition] of columnsToAdd) {
        const [rows] = await connection.query(
            `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1`,
            [table, column]
        );

        if (!rows.length) {
            await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        }
    }

    const [roleRows] = await connection.query("SELECT id FROM roles WHERE nombre IN ('ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER') ORDER BY FIELD(nombre, 'DESARROLLADOR', 'DEVELOPER', 'ADMINISTRADOR') LIMIT 1");
    if (!roleRows.length) {
        await connection.query(`
            INSERT IGNORE INTO roles (nombre, descripcion, activo)
            VALUES ('ADMINISTRADOR', 'Acceso completo al sistema', 1),
                   ('DESARROLLADOR', 'Superusuario con acceso total al backend', 1),
                   ('DEVELOPER', 'Alias de desarrollador y mantenimiento técnico', 1)
        `);
    }
};

const crearConAdministrador = async ({ empresa, administrador }) => {
    const connection = await conexion.getConnection();
    try {
        await ensureRegistrationSchema(connection);
        await connection.beginTransaction();

        const [existingCompany] = await connection.query(
            'SELECT id FROM empresas WHERE nit = ? LIMIT 1',
            [empresa.nit]
        );
        if (existingCompany.length) throw new Error('El NIT de la empresa ya existe');

        const [existingUser] = await connection.query(
            'SELECT id FROM usuarios WHERE usuario = ? LIMIT 1',
            [administrador.usuario]
        );
        if (existingUser.length) throw new Error('El usuario ya existe');

        const [roleRows] = await connection.query(
            'SELECT id FROM roles WHERE nombre = ? LIMIT 1',
            [administrador.rol || 'ADMINISTRADOR']
        );
        const passwordHash = await bcrypt.hash(administrador.password, 12);
        const [companyResult] = await connection.query(
            `INSERT INTO empresas (nombre, nit, activo, password_hash)
             VALUES (?, ?, 1, ?)`,
            [empresa.nombre, empresa.nit, passwordHash]
        );

        const [userResult] = await connection.query(
            `INSERT INTO usuarios
             (empresa_id, usuario, password, rol, activo, nombre, email, telefono, rol_id)
             VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
            [
                companyResult.insertId,
                administrador.usuario,
                passwordHash,
                administrador.rol || 'ADMINISTRADOR',
                administrador.nombre,
                administrador.email || null,
                administrador.telefono || null,
                roleRows[0]?.id || null
            ]
        );
        const insertedUserId = userResult.insertId;

        await connection.commit();
        return {
            empresa: await Empresa.obtenerPorId(companyResult.insertId),
            administrador: {
                id: insertedUserId,
                usuario: administrador.usuario,
                nombre: administrador.nombre,
                rol: administrador.rol || 'ADMINISTRADOR'
            }
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/* BORRADO DEFINITIVO DE UNA EMPRESA: reservado al desarrollador.

   Las claves foraneas hacia empresas son "NO ACTION" (MySQL las trata como
   RESTRICT), asi que basta con que la empresa tenga un usuario, una categoria,
   un producto, una venta, un turno o una fila de auditoria para que el DELETE
   reviente con ER_ROW_IS_REFERENCED_2 y la empresa sea imborrable.

   Por eso aqui se desvinculan TODAS las tablas hijas en el orden correcto
   (primero los nietos, despues los padres) dentro de una sola transaccion y
   sobre la misma conexion: o se borra todo, o no se toca nada. */
const DEPENDIENTES = [
    /* Los detalles cuelgan de la venta: van primero. */
    'DELETE vd FROM venta_detalles vd INNER JOIN ventas v ON v.id = vd.venta_id WHERE v.empresa_id = ?',
    'DELETE FROM ventas WHERE empresa_id = ?',
    /* Los movimientos apuntan a productos_producto, asi que antes de borrar
       los productos hay que quitar sus movimientos. */
    'DELETE FROM movimientos_inventario WHERE empresa_id = ?',
    'DELETE FROM turnos WHERE empresa_id = ?',
    'DELETE FROM auditoria WHERE empresa_id = ?',
    'DELETE FROM productos_producto WHERE empresa_id = ?',
    'DELETE FROM categorias WHERE empresa_id = ?',
    /* Los usuarios se conservan, pero quedan sin empresa asignada. */
    'UPDATE usuarios SET empresa_id = NULL WHERE empresa_id = ?'
];

const eliminar = async (id) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();

        for (const sql of DEPENDIENTES) {
            await connection.query(sql, [id]);
        }

        const ok = await Empresa.eliminar(id, connection);
        if (!ok) throw Object.assign(new Error('Empresa no encontrada'), { notFound: true });

        await connection.commit();
        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

module.exports = {
    listar: Empresa.listar,
    actualizar: Empresa.actualizar,
    actualizarPlan: Empresa.actualizarPlan,
    cambiarEstado: Empresa.cambiarEstado,
    eliminar,
    crearConAdministrador
};
