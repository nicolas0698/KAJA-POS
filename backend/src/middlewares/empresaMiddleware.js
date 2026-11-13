const requireEmpresa = (req, res, next) => {
    const rol = String(req.usuario?.rol || '').toUpperCase();
    const esDev = ['DESARROLLADOR', 'DEVELOPER'].includes(rol);
    // El desarrollador puede operar sin empresa_id (la especifica en query/body)
    if (esDev) return next();
    if (!req.usuario?.empresa_id) {
        return res.status(403).json({ mensaje: 'La sesión no tiene una empresa asociada' });
    }
    next();
};

module.exports = requireEmpresa;
