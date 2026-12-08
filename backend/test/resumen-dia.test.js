/* REPORTE DEL DÍA (resumenDia) — compatibilidad + campos NUEVOS del dashboard.
 *
 * 1) Los campos VIEJOS no cambian (`fecha`, `total`, `count`, `por_metodo`):
 *    los consume el Reporte diario del POS.
 * 2) Campos nuevos: `iva`, `ticket_promedio`, `utilidad` (precio de compra
 *    snapshot), `anuladas` (informativas, NO suman), `devoluciones`.
 * 3) `ayer`: totales del día anterior para los deltas "vs ayer".
 * 4) `desde_ts`/`hasta_ts` (jornada) siguen acotando el rango.
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Reporte = require('../src/models/reporte.model');
const { hoyISO, inicioDia, finDia, sumarDiasISO } = require('../src/utils/fecha');

let empresaId;
let usuarioId;
let productoId;

const HOY = hoyISO();
const AYER = sumarDiasISO(HOY, -1);

const insertarVenta = (numero, total, estado, fechaIso, metodo = 'EFECTIVO') =>
    pool.query(
        `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
         VALUES ($1, $2, $3, 'Caja 1', $4, $5, 0, $5, $6, $7) RETURNING id`,
        [empresaId, usuarioId, numero, metodo, total, estado, fechaIso]
    );

test('setup: ventas de HOY y de AYER, detalle con costo, anuladas y devoluciones', async () => {
    await ready;
    empresaId = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Resumen Test','NIT-RESUMEN-TEST') RETURNING id")).rows[0].id;
    usuarioId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero',$1) RETURNING id", [empresaId])).rows[0].id;
    productoId = (await pool.query(
        "INSERT INTO productos_producto (empresa_id, codigo, nombre, precio_compra, precio, stock) VALUES ($1, 'P-1', 'Café', 40, 100, 50) RETURNING id",
        [empresaId]
    )).rows[0].id;

    /* HOY: 2 EMITIDA (100 + 200, IVA 19 + 38) y 1 ANULADA (999). */
    const v1 = await insertarVenta('F-HOY-1', 100, 'EMITIDA', `${HOY}T09:00:00-05:00`);
    await insertarVenta('F-HOY-2', 200, 'EMITIDA', `${HOY}T10:00:00-05:00`, 'NEQUI');
    await insertarVenta('F-HOY-3', 999, 'ANULADA', `${HOY}T11:00:00-05:00`);

    /* Detalle de la primera venta: 1 x 100 con costo 40 -> utilidad 60.
       (tambien deja IVA distinto de 0 en el total del dia) */
    await pool.query(
        `INSERT INTO venta_detalles (venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal, precio_compra_unitario)
         VALUES ($1, $2, 'P-1', 'Café', 1, 100, 100, 40)`,
        [v1.rows[0].id, productoId]
    );
    /* IVA en las facturas (19 %). */
    await pool.query("UPDATE ventas SET iva = 19, subtotal = 81 WHERE empresa_id = $1 AND numero_factura = 'F-HOY-1'", [empresaId]);
    await pool.query("UPDATE ventas SET iva = 38, subtotal = 162 WHERE empresa_id = $1 AND numero_factura = 'F-HOY-2'", [empresaId]);

    /* Devoluciones: 1 APROBADA (50) y 1 ANULADA (20, no cuenta). */
    await pool.query(
        `INSERT INTO devoluciones (empresa_id, venta_id, numero_nota, total, estado, fecha_creacion)
         VALUES ($1, $2, 'NC-1', 50, 'APROBADA', $3)`,
        [empresaId, v1.rows[0].id, `${HOY}T12:00:00-05:00`]
    );
    await pool.query(
        `INSERT INTO devoluciones (empresa_id, venta_id, numero_nota, total, estado, fecha_creacion)
         VALUES ($1, $2, 'NC-2', 20, 'ANULADA', $3)`,
        [empresaId, v1.rows[0].id, `${HOY}T13:00:00-05:00`]
    );

    /* AYER: 1 EMITIDA (150) y 1 ANULADA (777). */
    await insertarVenta('F-AYER-1', 150, 'EMITIDA', `${AYER}T15:00:00-05:00`);
    await insertarVenta('F-AYER-2', 777, 'ANULADA', `${AYER}T16:00:00-05:00`);
});

test('campos VIEJOS sin cambios: fecha, total, count, por_metodo', async () => {
    const r = await Reporte.resumenDia(empresaId, { fecha: HOY });
    assert.equal(r.fecha, HOY);
    assert.equal(r.total, 300, 'solo EMITIDA (100 + 200); la anulada NO suma');
    assert.equal(r.count, 2);
    assert.deepEqual(
        r.por_metodo.map((m) => [m.metodo_pago, m.count, m.total]),
        [['NEQUI', 1, 200], ['EFECTIVO', 1, 100]],
        'ordenado por total DESC (como siempre)'
    );
});

test('campos NUEVOS: iva, ticket_promedio, utilidad, anuladas, devoluciones', async () => {
    const r = await Reporte.resumenDia(empresaId, { fecha: HOY });

    assert.equal(Number(r.iva), 57, 'IVA del día (19 + 38)');
    assert.equal(Number(r.ticket_promedio), 150, 'total / facturas');
    assert.equal(Number(r.utilidad), 60, '1 x (100 - 40) con precio de compra snapshot');

    /* Anuladas: informativas (NO suman al total). */
    assert.equal(r.anuladas.count, 1);
    assert.equal(Number(r.anuladas.total), 999);

    /* Devoluciones: solo las NO anuladas. */
    assert.equal(r.devoluciones.count, 1);
    assert.equal(Number(r.devoluciones.total), 50);
});

test('ayer: totales del día anterior (deltas del dashboard)', async () => {
    const r = await Reporte.resumenDia(empresaId, { fecha: HOY });
    assert.equal(r.ayer.fecha, AYER);
    assert.equal(r.ayer.total, 150);
    assert.equal(r.ayer.count, 1);
    assert.equal(Number(r.ayer.ticket_promedio), 150);
    assert.equal(r.ayer.anuladas.count, 1);
    assert.equal(Number(r.ayer.anuladas.total), 777);

    /* Delta calculable en el cliente: hoy vs ayer. */
    const delta = r.total - r.ayer.total;
    assert.equal(delta, 150);
});

test('jornada: desde_ts / hasta_ts siguen acotando el rango', async () => {
    /* Solo la venta de las 10:00 de hoy. */
    const r = await Reporte.resumenDia(empresaId, {
        fecha: HOY,
        desde_ts: `${HOY}T09:30:00-05:00`,
        hasta_ts: `${HOY}T10:30:00-05:00`
    });
    assert.equal(r.count, 1, 'una sola factura dentro de la jornada');
    assert.equal(r.total, 200);
    assert.equal(r.ayer.total, 150, 'ayer sigue completo (el corte aplica al día)');

    /* Sin jornada: día completo otra vez. */
    const completo = await Reporte.resumenDia(empresaId, { fecha: HOY });
    assert.equal(completo.count, 2);
});

test('totalesRango: helper reutilizable por rango arbitrario', async () => {
    const t = await Reporte.totalesRango(empresaId, inicioDia(AYER), finDia(HOY), '<');
    assert.equal(t.count, 3, 'ayer (1) + hoy (2)');
    assert.equal(t.total, 450, '150 + 100 + 200');
    assert.equal(Number(t.iva), 57);
    assert.equal(Number(t.ticket_promedio), 150);
});
