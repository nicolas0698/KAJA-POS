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

/* Borrado masivo (zona de peligro). */
const eliminarMasivo = async (empresa_id, opciones = {}) => {
    return ProductoModel.eliminarMasivo(empresa_id, opciones);
};

/* Kardex / historial de movimientos */
const movimientos = async (productoId, empresaId) => {
    return ProductoModel.movimientos(productoId, empresaId);
};

/* LEIDOR DE CÓDIGO DE BARRAS */
const scannerCodigo = async (empresaId, codigo) => {
    const conexion = require('../config/conexion');
    // Buscar producto exacto por código y empresa
    const [producto] = await conexion.query(
        'SELECT id, nombre, codigo FROM productos_producto WHERE codigo = ? AND empresa_id = ? AND activo = 1',
        [codigo, empresaId]
    );
    if (producto && producto.length > 0) {
        return {
            exito: true,
            mensaje: 'Producto encontrado',
            nombre: producto[0].nombre || '',
            id: producto[0].id,
            codigo: producto[0].codigo || codigo
        };
    }
    /* Sin consulta cross-tenant: decir a qué empresa ajena pertenece un
       código filtra datos entre clientes (3). Respuesta genérica. */
    return {
        exito: false,
        mensaje: 'Código no encontrado en esta empresa',
        nuevo: true,
        codigo: codigo
    };
};

module.exports = {
    obtenerTodos,
    crear,
    actualizar,
    eliminar,
    eliminarMasivo,
    movimientos,
    scannerCodigo
};
