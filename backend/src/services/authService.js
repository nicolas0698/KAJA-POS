const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const conexion = require('../config/conexion');

/* Secreto validado al arrancar (ver config/secretos.js). */
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/secretos');
const PlanService = require('./plan.service');
const Auditoria = require('./auditoria.service');
const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos';

const ALL_PERMISSIONS = [
    'EMPRESA_VER', 'EMPRESA_CREAR', 'EMPRESA_EDITAR',
    'USUARIO_VER', 'USUARIO_CREAR', 'USUARIO_EDITAR', 'USUARIO_DESACTIVAR',
    'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
    'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
    'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
    'TURNO_GESTIONAR',
    'REPORTE_VER', 'REPORTE_EXPORTAR'
];

const DEFAULT_ROLE_PERMISSIONS = {
    ADMINISTRADOR: [
        'EMPRESA_VER', 'USUARIO_VER', 'USUARIO_CREAR', 'USUARIO_EDITAR', 'USUARIO_DESACTIVAR',
        'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
        'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
        'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
        'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR'
    ],
    DESARROLLADOR: [...ALL_PERMISSIONS],
    DEVELOPER: [...ALL_PERMISSIONS],
    EDITOR: [
        'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
        'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
        'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
        'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR'
    ],
    CAJERO: ['PRODUCTO_VER', 'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR', 'TURNO_GESTIONAR', 'REPORTE_VER'],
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
/* Roles cuyos permisos por defecto ya se re-sembraron en este proceso (5.4). */
const rolesSembrados = new Set();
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
    const defaultPermisos = DEFAULT_ROLE_PERMISSIONS[roleName] || [];
    if (!defaultPermisos.length) return permisos;

    const merged = new Set(permisos);
    defaultPermisos.forEach((permiso) => merged.add(permiso));

    const roleId = Number(rolId) || (roleName ? Number((await conexion.query('SELECT id FROM roles WHERE nombre = ? LIMIT 1', [roleName]))[0]?.[0]?.id) : null);

    /* 5.4: el INSERT de permisos por defecto solo se ejecuta la PRIMERA vez
       que se detecta un hueco para ese rol (antes: en CADA login). La
       seleccion de arriba sigue corriendo siempre para respetar los cambios
       hechos desde la consola de roles. */
    if (roleId && !rolesSembrados.has(roleId) && defaultPermisos.some((permiso) => !permisos.includes(permiso))) {
        try {
            for (const permiso of defaultPermisos) {
                if (!permisos.includes(permiso)) {
                    await conexion.query(
                        `INSERT INTO rol_permisos (rol_id, permiso_id)
                         SELECT CAST(? AS INTEGER), p.id
                         FROM permisos p
                         WHERE p.codigo = ?
                         ON CONFLICT DO NOTHING`,
                        [roleId, permiso]
                    );
                }
            }
        } finally {
            rolesSembrados.add(roleId);
        }
    }

    return Array.from(merged);
};

const login = async (usuario, password) => {
    const [rows] = await conexion.query(
        `SELECT u.id, u.usuario, u.password, u.rol, u.rol_id, u.empresa_id, u.activo,
                u.nombre, u.email,
                e.nombre AS empresa_nombre, e.nit AS empresa_nit, e.activo AS empresa_activa
         FROM usuarios u
         LEFT JOIN empresas e ON e.id = u.empresa_id
         WHERE u.usuario = ?
         LIMIT 1`,
        [usuario]
    );

    const user = rows[0];
    if (!user) throw new Error(CREDENCIALES_INVALIDAS);
    if (!user.activo) throw new Error('El usuario está desactivado');
    if (user.empresa_id && user.empresa_activa === 0) {
        throw new Error('La empresa está desactivada');
    }

    const passwordValida = await verifyPassword(password, user.password);
    if (!passwordValida) throw new Error(CREDENCIALES_INVALIDAS);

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
                    limite_usuarios: plan?.limite_usuarios ?? null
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

const changePassword = async (usuarioId, password) => {
    const passwordHash = await bcrypt.hash(String(password), 12);
    const [result] = await conexion.query(
        'UPDATE usuarios SET password = ? WHERE id = ?',
        [passwordHash, usuarioId]
    );
    return result.affectedRows > 0;
};

module.exports = {
    login,
    validateCompany,
    changePassword
};
