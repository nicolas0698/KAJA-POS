const bcrypt = require('bcryptjs');
const conexion = require('../config/conexion');
const Empresa = require('../models/empresa.model');

const crearConAdministrador = async ({ empresa, administrador }) => {
    const connection = await conexion.getConnection();
    try {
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
            `INSERT INTO empresas (nombre, nit, activo, password_hash,
                                   direccion, telefono, regimen, resolucion, prefijo, modulos)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?::jsonb)`,
            [
                empresa.nombre,
                empresa.nit,
                passwordHash,
                empresa.direccion || null,
                empresa.telefono || null,
                empresa.regimen || null,
                empresa.resolucion || null,
                empresa.prefijo || null,
                empresa.modulos === undefined || empresa.modulos === null ? null : JSON.stringify(empresa.modulos)
            ]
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

   Las claves foraneas hacia empresas no son CASCADE, asi que la empresa no
   se puede borrar mientras tenga usuarios, categorias, productos, ventas,
   turnos o auditoria. En PostgreSQL se desvinculan todas las tablas hijas
   en el orden correcto (primero los nietos, después los padres) dentro de
   una sola transaccion: o se borra todo, o no se toca nada. */
const DEPENDIENTES = [
    /* Los detalles cuelgan de la venta: van primero. Subconsulta IN en vez
       de DELETE..USING (pg-mem no soporta USING). */
    `DELETE FROM venta_detalles
     WHERE venta_id IN (SELECT id FROM ventas WHERE empresa_id = ?)`,
    'DELETE FROM ventas WHERE empresa_id = ?',
    'DELETE FROM devolucion_detalles WHERE devolucion_id IN (SELECT id FROM devoluciones WHERE empresa_id = ?)',
    'DELETE FROM devoluciones WHERE empresa_id = ?',
    'DELETE FROM cierres_caja WHERE empresa_id = ?',
    'DELETE FROM movimientos_inventario WHERE empresa_id = ?',
    'DELETE FROM turnos WHERE empresa_id = ?',
    'DELETE FROM auditoria WHERE empresa_id = ?',
    'DELETE FROM productos_producto WHERE empresa_id = ?',
    'DELETE FROM categorias WHERE empresa_id = ?',
    'DELETE FROM password_resets WHERE empresa_id = ?',
    'DELETE FROM notificaciones WHERE empresa_id = ?',
    /* Los usuarios se conservan, pero quedan sin empresa asignada. */
    'UPDATE usuarios SET empresa_id = NULL WHERE empresa_id = ?'
];

const eliminar = async (id) => {
    const connection = await conexion.getConnection();
    try {
        await connection.beginTransaction();

        const [estado] = await connection.query(
            'SELECT id, activo, es_casa FROM empresas WHERE id = ? LIMIT 1',
            [id]
        );
        if (!estado.length) throw Object.assign(new Error('Empresa no encontrada'), { notFound: true });
        if (Number(estado[0].es_casa) === 1) {
            throw new Error('La empresa matriz KAJA no se puede eliminar');
        }
        if (Number(estado[0].activo) !== 0) {
            throw Object.assign(new Error('Primero desactiva la empresa'), { inactiveRequired: true });
        }

        /* La casa matriz es la empresa interna de la plataforma: no se
           elimina nunca (los clientes normales pasan sin problema). */
        const [casa] = await connection.query(
            'SELECT id FROM empresas WHERE id = ? AND es_casa = 1 LIMIT 1',
            [id]
        );
        if (casa.length) {
            throw new Error('La empresa matriz KAJA no se puede eliminar');
        }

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

