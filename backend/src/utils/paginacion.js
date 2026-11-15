/* Paginacion segura para LIMIT/OFFSET interpolados.
   Los motores ligeros de desarrollo (pg-mem) no parsean LIMIT ? con
   placeholders, asi que los valores se calculan aqui como enteros y se
   interpolan: NUNCA entrada libre del usuario. Antes, page=abc producía
   OFFSET NaN y un 500 (P1.12). */
const paginacion = (query = {}, { porDefecto = 25, maximo = 100 } = {}) => {
    const page = Math.max(Math.trunc(Number(query.page)) || 1, 1);
    const pageSize = Math.min(Math.max(Math.trunc(Number(query.pageSize)) || porDefecto, 1), maximo);
    return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
};

module.exports = paginacion;
