const conexion = require('../config/conexion');

const Rol = {
    /* Dos consultas simples + agrupado en JS: evita string_agg, que los
       motores ligeros de desarrollo (pg-mem) no implementan, y es igual de
       portable en PostgreSQL real. La tabla de roles es pequena. */
    async listar() {
        const [roles] = await conexion.query(
            'SELECT id, nombre, descripcion, activo FROM roles ORDER BY id'
        );
        const [asignados] = await conexion.query(
            `SELECT rp.rol_id, p.codigo
             FROM rol_permisos rp
             JOIN permisos p ON p.id = rp.permiso_id
             ORDER BY p.codigo`
        );
        const porRol = new Map();
        for (const a of asignados || []) {
            if (!porRol.has(a.rol_id)) porRol.set(a.rol_id, []);
            porRol.get(a.rol_id).push(a.codigo);
        }
        return (roles || []).map((rol) => ({
            ...rol,
            permisos: porRol.get(rol.id) || []
        }));
    },

    async actualizar(id, { nombre, descripcion, permisos }) {
        const connection = await conexion.getConnection();
        try {
            await connection.beginTransaction();
            await connection.query('UPDATE roles SET nombre = ?, descripcion = ? WHERE id = ?', [nombre, descripcion || null, id]);
            await connection.query('DELETE FROM rol_permisos WHERE rol_id = ?', [id]);
            for (const codigo of permisos || []) {
                /* CAST explicito: sin el, el literal parametrizado llega como
                   texto y PostgreSQL rechaza asignarlo a rol_id (integer). */
                await connection.query(
                    `INSERT INTO rol_permisos (rol_id, permiso_id)
                     SELECT CAST(? AS integer), id FROM permisos WHERE codigo = ?
                     ON CONFLICT DO NOTHING`,
                    [id, codigo]
                );
            }
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally { connection.release(); }
    }
};

module.exports = Rol;
