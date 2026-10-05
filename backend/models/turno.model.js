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

/* ASIGNACION MASIVA DE TURNOS (rejilla tipo Excel).
   Recibe celdas { usuario_id, fecha, turno } y sincroniza lo que haya cambiado:
   si el turno viene vacio se elimina; si ya existe se actualiza. */
const asignar = async (empresaId, { desde, hasta, celdas }) => {
    const inicio = String(desde || '').trim();
    const fin = String(hasta || '').trim();
    if (!inicio || !fin) throw new Error('Se necesita el rango de fechas');
    if (!Array.isArray(celdas)) throw new Error('No se recibieron celdas');

    /* Horarios por tipo de turno.
       OJO: las claves van SIN tilde porque el panel envia los codigos
       "MANANA", "TARDE", "NOCHE" y "FINDE". Antes la clave era "MAÑANA" y
       ninguna celda coincidia, por lo que todas caian en LIBRE (00:00-00:00)
       y los turnos se guardaban sin horario real. */
    const HORARIOS = {
        MANANA: ['06:00', '14:00'],
        TARDE: ['14:00', '22:00'],
        NOCHE: ['22:00', '06:00'],
        FINDE: ['08:00', '14:00'],
        LIBRE: ['06:00', '14:00']
    };

    /* Normaliza el nombre del turno: quita tildes y mayusculas, de modo que
       "MAÑANA", "manana" y "MANANA" sean el mismo turno. */
    const normalizar = (texto) => String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();

    const resumen = { creados: 0, actualizados: 0, eliminados: 0, omitidos: 0 };

    for (const celda of celdas) {
        const usuarioId = Number(celda?.usuario_id || 0);
        const fecha = String(celda?.fecha || '').trim();
        /* Se normaliza aqui para que "manana" y "MAÑANA" usen el mismo horario. */
        const turno = normalizar(celda?.turno);

        /* Celda incompleta o fuera del rango: se ignora */
        if (!usuarioId || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < inicio || fecha > fin) {
            resumen.omitidos++;
            continue;
        }

        /* El usuario debe existir y pertenecer a la empresa */
        const [usuarios] = await conexion.query(
            'SELECT id FROM usuarios WHERE id = ? AND empresa_id = ? LIMIT 1',
            [usuarioId, empresaId]
        );
        if (!usuarios.length) {
            resumen.omitidos++;
            continue;
        }

        const [existentes] = await conexion.query(
            'SELECT id FROM turnos WHERE empresa_id = ? AND usuario_id = ? AND fecha = ? LIMIT 1',
            [empresaId, usuarioId, fecha]
        );
        const existente = existentes[0];

        /* Celda vacia = quitar el turno de ese dia */
        if (!turno) {
            if (existente) {
                await conexion.query('DELETE FROM turnos WHERE id = ? AND empresa_id = ?', [existente.id, empresaId]);
                resumen.eliminados++;
            }
            continue;
        }

        /* Si el turno no existe en la paleta se usa LIBRE. El nombre que se guarda es
           siempre la clave canonica (MANANA, TARDE...), no la que envio el
           cliente, para que el panel y el CSS reconozcan la clase .turno-*. */
        const nombreTurno = Object.prototype.hasOwnProperty.call(HORARIOS, turno) ? turno : 'LIBRE';
        const horario = HORARIOS[nombreTurno];

        if (existente) {
            await conexion.query(
                `UPDATE turnos SET nombre = ?, hora_inicio = ?, hora_fin = ?, estado = 'PROGRAMADO'
                 WHERE id = ? AND empresa_id = ?`,
                [nombreTurno, horario[0], horario[1], existente.id, empresaId]
            );
            resumen.actualizados++;
            continue;
        }

        await conexion.query(
            `INSERT INTO turnos (empresa_id, usuario_id, nombre, fecha, hora_inicio, hora_fin, estado)
             VALUES (?, ?, ?, ?, ?, ?, 'PROGRAMADO')`,
            [empresaId, usuarioId, nombreTurno, fecha, horario[0], horario[1]]
        );
        resumen.creados++;
    }

    return resumen;
};

/* USUARIOS ACTIVOS DE LA EMPRESA: son las filas de la rejilla */
const empleados = async (empresaId) => {
    const [rows] = await conexion.query(
        `SELECT u.id, u.usuario, u.nombre, u.rol
         FROM usuarios u
         WHERE u.empresa_id = ? AND u.activo = 1
         ORDER BY u.rol, u.nombre`,
        [empresaId]
    );
    return rows.map((u) => ({
        id: u.id,
        usuario: u.usuario,
        nombre: u.nombre || u.usuario,
        rol: String(u.rol || '').toUpperCase()
    }));
};

module.exports = { listar, crear, actualizarEstado, eliminar, asignar, empleados };