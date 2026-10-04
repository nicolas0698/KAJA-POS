const conexion = require('../config/conexion');

const ESTADOS = ['PROGRAMADO', 'EN_CURSO', 'CERRADO'];

const listar = async (empresaId, query = {}) => {
    const filters = ['t.empresa_id = ?'];
    const params = [empresaId];
    if (query.desde) { filters.push('t.fecha >= ?'); params.push(query.desde); }
    if (query.hasta) { filters.push('t.fecha <= ?'); params.push(query.hasta); }
    if (query.usuario_id) { filters.push('t.usuario_id = ?'); params.push(query.usuario_id); }

    const [rows] = await conexion.query(
        `SELECT t.id, t.nombre, t.fecha, t.hora_inicio, t.hora_fin, t.estado, t.notas,
                t.usuario_id, t.fecha_creacion,
                u.nombre AS cajero, u.usuario AS cajero_usuario
         FROM turnos t
         LEFT JOIN usuarios u ON u.id = t.usuario_id
         WHERE ${filters.join(' AND ')}
         ORDER BY t.fecha DESC, t.hora_inicio ASC
         LIMIT 200`,
        params
    );
    return rows;
};

const crear = async ({ empresaId, nombre, fecha, hora_inicio, hora_fin, usuario_id, notas }) => {
    const limpio = String(nombre || '').trim();
    if (!limpio) throw new Error('El nombre del turno es obligatorio');
    if (!fecha) throw new Error('La fecha del turno es obligatoria');
    if (!hora_inicio || !hora_fin) throw new Error('La hora de inicio y de fin son obligatorias');
    if (hora_fin <= hora_inicio) throw new Error('La hora de fin debe ser posterior a la de inicio');

    const [resultado] = await conexion.query(
        `INSERT INTO turnos (empresa_id, nombre, fecha, hora_inicio, hora_fin, usuario_id, notas)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [empresaId, limpio, fecha, hora_inicio, hora_fin, usuario_id || null, notas || null]
    );
    return resultado;
};

const actualizarEstado = async (id, empresaId, estado) => {
    const limpio = String(estado || '').toUpperCase();
    if (!ESTADOS.includes(limpio)) throw new Error('Estado de turno no valido');
    const [resultado] = await conexion.query(
        'UPDATE turnos SET estado = ? WHERE id = ? AND empresa_id = ?',
        [limpio, id, empresaId]
    );
    if (!resultado.affectedRows) throw new Error('El turno no existe');
    return resultado;
};

const eliminar = async (id, empresaId) => {
    const [resultado] = await conexion.query('DELETE FROM turnos WHERE id = ? AND empresa_id = ?', [id, empresaId]);
    if (!resultado.affectedRows) throw new Error('El turno no existe');
    return resultado;
};

module.exports = { listar, crear, actualizarEstado, eliminar };