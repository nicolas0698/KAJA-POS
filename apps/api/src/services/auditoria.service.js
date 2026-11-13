const conexion = require('../config/conexion');
const logger = require('../utils/logger');

/* REGISTRO DE AUDITORIA (6.3): guarda acciones relevantes en la tabla auditoria. */
const registrar = async ({ empresaId = null, usuarioId = null, accion, detalle = null }) => {
    if (!accion) return;
    // En modo pg-mem, la columna jsonb no soporta casts; se omite la auditoría
    if (process.env.USE_PG_MEM === 'true') return;
    try {
        await conexion.query(
            `INSERT INTO auditoria (empresa_id, usuario_id, entidad, accion, detalle, fecha_creacion)
             VALUES (?, ?, 'sistema', ?, to_jsonb(?::text), now())`,
            [
                empresaId || null,
                usuarioId || null,
                String(accion).slice(0, 80),
                detalle ? String(detalle).slice(0, 1000) : null
            ]
        );
    } catch (error) {
        /* La auditoria no debe tumbar la operación principal. */
        logger.warn('auditoria: no se pudo registrar', { error: error.message || String(error), accion });
    }
};

module.exports = { registrar };
