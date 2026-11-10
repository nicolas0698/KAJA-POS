const ProductoModel = require('../models/producto.model');

/* Los filtros/paginacion del cliente (search, categoria_id, activo, page,
   pageSize, sortBy, sortDir) viajan en req.query: si aqui no se pasan, el
   modelo siempre devuelve TODO el inventario sin filtro ni limite (2.1). */
const obtenerTodos = async (empresa_id, filtros = {}) => {
    return ProductoModel.obtenerTodos(empresa_id, filtros);
};

const crear = async (producto, empresa_id) => {
    return ProductoModel.crear(producto, empresa_id);
};

const actualizar = async (id, producto, empresa_id) => {
    return ProductoModel.actualizar(id, producto, empresa_id);
};

/* forzar=true (?forzar=1) = borrado fisico definitivo; por defecto es false,
   que DESACTIVA el producto (soft delete) y conserva el historial (2.2). */
const eliminar = async (id, empresa_id, forzar = false) => {
    return ProductoModel.eliminar(id, empresa_id, forzar);
};

module.exports = {
    obtenerTodos,
    crear,
    actualizar,
    eliminar
};
