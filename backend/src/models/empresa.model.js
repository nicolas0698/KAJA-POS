const conexion = require('../config/conexion');

const Empresa = {
    /* Si se pasa empresaId, solo devuelve ESA empresa (aislamiento entre
       clientes): cualquier rol distinto del desarrollador unicamente ve la
       suya. Sin parametro, el desarrollador lista todas, EXCEPTO la casa
       matriz (es_casa = 1): es la empresa interna de la plataforma, no un
       cliente, asi que no aparece en la seccion Empresas del panel. */
    async listar(empresaId = null) {
        const where = empresaId ? 'WHERE id = ?' : 'WHERE es_casa = 0';
        const [rows] = await conexion.query(
            `SELECT id, nombre, nit, activo, plan, plan_vence, limite_usuarios,
                    direccion, telefono, regimen, resolucion, prefijo, modulos, fecha_creacion
             FROM empresas
             ${where}
             ORDER BY nombre`,
            empresaId ? [empresaId] : []
        );
        return rows;
    },

    async obtenerPorId(id) {
        const [rows] = await conexion.query(
            `SELECT id, nombre, nit, activo, plan, plan_vence, limite_usuarios,
                    direccion, telefono, regimen, resolucion, prefijo, modulos, fecha_creacion
             FROM empresas WHERE id = ? LIMIT 1`,
            [id]
        );
        return rows[0] || null;
    },

    async actualizar(id, data) {
        /* Campos basicos + fiscales (0008): la factura de venta imprime lo
           capturado; si un campo no viene, no se toca. */
        const campos = ['nombre', 'nit', 'direccion', 'telefono', 'regimen', 'resolucion', 'prefijo', 'iva_tasa'];
        const sets = [];
        const params = [];
        for (const campo of campos) {
            if (data[campo] !== undefined) {
                sets.push(`${campo} = ?`);
                if (campo === 'iva_tasa') {
                    params.push(Math.max(0, Number(data[campo]) || 0));
                } else {
                    params.push(data[campo] === '' ? null : String(data[campo]).trim());
                }
            }
        }
        if (data.modulos !== undefined) {
            sets.push('modulos = ?::jsonb');
            params.push(data.modulos === null ? null : JSON.stringify(data.modulos));
        }
        if (!sets.length) return false;
        params.push(id);
        const [result] = await conexion.query(
            `UPDATE empresas SET ${sets.join(', ')} WHERE id = ?`,
            params
        );
        return result.affectedRows > 0;
    },

    async obtenerModulos(id) {
        const [rows] = await conexion.query(
            'SELECT modulos FROM empresas WHERE id = ? LIMIT 1',
            [id]
        );
        if (!rows.length) return null;
        return rows[0].modulos ?? null;
    },

    /* La casa matriz (es_casa = 1) no se puede desactivar: es la empresa
       interna de la plataforma y el desarrollador opera sobre ella. */
    async cambiarEstado(id, activo) {
        const [result] = await conexion.query(
            'UPDATE empresas SET activo = ? WHERE id = ? AND es_casa = 0',
            [activo ? 1 : 0, id]
        );
        return result.affectedRows > 0;
    },

    /* CAMBIO DE PLAN (fase 3): solo lo llama el desarrollador desde el
       controlador. Acepta solo los campos enviados. */
    async actualizarPlan(id, { plan, plan_vence, limite_usuarios }) {
        const campos = [];
        const params = [];

        if (plan !== undefined) {
            campos.push('plan = ?');
            params.push(String(plan).toUpperCase() === 'PRO' ? 'PRO' : 'FREE');
        }
        if (plan_vence !== undefined) {
            campos.push('plan_vence = ?');
            params.push(plan_vence ? String(plan_vence).slice(0, 10) : null);
        }
        if (limite_usuarios !== undefined) {
            campos.push('limite_usuarios = ?');
            params.push(Math.max(1, Math.trunc(Number(limite_usuarios) || 1)));
        }

        if (!campos.length) return false;

        const [result] = await conexion.query(
            `UPDATE empresas SET ${campos.join(', ')} WHERE id = ?`,
            [...params, id]
        );
        return result.affectedRows > 0;
    },

    /* Permite pasar una conexion concreta (transaccion) para que el borrado
       en cascada y el DELETE final usen la MISMA sesion.
       La casa matriz (es_casa = 1) no se puede eliminar nunca. */
    async eliminar(id, db = conexion) {
        const [result] = await db.query(
            'DELETE FROM empresas WHERE id = ? AND es_casa = 0',
            [id]
        );
        return result.affectedRows > 0;
    }
};

module.exports = Empresa;
