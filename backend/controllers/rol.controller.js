const Rol = require('../models/rol.model');
const conexion = require('../config/conexion');

const listar = async (req, res) => {
    try { return res.json(await Rol.listar()); }
    catch (error) { return res.status(500).json({ mensaje: 'No se pudieron cargar los roles' }); }
};

/* ----------------------------------------------------------
   MAPEO NOMBRE ESCRITO A MANO -> CODIGO DE PERMISO (2.3)
   ----------------------------------------------------------
   La tabla permisos guarda codigos como VENTA_CREAR, pero quien
   edita un rol puede escribir "venta crear", "Venta-Crear" o
   "ver producto". Aqui se normaliza y se resuelve contra los
   codigos existentes. Un token ambiguo ("ver", "editar") NO se
   adivina: se devuelve como desconocido para que el cliente
   muestre el error en lugar de guardar permisos equivocados. */
const normalizarToken = (valor) => String(valor || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_');

const construirIndiceVariantes = (codigos) => {
    const indice = new Map();
    for (const codigo of codigos) {
        const conEspacios = codigo.replace(/_/g, ' ');      // "VENTA CREAR"
        const invertido = conEspacios.split(' ').reverse().join(' '); // "CREAR VENTA"
        const pegado = conEspacios.replace(/ /g, '');       // "VENTACREAR"
        for (const variante of [conEspacios, invertido, pegado]) {
            const clave = normalizarToken(variante);
            if (clave && !indice.has(clave)) indice.set(clave, codigo);
        }
    }
    return indice;
};

const mapearPermisos = (enviados, codigosConocidos) => {
    const conocidos = new Set(codigosConocidos);
    const variantes = construirIndiceVariantes(codigosConocidos);

    const validos = [];
    const desconocidos = [];

    for (const token of enviados) {
        const normalizado = normalizarToken(token);
        if (!normalizado) continue;

        const resuelto = conocidos.has(normalizado)
            ? normalizado
            : variantes.get(normalizado);

        if (resuelto) {
            if (!validos.includes(resuelto)) validos.push(resuelto);
        } else {
            if (!desconocidos.includes(token)) desconocidos.push(token);
        }
    }

    return { validos, desconocidos };
};

const actualizar = async (req, res) => {
    try {
        const { nombre, descripcion, permisos } = req.body || {};
        if (!nombre) return res.status(400).json({ mensaje: 'El nombre del rol es obligatorio' });

        const [existentes] = await conexion.query('SELECT codigo FROM permisos');
        const codigosConocidos = existentes.map((fila) => String(fila.codigo).toUpperCase());

        /* Si NO viene el campo permisos (undefined/null) se conservan los
           actuales: un PUT parcial ({ nombre }) no debe vaciar el rol. */
        let listaAmbiente;
        if (Array.isArray(permisos)) {
            listaAmbiente = permisos;
        } else if (permisos == null) {
            const [actuales] = await conexion.query(
                `SELECT p.codigo FROM rol_permisos rp
                 INNER JOIN permisos p ON p.id = rp.permiso_id
                 WHERE rp.rol_id = ?`,
                [req.params.id]
            );
            listaAmbiente = actuales.map((fila) => fila.codigo);
        } else {
            return res.status(400).json({ mensaje: 'Los permisos deben ser una lista' });
        }

        const enviados = listaAmbiente
            .map((valor) => String(valor || '').trim())
            .filter(Boolean);

        const { validos, desconocidos } = mapearPermisos(enviados, codigosConocidos);

        if (desconocidos.length) {
            /* El detalle SQL/estructura NO sale: solo los tokens que no se
               pudieron resolver (1.10). */
            return res.status(400).json({
                mensaje: 'Permisos no reconocidos: usa los códigos (p. ej. VENTA_CREAR) o su nombre (p. ej. "venta crear")',
                desconocidos
            });
        }

        await Rol.actualizar(req.params.id, { nombre, descripcion, permisos: validos });
        return res.json({ mensaje: 'Rol actualizado correctamente', permisos: validos });
    } catch (error) {
        console.error('[roles] No se pudo actualizar el rol:', error.message || error);
        return res.status(500).json({ mensaje: 'No se pudo actualizar el rol' });
    }
};

module.exports = { listar, actualizar };
