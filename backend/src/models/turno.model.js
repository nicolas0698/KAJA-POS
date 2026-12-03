const conexion = require('../config/conexion');
const paginacion = require('../utils/paginacion');

const ESTADOS = ['PROGRAMADO', 'EN_CURSO', 'CERRADO'];

const listar = async (empresaId, query = {}) => {
    const filters = ['t.empresa_id = ?'];
    const params = [empresaId];
    if (query.desde) { filters.push('t.fecha >= ?'); params.push(query.desde); }
    if (query.hasta) { filters.push('t.fecha <= ?'); params.push(query.hasta); }
    if (query.usuario_id) { filters.push('t.usuario_id = ?'); params.push(query.usuario_id); }

    /* P1.12: paginación validada con helper (page=abc producía OFFSET NaN y 500). */
    const { limit, offset } = paginacion(query, { porDefecto: 50, maximo: 200 });

    /* LIMIT/OFFSET interpolados como enteros calculados (motores ligeros
       de desarrollo no parsean LIMIT ? con placeholders). */
    const [rows] = await conexion.query(
        `SELECT t.id, t.nombre, t.fecha, t.hora_inicio, t.hora_fin, t.estado, t.notas,
                t.usuario_id, t.fecha_creacion,
                u.nombre AS cajero, u.usuario AS cajero_usuario
         FROM turnos t
         LEFT JOIN usuarios u ON u.id = t.usuario_id
         WHERE ${filters.join(' AND ')}
         ORDER BY t.fecha DESC, t.hora_inicio ASC
         LIMIT ${limit} OFFSET ${offset}`,
        params
    );
    return rows;
};

const crear = async ({ empresaId, nombre, fecha, hora_inicio, hora_fin, usuario_id, notas }) => {
    const limpio = String(nombre || '').trim();
    if (!limpio) throw new Error('El nombre del turno es obligatorio');
    if (!fecha) throw new Error('La fecha del turno es obligatoria');
    if (!hora_inicio || !hora_fin) throw new Error('La hora de inicio y de fin son obligatorias');
    /* Permitir cruce de medianoche (ej. NOCHE 22:00 -> 06:00). */
    const [hiH, hiM] = String(hora_inicio).split(':').map(Number);
    const [hfH, hfM] = String(hora_fin).split(':').map(Number);
    const inicioMin = hiH * 60 + (hiM || 0);
    const finMin = hfH * 60 + (hfM || 0);
    if (inicioMin === finMin) throw new Error('La hora de fin debe ser distinta a la de inicio');

    const [resultado] = await conexion.query(
        `INSERT INTO turnos (empresa_id, nombre, fecha, hora_inicio, hora_fin, usuario_id, notas)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [empresaId, limpio, fecha, hora_inicio, hora_fin, usuario_id || null, notas || null]
    );
    return resultado;
};

const actualizar = async (id, empresaId, data = {}) => {
    const campos = [];
    const params = [];
    if (data.nombre !== undefined) { campos.push('nombre = ?'); params.push(String(data.nombre).trim()); }
    if (data.fecha !== undefined) { campos.push('fecha = ?'); params.push(data.fecha); }
    if (data.hora_inicio !== undefined) { campos.push('hora_inicio = ?'); params.push(data.hora_inicio); }
    if (data.hora_fin !== undefined) { campos.push('hora_fin = ?'); params.push(data.hora_fin); }
    if (data.usuario_id !== undefined) { campos.push('usuario_id = ?'); params.push(data.usuario_id || null); }
    if (data.notas !== undefined) { campos.push('notas = ?'); params.push(data.notas || null); }
    if (!campos.length) return { affectedRows: 0 };
    const [result] = await conexion.query(
        `UPDATE turnos SET ${campos.join(', ')} WHERE id = ? AND empresa_id = ?`,
        [...params, id, empresaId]
    );
    if (!result.affectedRows) throw new Error('El turno no existe');
    return result;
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
        DOMINICAL: ['08:00', '14:00'],
        LIBRE: ['06:00', '14:00']
    };

    /* Normaliza el nombre del turno: quita tildes y mayusculas, de modo que
       "MAÑANA", "manana" y "MANANA" sean el mismo turno. */
    const normalizar = (texto) => String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();

    /* Normaliza una fecha que puede venir de MySQL (objeto Date o string ISO)
       siempre al formato YYYY-MM-DD. */
    const normalizarFecha = (f) => {
        if (f instanceof Date) return f.toISOString().slice(0, 10);
        const s = String(f);
        return s.includes('T') ? s.slice(0, 10) : s.slice(0, 10);
    };

    const resumen = { creados: 0, actualizados: 0, eliminados: 0, omitidos: 0 };

    /* 5.2: PRIMERO se valida todo el lote SIN tocar la BD y DESPUES se
       aplican los cambios en UNA sola transaccion. Antes cada celda hacia
       2-3 consultas sueltas: un fallo a mitad dejaba la semana guardada a
       medias y el doble de idas y vueltas al servidor. */
    const validas = [];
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
        validas.push({ usuarioId, fecha, turno });
    }

    if (!validas.length) return resumen;

    const usuarioIds = [...new Set(validas.map((celda) => celda.usuarioId))];

    const conn = await conexion.getConnection();
    try {
        /* LOTE 1: de una sola vez, que usuarios del lote pertenecen a la empresa.
           Expandimos manualmente el IN (?) porque el adaptador pg no
           aplana automáticamente cuando pasamos un array como parámetro único. */
        const placeholders = usuarioIds.map(() => '?').join(', ');
        const [usuarios] = await conn.query(
            `SELECT id FROM usuarios WHERE empresa_id = ? AND id IN (${placeholders})`,
            [empresaId, ...usuarioIds]
        );
        const usuariosValidos = new Set(usuarios.map((u) => Number(u.id)));

        /* LOTE 2: de una sola vez, los turnos que ya existen en el rango. */
        const placeholders2 = usuarioIds.map(() => '?').join(', ');
        const [existentes] = await conn.query(
            `SELECT id, usuario_id, fecha, nombre, hora_inicio, hora_fin
             FROM turnos
             WHERE empresa_id = ? AND fecha >= ? AND fecha <= ? AND usuario_id IN (${placeholders2})`,
            [empresaId, inicio, fin, ...usuarioIds]
        );
        /* Mapa por usuario+fecha. Si hubiera filas duplicadas se conserva la
           primera, igual que el antiguo LIMIT 1 por celda.
           IMPORTANTE: normalizamos la fecha a YYYY-MM-DD para que el mapa
           coincida correctamente con la clave que construimos abajo. */
        const porCelda = new Map();
        for (const fila of existentes) {
            const fKey = normalizarFecha(fila.fecha);
            const clave = `${Number(fila.usuario_id)}|${fKey}`;
            if (!porCelda.has(clave)) porCelda.set(clave, fila);
        }

        await conn.beginTransaction();

        for (const { usuarioId, fecha, turno } of validas) {

            /* El usuario debe existir y pertenecer a la empresa */
            if (!usuariosValidos.has(usuarioId)) {
                resumen.omitidos++;
                continue;
            }

            const clave = `${usuarioId}|${fecha}`;
            const existente = porCelda.get(clave);

            /* Celda vacia = quitar el turno de ese dia */
            if (!turno) {
                if (existente) {
                    await conn.query('DELETE FROM turnos WHERE id = ? AND empresa_id = ?', [existente.id, empresaId]);
                    porCelda.delete(clave);
                    resumen.eliminados++;
                } else {
                }
                continue;
            }

            /* Si el turno no existe en la paleta se usa LIBRE. El nombre que se guarda es
               siempre la clave canonica (MANANA, TARDE...), no la que envio el
               cliente, para que el panel y el CSS reconozcan la clase .turno-*. */
            const nombreTurno = Object.prototype.hasOwnProperty.call(HORARIOS, turno) ? turno : 'LIBRE';
            const horario = HORARIOS[nombreTurno];

            if (existente) {
                /* SIN CAMBIOS = NO SE TOCA LA FILA (2.4). Antes se re-escribia
                   siempre con estado='PROGRAMADO', de modo que un simple re-guardado
                   de la rejilla borraba el estado (EN_CURSO/CERRADO) y podia pisar
                   las notas. Ahora:
                     - si no cambio nada, la fila se queda intacta;
                     - si cambio el tipo u horario, solo se actualizan esos campos:
                       ESTADO Y NOTAS NO SE TOCAN AQUI (el ciclo del turno lo maneja
                       exclusivamente PATCH /api/turnos/:id/estado).
                    OJO: MySQL devuelve TIME como '06:00:00' y la paleta usa '06:00',
                    por eso se comparan solo las primeras 5 cifras. */
                const hhmm = (valor) => String(valor || '').slice(0, 5);
                const sinCambios =
                    String(existente.nombre) === nombreTurno &&
                    hhmm(existente.hora_inicio) === horario[0] &&
                    hhmm(existente.hora_fin) === horario[1];

                if (sinCambios) {
                    resumen.omitidos++;
                    continue;
                }

                await conn.query(
                    `UPDATE turnos SET nombre = ?, hora_inicio = ?, hora_fin = ?
                     WHERE id = ? AND empresa_id = ?`,
                    [nombreTurno, horario[0], horario[1], existente.id, empresaId]
                );
                /* El mapa refleja el cambio: si el mismo dia llega otra celda
                   en este lote, se comporta igual que si hubiera releido la BD. */
                existente.nombre = nombreTurno;
                existente.hora_inicio = horario[0];
                existente.hora_fin = horario[1];
                resumen.actualizados++;
                continue;
            }

            const [resultado] = await conn.query(
                `INSERT INTO turnos (empresa_id, usuario_id, nombre, fecha, hora_inicio, hora_fin, estado)
                 VALUES (?, ?, ?, ?, ?, ?, 'PROGRAMADO')`,
                [empresaId, usuarioId, nombreTurno, fecha, horario[0], horario[1]]
            );
            porCelda.set(clave, {
                id: resultado.insertId,
                usuario_id: usuarioId,
                fecha,
                nombre: nombreTurno,
                hora_inicio: horario[0],
                hora_fin: horario[1]
            });
            resumen.creados++;
        }

        await conn.commit();
        return resumen;
    } catch (error) {
        try { await conn.rollback(); } catch (rollbackError) { /* la BD ya cerro la conexion */ }
        throw error;
    } finally {
        conn.release();
    }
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

module.exports = { listar, crear, actualizar, actualizarEstado, eliminar, asignar, empleados };
