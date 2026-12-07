/* VERIFICA PERMISOS POR ROL. */
const requirePermission = (...permissionsRequired) => {
    return (req, res, next) => {
        const permissions = Array.isArray(req.usuario?.permisos) ? req.usuario.permisos : [];
        const rol = String(req.usuario?.rol || '').toUpperCase();
        /* Solo el desarrollador (plataforma) tiene acceso total por rol. */
        const esDesarrollador = rol === 'DESARROLLADOR' || rol === 'DEVELOPER';

        const permitido = esDesarrollador || permissionsRequired.some((permiso) => permissions.includes(permiso));

        if (!permitido) {
            return res.status(403).json({ mensaje: 'No tienes permisos para realizar esta accion' });
        }

        next();
    };
};

/* CREAR EMPRESAS NUEVAS: exclusivo del desarrollador. */
const soloDesarrollador = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (!['DESARROLLADOR', 'DEVELOPER'].includes(rol)) {
        return res.status(403).json({ mensaje: 'Solo el desarrollador puede crear empresas' });
    }
    next();
};

/* GESTION DE UNA EMPRESA CONCRETA: editar, activar/desactivar y eliminar.
   - DESARROLLADOR / DEVELOPER: control total sobre cualquier empresa.
   - ADMINISTRADOR: solo sobre SU PROPRIA empresa.
   - resto de roles: sin acceso.
   Compara contra el empresa_id firmado en el JWT (no contra datos enviados
   por el cliente), para que no se pueda suplantar la empresa. */
const gestionarEmpresa = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (rol === 'DESARROLLADOR' || rol === 'DEVELOPER') return next();

    if (rol !== 'ADMINISTRADOR') {
        return res.status(403).json({ mensaje: 'No tienes permisos para gestionar empresas' });
    }

    const empresaDelToken = req.usuario?.empresa_id;
    const empresaDeLaRuta = req.params?.id;

    if (!empresaDelToken) {
        return res.status(403).json({ mensaje: 'Tu usuario no tiene una empresa asignada' });
    }
    if (String(empresaDelToken) !== String(empresaDeLaRuta)) {
        return res.status(403).json({ mensaje: 'Solo puedes gestionar tu propia empresa' });
    }

    next();
};

/* ELIMINAR / ANULAR FACTURAS (DELETE y PATCH /ventas/:id): accion
   administrativa. El CAJERO ya NO tiene `VENTA_ANULAR` (migracion 0029);
   anular y eliminar quedan para el ADMINISTRADOR de la empresa o el
   desarrollador (P1.1). */
const soloAdministrador = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    if (!['ADMINISTRADOR', 'DESARROLLADOR', 'DEVELOPER'].includes(rol)) {
        return res.status(403).json({ mensaje: 'Solo un administrador puede anular o eliminar facturas' });
    }
    next();
};

module.exports = requirePermission;
module.exports.soloDesarrollador = soloDesarrollador;
module.exports.gestionarEmpresa = gestionarEmpresa;
module.exports.soloAdministrador = soloAdministrador;