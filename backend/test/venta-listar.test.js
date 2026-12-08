/* REPORTE DE FACTURAS — filtros y orden en el SERVIDOR (venta.listar).
 *
 * 1) `q`: busca por N° de factura (parcial, sin distinguir mayúsculas).
 * 2) `q` con `%`/`_`: comodines LIKE naturales, idénticos en producción y
 *    desarrollo; `\` (escape en PostgreSQL, literal en pg-mem) se descarta
 *    para que ambos motores respondan lo mismo.
 * 3) `q` + `estado` + paginación: `total` refleja el filtro (server-side).
 * 4) `orden`/`direccion`: whitelist de columnas; un valor inválido no rompe
 *    la consulta (nunca se concatena texto del cliente en el SQL).
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Venta = require('../src/models/venta.model');

let empresaId;
let usuarioId;

const insertar = (numero, total, estado = 'EMITIDA', fecha = '2026-03-10 10:00:00') =>
    pool.query(
        `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
         VALUES ($1, $2, $3, 'Caja 1', 'EFECTIVO', $4, 0, $4, $5, $6)`,
        [empresaId, usuarioId, numero, total, estado, fecha]
    );

test('setup: facturas variadas (N°, totales, estados, horas)', async () => {
    await ready;
    empresaId = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Reporte Test','NIT-REPORTE-TEST') RETURNING id")).rows[0].id;
    usuarioId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero',$1) RETURNING id", [empresaId])).rows[0].id;

    await insertar('FE-0100', 1000, 'EMITIDA', '2026-03-10 08:00:00');
    await insertar('fe-0101', 2000, 'EMITIDA', '2026-03-10 09:00:00');
    await insertar('FE-0102', 3000, 'ANULADA', '2026-03-10 10:00:00');
    await insertar('FE-0103', 4000, 'EMITIDA', '2026-03-10 11:00:00');
    await insertar('OT-9999', 5000, 'EMITIDA', '2026-03-10 12:00:00');
});

test('q: busca por N° de factura (parcial y sin distinguir mayúsculas)', async () => {
    const r = await Venta.listar(empresaId, { q: '010' });
    /* FE-0100, fe-0101, FE-0102 y FE-0103 (todas contienen "010"). */
    assert.equal(r.total, 4);
    assert.deepEqual(
        r.rows.map((x) => x.numero_factura).sort(),
        ['FE-0100', 'FE-0102', 'FE-0103', 'fe-0101']
    );

    const minus = await Venta.listar(empresaId, { q: 'fe-0101' });
    assert.equal(minus.total, 1, 'ILIKE ignora mayúsculas/minúsculas');
    assert.equal(minus.rows[0].numero_factura, 'fe-0101');

    const todo = await Venta.listar(empresaId, { q: '' });
    assert.ok(todo.total >= 5, 'sin q llegan todas');
});

test('q: `%` y `_` son comodines LIKE (igual en dev y prod); `\\` se descarta', async () => {
    /* `%` digitado actúa como comodín natural de LIKE: "010%" ≡ "010". */
    const conPorcentaje = await Venta.listar(empresaId, { q: '010%' });
    assert.equal(conPorcentaje.total, 4, 'el % actúa como comodín LIKE');
    const todas = await Venta.listar(empresaId, { q: '' });
    assert.ok(conPorcentaje.total <= todas.total);

    /* "_" matchea un carácter: "7_7" encuentra "XX-7_7". */
    await insertar('XX-7_7', 700);
    const conGuion = await Venta.listar(empresaId, { q: '7_7' });
    assert.equal(conGuion.total, 1, 'el _ funciona como comodín de un carácter');
    assert.equal(conGuion.rows[0].numero_factura, 'XX-7_7');

    /* `\` es carácter de escape en PostgreSQL pero literal en pg-mem: se
       descarta del término para que dev y prod respondan lo mismo. */
    const conBarra = await Venta.listar(empresaId, { q: 'XX\\-7' });
    assert.equal(conBarra.total, 1, 'la barra se ignora y la búsqueda sigue funcionando');
});

test('q + estado + paginación: total refleja el filtro (server-side)', async () => {
    const emitidas = await Venta.listar(empresaId, { q: '010', estado: 'EMITIDA' });
    assert.equal(emitidas.total, 3, 'solo emitidas con N° que contiene 010');
    assert.ok(emitidas.rows.every((x) => x.estado === 'EMITIDA'));

    /* Paginar sobre el conjunto filtrado. */
    const pagina1 = await Venta.listar(empresaId, { q: '010', pageSize: 1, page: 1 });
    const pagina2 = await Venta.listar(empresaId, { q: '010', pageSize: 1, page: 2 });
    assert.equal(pagina1.total, 4);
    assert.equal(pagina1.rows.length, 1);
    assert.equal(pagina2.rows.length, 1);
    assert.notEqual(pagina1.rows[0].id, pagina2.rows[0].id, 'las páginas no se solapan');
});

test('orden/direccion: whitelist de columnas y fallback seguro', async () => {
    const asc = await Venta.listar(empresaId, { orden: 'total', direccion: 'asc' });
    const totales = asc.rows.map((x) => Number(x.total));
    assert.deepEqual(totales, [...totales].sort((a, b) => a - b), 'orden ascendente por total');

    const desc = await Venta.listar(empresaId, { orden: 'total', direccion: 'desc' });
    assert.deepEqual(desc.rows.map((x) => Number(x.total)), [...totales].reverse());

    /* Orden por defecto (fecha DESC) cuando el valor no está en la whitelist. */
    const porFecha = await Venta.listar(empresaId, { orden: 'fecha_creacion; DROP TABLE ventas', direccion: 'desc' });
    assert.ok(porFecha.total > 0, 'la consulta inofensiva no rompe');

    /* Dirección inválida cae a DESC (la más usada). */
    const dirRara = await Venta.listar(empresaId, { orden: 'total', direccion: 'sideways' });
    assert.deepEqual(dirRara.rows.map((x) => Number(x.total)), [...totales].reverse());

    /* La tabla sigue existiendo tras el intento de inyección. */
    const sigue = await pool.query('SELECT COUNT(*)::int AS n FROM ventas');
    assert.ok(sigue.rows[0].n > 0);
});
