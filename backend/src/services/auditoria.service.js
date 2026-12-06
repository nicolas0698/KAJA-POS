const conexion = require('../config/conexion');
const logger = require('../utils/logger');

/* REGISTRO DE AUDITORIA (6.3): guarda acciones relevantes en la tabla auditoria. */
const registrar = async ({
    empresaId = null,
    usuarioId = null,
    accion,
    detalle = null,
    entidad = 'sistema',
    entidad_id = null,
    forzar = false
}) => {
    if (!accion) return;
    const entidadId = entidad_id === null || entidad_id === undefined ? null : entidad_id;
    const detalleTexto = detalle === null || detalle === undefined
        ? null
        : (typeof detalle === 'string' ? detalle : JSON.stringify(detalle));
    try {
        // En modo pg-mem, la columna jsonb no soporta `to_jsonb(?::text)`.
        // Se omite salvo `forzar` (p.ej. auditoría de eliminación de cierres).
        if (process.env.USE_PG_MEM === 'true' && !forzar) return;
        if (process.env.USE_PG_MEM === 'true') {
            await conexion.query(
                `INSERT INTO auditoria (empresa_id, usuario_id, entidad, entidad_id, accion, detalle, fecha_creacion)
                 VALUES (?, ?, ?, ?, ?, ?, now())`,
                [
                    empresaId || null,
                    usuarioId || null,
                    String(entidad).slice(0, 80),
                    entidadId,
                    String(accion).slice(0, 80),
                    detalleTexto ? JSON.parse(detalleTexto) : null
                ]
            );
            return;
        }
        await conexion.query(
            `INSERT INTO auditoria (empresa_id, usuario_id, entidad, entidad_id, accion, detalle, fecha_creacion)
             VALUES (?, ?, ?, ?, ?, to_jsonb(?::text), now())`,
            [
                empresaId || null,
                usuarioId || null,
                String(entidad).slice(0, 80),
                entidadId,
                String(accion).slice(0, 80),
                detalleTexto
            ]
        );
    } catch (error) {
        /* La auditoria no debe tumbar la operación principal. */
        logger.warn('auditoria: no se pudo registrar', { error: error.message || String(error), accion });
    }
};

module.exports = { registrar };
