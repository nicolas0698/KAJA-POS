const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const conexion = require('../config/conexion');

/* Secreto validado al arrancar (ver config/secretos.js). */
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/secretos');
const PlanService = require('./plan.service');
const Auditoria = require('./auditoria.service');
const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos';

/* Hash real (que nunca coincide) para igualar el tiempo de respuesta cuando
   el usuario NO existe: sin esto, un usuario inexistente respondia en ~1 ms
   y uno real tardaba ~250 ms de bcrypt (enumeracion por timing, P1.9). */
const DUMMY_HASH = bcrypt.hashSync('kaja-no-existe-timing', 12);

const ALL_PERMISSIONS = [
    'EMPRESA_VER', 'EMPRESA_CREAR', 'EMPRESA_EDITAR',
    'USUARIO_VER', 'USUARIO_CREAR', 'USUARIO_EDITAR', 'USUARIO_DESACTIVAR',
    'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
    'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
    'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR', 'VENTA_DEVOLUCION',
    'TURNO_GESTIONAR',
    'REPORTE_VER', 'REPORTE_EXPORTAR',
    'COMPRA_CREAR', 'COMPRA_VER'
];

const DEFAULT_ROLE_PERMISSIONS = {
    ADMINISTRADOR: [
        'EMPRESA_VER', 'USUARIO_VER', 'USUARIO_CREAR', 'USUARIO_EDITAR', 'USUARIO_DESACTIVAR',
        'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
        'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
        'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
        'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR',
        'COMPRA_CREAR', 'COMPRA_VER'
    ],
    DESARROLLADOR: [...ALL_PERMISSIONS],
    DEVELOPER: [...ALL_PERMISSIONS],
    EDITOR: [
        'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
        'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
        'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
        'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR'
    ],
    /* `VENTA_ANULAR` solo lo conservan ADMINISTRADOR/EDITOR/DESARROLLADOR:
       el CAJERO ya no anula facturas (migracion 0029); si puede registrar
       devoluciones / notas credito con `VENTA_DEVOLUCION`.
       `COMPRA_VER` se quita del CAJERO (migracion 0028). */
    CAJERO: ['PRODUCTO_VER', 'VENTA_CREAR', 'VENTA_VER', 'VENTA_DEVOLUCION', 'TURNO_GESTIONAR', 'REPORTE_VER'],
    INVENTARIO: ['PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR', 'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR']
};

/* VERIFICA HASHES LEGADOS DE DJANGO (pbkdf2_sha256) PARA USUARIOS MIGRADOS */
const parseDjangoHash = (hash) => {
    const match = /^pbkdf2_sha256\$(\d+)\$([^$]+)\$([^$]+)$/.exec(hash || '');
    if (!match) return null;
    return { iterations: Number(match[1]), salt: match[2], hash: match[3] };
};

const verifyDjangoPassword = (password, encodedPassword) => {
    const parsed = parseDjangoHash(encodedPassword);
    if (!parsed) return false;

    const derived = crypto
        .pbkdf2Sync(password, parsed.salt, parsed.iterations, 32, 'sha256')
        .toString('base64');

    const expected = Buffer.from(parsed.hash, 'base64');
    const actual = Buffer.from(derived, 'base64');
    if (expected.length !== actual.length) return false;

    return crypto.timingSafeEqual(expected, actual);
};

/* SOPORTA LOS HASHES BCRYPT ACTUALES Y LOS PBKDF2 HEREDADOS DE DJANGO */
const verifyPassword = async (password, storedHash) => {
    if (!storedHash) return false;
    if (String(storedHash).startsWith('pbkdf2_sha256$')) {
        return verifyDjangoPassword(password, storedHash);
    }
    return bcrypt.compare(password, String(storedHash));
};

/* OBTIENE LOS PERMISOS DEL ROL PARA QUE permisoMiddleware PUEDA VALIDARLOS */
const obtenerPermisos = async (rolId, rolNombre) => {
    const roleName = String(rolNombre || '').trim().toUpperCase();
    const [rows] = await conexion.query(
        `SELECT DISTINCT p.codigo
         FROM rol_permisos rp
         INNER JOIN permisos p ON p.id = rp.permiso_id
         INNER JOIN roles r ON r.id = rp.rol_id
         WHERE rp.rol_id = ? OR r.nombre = ?`,
        [rolId || null, roleName || null]
    );

    const permisos = rows.map((row) => row.codigo);
    /* La BD es la fuente de verdad. Solo se usan defaults si el rol
       no tiene NINGUN permiso asignado (rol nuevo sin seed). */
    if (permisos.length > 0) return permisos;

    const defaultPermisos = DEFAULT_ROLE_PERMISSIONS[roleName] || [];
    return defaultPermisos;

};

const totp = require('../utils/totp');

const login = async (usuario, password, mfaCode) => {
    const [rows] = await conexion.query(
        `SELECT u.id, u.usuario, u.password, u.rol, u.rol_id, u.empresa_id, u.activo,
                u.nombre, u.email, u.mfa_secret, u.mfa_enabled, u.mfa_recovery_codes,
                e.nombre AS empresa_nombre, e.nit AS empresa_nit, e.activo AS empresa_activa
         FROM usuarios u
         LEFT JOIN empresas e ON e.id = u.empresa_id
         WHERE u.usuario = ?
         LIMIT 1`,
        [usuario]
    );

    const user = rows[0];
    /* P1.9: el login responde SIEMPRE el mismo 401 generico. Antes el
       403 de "desactivado" confirmaba que la cuenta existe. */
    if (!user) {
        await verifyPassword(password, DUMMY_HASH);
        throw new Error(CREDENCIALES_INVALIDAS);
    }
    if (!user.activo || (user.empresa_id && user.empresa_activa === 0)) {
        await verifyPassword(password, user.password);
        throw new Error(CREDENCIALES_INVALIDAS);
    }

    const passwordValida = await verifyPassword(password, user.password);
    if (!passwordValida) throw new Error(CREDENCIALES_INVALIDAS);

    /* MFA: si está activo, exigir código TOTP o código de recuperación. */
    if (Number(user.mfa_enabled) === 1 && user.mfa_secret) {
        const codigo = String(mfaCode || '').trim();
        if (!codigo) {
            throw Object.assign(new Error('MFA_REQUERIDO'), { status: 401, codigo: 'MFA_REQUERIDO' });
        }
        const validoTotp = totp.verificarCodigo(user.mfa_secret, codigo);
        let usadoRecuperacion = false;
        const hashes = String(user.mfa_recovery_codes || '').split(',').filter(Boolean);
        if (!validoTotp && totp.verificarRecuperacion(hashes, codigo)) {
            usadoRecuperacion = true;
            const restantes = hashes.filter((h) => h !== totp.hashCodigo(codigo.toUpperCase()));
            await conexion.query('UPDATE usuarios SET mfa_recovery_codes = ? WHERE id = ?', [restantes.join(','), user.id]);
        }
        if (!validoTotp && !usadoRecuperacion) {
            throw new Error(CREDENCIALES_INVALIDAS);
        }
    }

    const rol = String(user.rol || '').toUpperCase();
    const permisos = await obtenerPermisos(user.rol_id, rol);

    /* PLAN DE LA EMPRESA (fase 3): el frontend lo usa para pintar el menú
       y la pantalla de upsell sin tener que adivinar. */
    const plan = user.empresa_id ? await PlanService.obtenerPlan(user.empresa_id) : null;

    const token = jwt.sign(
        {
            id: user.id,
            usuario: user.usuario,
            username: user.usuario,
            rol,
            empresa_id: user.empresa_id,
            permisos
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );

    await Auditoria.registrar({
        empresaId: user.empresa_id || null,
        usuarioId: user.id,
        accion: 'LOGIN',
        detalle: `Inicio de sesión: ${user.usuario}`
    });

    let modulos = null;
    if (user.empresa_id) {
        try {
            const [mrows] = await conexion.query('SELECT modulos FROM empresas WHERE id = ? LIMIT 1', [user.empresa_id]);
            modulos = mrows[0]?.modulos ?? null;
        } catch (_e) { /* compat: columna puede no existir aun */ }
    }

    return {
        token,
        usuario: {
            id: user.id,
            usuario: user.usuario,
            username: user.usuario,
            nombre: user.nombre || user.usuario,
            email: user.email,
            rol,
            permisos,
            empresa: user.empresa_id
                ? {
                    id: user.empresa_id,
                    nombre: user.empresa_nombre,
                    nit: user.empresa_nit,
                    plan: plan?.plan || 'FREE',
                    plan_vence: plan?.plan_vence || null,
                    limite_usuarios: plan?.limite_usuarios ?? null,
                    modulos
                }
                : null
        }
    };
};

/* VALIDA LA EMPRESA POR NIT ANTES DE PERMITIR EL LOGIN DEL USUARIO */
const validateCompany = async (nit, password) => {
    const [rows] = await conexion.query(
        'SELECT id, nombre, nit, activo, password_hash FROM empresas WHERE nit = ? LIMIT 1',
        [nit]
    );

    const empresa = rows[0];
    if (!empresa) throw new Error('Credenciales de empresa incorrectas');
    if (!empresa.activo) throw new Error('La empresa está desactivada');

    const passwordValida = await verifyPassword(password, empresa.password_hash);
    if (!passwordValida) throw new Error('Credenciales de empresa incorrectas');

    /* LISTA DE USUARIOS DE LA EMPRESA (para el paso 2 del login).
       Solo se devuelve tras validar la contraseña de la empresa y sin exponer hashes. */
    const [usuarios] = await conexion.query(
        `SELECT u.id, u.usuario, u.nombre, u.rol
         FROM usuarios u
         WHERE u.empresa_id = ? AND u.activo = 1
         ORDER BY u.rol, u.nombre`,
        [empresa.id]
    );

    return {
        id: empresa.id,
        nombre: empresa.nombre,
        nit: empresa.nit,
        usuarios: usuarios.map((u) => ({
            id: u.id,
            usuario: u.usuario,
            nombre: u.nombre || u.usuario,
            rol: String(u.rol || '').toUpperCase()
        }))
    };
};

const changePassword = async (usuarioId, password, passwordActual) => {
    const [rows] = await conexion.query(
        'SELECT id, password, empresa_id, rol FROM usuarios WHERE id = ? LIMIT 1',
        [usuarioId]
    );
    const user = rows[0];
    if (!user) return { ok: false };

    /* Sin la contraseña actual, un token robado permite cambiar la clave y
       desplazar al dueño de su cuenta de forma permanente. */
    if (!passwordActual) {
        throw Object.assign(new Error('Debes indicar tu contraseña actual'), { status: 400 });
    }
    const actualValida = await verifyPassword(String(passwordActual), user.password);
    if (!actualValida) {
        throw Object.assign(new Error('La contraseña actual no es correcta'), { status: 400 });
    }

    const passwordHash = await bcrypt.hash(String(password), 12);
    const [result] = await conexion.query(
        'UPDATE usuarios SET password = ? WHERE id = ?',
        [passwordHash, usuarioId]
    );
    if (!(result.affectedRows > 0)) return { ok: false };

    /* company-login valida contra empresas.password_hash, que nacio como una
       copia del hash del admin: si no se sincroniza, la contraseña ANTIGUA
       del dueño sigue funcionando en el paso 1 del login para siempre. */
    const rol = String(user.rol || '').toUpperCase();
    const esDueno = ['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'].includes(rol);
    if (user.empresa_id && esDueno) {
        await conexion.query(
            'UPDATE empresas SET password_hash = ? WHERE id = ?',
            [passwordHash, user.empresa_id]
        );
    }

    return { ok: true };
};

const mfaSetup = async (usuarioId) => {
    const secret = totp.generarSecreto();
    await conexion.query(
        'UPDATE usuarios SET mfa_secret = ?, mfa_enabled = 0, mfa_recovery_codes = NULL WHERE id = ?',
        [secret, usuarioId]
    );
    const [rows] = await conexion.query('SELECT usuario FROM usuarios WHERE id = ? LIMIT 1', [usuarioId]);
    return { secret, otpauth_url: totp.otpauthUrl(secret, rows[0]?.usuario || 'usuario') };
};

const mfaVerify = async (usuarioId, code) => {
    const [rows] = await conexion.query('SELECT mfa_secret FROM usuarios WHERE id = ? LIMIT 1', [usuarioId]);
    if (!rows.length || !rows[0].mfa_secret) throw new Error('MFA no iniciado');
    if (!totp.verificarCodigo(rows[0].mfa_secret, code)) throw new Error('Código inválido');
    const codigos = totp.generarCodigos();
    const hashes = codigos.map(totp.hashCodigo);
    await conexion.query('UPDATE usuarios SET mfa_enabled = 1, mfa_recovery_codes = ? WHERE id = ?', [hashes.join(','), usuarioId]);
    return { recovery_codes: codigos };
};

const mfaDisable = async (usuarioId, code) => {
    const [rows] = await conexion.query('SELECT mfa_secret, mfa_enabled, mfa_recovery_codes FROM usuarios WHERE id = ? LIMIT 1', [usuarioId]);
    if (!rows.length) throw new Error('Usuario no encontrado');
    const user = rows[0];
    const hashes = String(user.mfa_recovery_codes || '').split(',').filter(Boolean);
    const valido = Number(user.mfa_enabled) === 1 && (
        totp.verificarCodigo(user.mfa_secret, code) || totp.verificarRecuperacion(hashes, code)
    );
    if (!valido) throw new Error('Código inválido');
    await conexion.query('UPDATE usuarios SET mfa_enabled = 0, mfa_secret = NULL, mfa_recovery_codes = NULL WHERE id = ?', [usuarioId]);
    return { ok: true };
};

const mfaStatus = async (usuarioId) => {
    const [rows] = await conexion.query('SELECT mfa_enabled FROM usuarios WHERE id = ? LIMIT 1', [usuarioId]);
    return { enabled: Number(rows[0]?.mfa_enabled || 0) === 1 };
};

module.exports = {
    login,
    validateCompany,
    changePassword,
    mfaSetup,
    mfaVerify,
    mfaDisable,
    mfaStatus,
    /* Matriz por defecto (solo se usa si un rol no tiene filas en
       `rol_permisos`): la exportan los tests de permisos. */
    DEFAULT_ROLE_PERMISSIONS
};
