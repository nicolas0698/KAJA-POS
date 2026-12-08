/* CIERRE DE CAJA POR PERIODO — "desde el ULTIMO cierre", no un dia calendario.
 *
 * 1) El PRIMER cierre cubre desde la PRIMERA venta (nada queda huerfano:
 *    las ventas de la noche anterior entran en el cierre de las 02:00).
 * 2) Las ventas posteriores a un cierre entran en el SIGUIENTE cierre:
 *    ni se pierden ni se duplican entre cierres.
 * 3) Cierre vacio (sin ventas desde el ultimo cierre) -> 409.
 * 4) Empresa sin ventas -> 409.
 * 5) Dos cierres concurrentes -> exactamente uno gana (indice unico
 *    uq_cierres_caja_periodo + lock por empresa); el otro responde 409.
 * 6) Arqueo SIN fecha = periodo abierto; CON fecha = dia calendario.
 * 7) Backfill de la migracion 0030 sobre cierres legacy (idempotente).
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool, ready } = require('../src/db/pool');
const Cierre = require('../src/models/cierre.model');
const { inicioDia, finDia, hoyISO, sumarDiasISO } = require('../src/utils/fecha');

let empresaId;
let usuarioId;
let ayerNoche;   /* venta de la noche ANTERIOR al primer cierre */
let hoyManana;   /* venta de la manana de hoy */

const insertarVenta = (emp, numero, fechaIso, total = 1000) => pool.query(
    `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
     VALUES ($1, $2, $3, 'Caja principal', 'EFECTIVO', $4, 0, $4, 'EMITIDA', $5)`,
    [emp, usuarioId, numero, total, fechaIso]
);

test('setup: empresa con ventas de ANOCHE y de HOY', async () => {
    await ready;
    empresaId = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Periodo Test','NIT-PERIODO-TEST') RETURNING id")).rows[0].id;
    usuarioId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero',$1) RETURNING id", [empresaId])).rows[0].id;

    const hoy = hoyISO();
    const ayer = sumarDiasISO(hoy, -1);
    /* 23:30 de ayer (como un cierre a las 02:00 la dejaria fuera si el
       corte fuera por dia calendario) y 10:00 de hoy. */
    ayerNoche = `${ayer}T23:30:00-05:00`;
    hoyManana = `${hoy}T10:00:00-05:00`;
    await insertarVenta(empresaId, 'F-NOCHE', ayerNoche, 500);
    await insertarVenta(empresaId, 'F-HOY', hoyManana, 300);
});

test('primer cierre: cubre desde la PRIMERA venta (incluye la de anoche)', async () => {
    const c1 = await Cierre.crear({ empresaId, usuarioId, notas: 'primer cierre' });
    assert.ok(c1.id);

    /* Periodo registrado: desde la primera venta hasta el momento del cierre. */
    assert.ok(c1.periodo_desde, 'periodo_desde presente en la respuesta');
    assert.ok(c1.periodo_hasta, 'periodo_hasta presente en la respuesta');
    assert.equal(
        new Date(c1.periodo_desde).toISOString(),
        new Date(ayerNoche).toISOString(),
        'el primer cierre arranca en la primera venta (la de anoche)'
    );

    /* Totales: AMBAS ventas (EMITIDA), 500 + 300. */
    assert.equal(Number(c1.ventas), 2);
    assert.equal(Number(c1.totalGeneral), 800);

    /* Snapshot: las dos ventas, incluida la de anoche. */
    const snapshot = (await pool.query(
        'SELECT numero_factura FROM cierre_ventas WHERE cierre_id = $1 ORDER BY fecha_creacion',
        [c1.id]
    )).rows.map((r) => r.numero_factura);
    assert.deepEqual(snapshot, ['F-NOCHE', 'F-HOY']);

    /* La fila en BD conserva el periodo (para el historial). */
    const fila = (await pool.query('SELECT * FROM cierres_caja WHERE id = $1', [c1.id])).rows[0];
    assert.equal(fila.tipo, 'CIERRE');
    assert.ok(fila.periodo_desde);
    assert.ok(fila.periodo_hasta);
});

test('ventas POSTERIORES al cierre entran en el SIGUIENTE (sin perder ni duplicar)', async () => {
    /* Venta hecha ya con el cierre 1 cerrado: su fecha > periodo_hasta del 1. */
    const despues = new Date().toISOString();
    await insertarVenta(empresaId, 'F-DESPUES', despues, 700);

    const c2 = await Cierre.crear({ empresaId, usuarioId });
    /* Solo la venta nueva: las del periodo anterior NO se repiten. */
    assert.equal(Number(c2.ventas), 1, 'el segundo cierre solo ve lo posterior');
    assert.equal(Number(c2.totalGeneral), 700);

    const snapshot2 = (await pool.query(
        'SELECT numero_factura FROM cierre_ventas WHERE cierre_id = $1',
        [c2.id]
    )).rows.map((r) => r.numero_factura);
    assert.deepEqual(snapshot2, ['F-DESPUES']);

    /* El PRIMER cierre no se toco: sigue con sus 2 ventas. */
    const c1 = await Cierre.obtener(
        (await pool.query("SELECT id FROM cierres_caja WHERE empresa_id = $1 AND tipo = 'CIERRE' ORDER BY fecha_creacion ASC LIMIT 1", [empresaId])).rows[0].id,
        empresaId
    );
    assert.equal(Number(c1.ventas), 2);
    assert.ok(
        new Date(c2.periodo_desde).getTime() >= new Date(c1.periodo_hasta).getTime() - 1,
        'el segundo periodo arranca donde termino el primero'
    );
});

test('cierre VACIO (sin ventas desde el ultimo cierre) -> 409', async () => {
    await assert.rejects(
        () => Cierre.crear({ empresaId, usuarioId }),
        (error) => {
            assert.equal(error.status, 409);
            assert.match(error.message, /No hay ventas desde el ultimo cierre/);
            return true;
        }
    );
    /* No se registro ninguna fila extra. */
    const n = (await pool.query(
        "SELECT COUNT(*)::int AS n FROM cierres_caja WHERE empresa_id = $1 AND tipo = 'CIERRE'",
        [empresaId]
    )).rows[0].n;
    assert.equal(n, 2, 'siguen siendo exactamente 2 cierres');
});

test('empresa SIN ventas -> 409 (no hay nada que cerrar)', async () => {
    const vacia = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Vacia','NIT-VACIA') RETURNING id")).rows[0].id;
    await assert.rejects(
        () => Cierre.crear({ empresaId: vacia, usuarioId }),
        (error) => {
            assert.equal(error.status, 409);
            assert.match(error.message, /No hay ventas para cerrar/);
            return true;
        }
    );
});

test('dos cierres CONCURRENTES: exactamente uno gana, el otro 409', async () => {
    const emp = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Concurrente','NIT-CONC') RETURNING id")).rows[0].id;
    await insertarVenta(emp, 'F-CONC-1', `${hoyISO()}T09:00:00-05:00`, 100);

    const resultados = await Promise.allSettled([
        Cierre.crear({ empresaId: emp, usuarioId }),
        Cierre.crear({ empresaId: emp, usuarioId })
    ]);
    const ganadores = resultados.filter((r) => r.status === 'fulfilled');
    const perdedores = resultados.filter((r) => r.status === 'rejected');

    assert.equal(ganadores.length, 1, 'exactamente un cierre debe ganar');
    assert.equal(perdedores.length, 1, 'el otro debe rechazarse');
    assert.equal(perdedores[0].reason.status, 409, 'el perdedor responde 409');

    const filas = (await pool.query(
        "SELECT COUNT(*)::int AS n FROM cierres_caja WHERE empresa_id = $1 AND tipo = 'CIERRE'",
        [emp]
    )).rows[0].n;
    assert.equal(filas, 1, 'una sola fila de cierre en BD');
});

test('arqueo: SIN fecha usa el PERIODO abierto; CON fecha usa el DIA', async () => {
    /* Periodo: desde el ultimo cierre (c2) hasta ahora. */
    const periodo = await Cierre.obtenerArqueo(empresaId);
    const ultimo = (await pool.query(
        "SELECT periodo_hasta FROM cierres_caja WHERE empresa_id = $1 AND tipo = 'CIERRE' ORDER BY fecha_creacion DESC LIMIT 1",
        [empresaId]
    )).rows[0];
    assert.equal(
        new Date(periodo.desde).toISOString(),
        new Date(ultimo.periodo_hasta).toISOString(),
        'el arqueo sin fecha arranca en el ultimo cierre'
    );
    assert.ok(periodo.hasta, 'el arqueo sin fecha trae el limite superior');
    assert.equal(periodo.fecha, hoyISO(), 'sigue exponiendo una fecha legible');

    /* Dia calendario: rango completo del dia pedido. */
    const dia = '2026-06-15';
    const porDia = await Cierre.obtenerArqueo(empresaId, dia);
    assert.equal(porDia.fecha, dia);
    assert.equal(new Date(porDia.desde).toISOString(), new Date(inicioDia(dia)).toISOString());
    assert.equal(new Date(porDia.hasta).toISOString(), new Date(finDia(dia)).toISOString());
});

test('listar expone periodo_desde / periodo_hasta', async () => {
    const filas = await Cierre.listar(empresaId, 10);
    assert.ok(filas.length >= 2);
    for (const fila of filas.filter((f) => f.tipo === 'CIERRE')) {
        assert.ok('periodo_desde' in fila, 'listar incluye periodo_desde');
        assert.ok('periodo_hasta' in fila, 'listar incluye periodo_hasta');
    }
});

test('migracion 0030: backfill de cierres LEGACY (idempotente)', async () => {
    const emp = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Legacy','NIT-LEGACY') RETURNING id")).rows[0].id;
    /* Cierres previos a 0030: SIN periodo. */
    await pool.query(
        `INSERT INTO cierres_caja (empresa_id, fecha, tipo, fecha_creacion, total_general, ventas)
         VALUES ($1, '2026-01-10', 'CIERRE', '2026-01-10T20:00:00-05:00', 100, 1),
                ($1, '2026-01-11', 'CIERRE', '2026-01-11T18:00:00-05:00', 200, 2)`,
        [emp]
    );

    /* Re-ejecutar la migracion completa (idempotente). */
    const sql = fs.readFileSync(
        path.join(__dirname, '..', 'db', 'migrations', '0030_cierre_periodo.sql'),
        'utf8'
    );
    await pool.query(sql);

    const filas = (await pool.query(
        'SELECT * FROM cierres_caja WHERE empresa_id = $1 ORDER BY fecha_creacion',
        [emp]
    )).rows;
    assert.equal(filas.length, 2);

    /* Hasta = su propia creacion (el encadenamiento nuevo parte de ahi). */
    assert.equal(
        new Date(filas[0].periodo_hasta).toISOString(),
        new Date('2026-01-10T20:00:00-05:00').toISOString()
    );
    assert.equal(
        new Date(filas[1].periodo_hasta).toISOString(),
        new Date('2026-01-11T18:00:00-05:00').toISOString()
    );
    /* Desde = creacion del cierre previo; el PRIMERO queda NULL. */
    assert.equal(filas[0].periodo_desde, null, 'el primer cierre legacy queda sin desde');
    assert.equal(
        new Date(filas[1].periodo_desde).toISOString(),
        new Date('2026-01-10T20:00:00-05:00').toISOString(),
        'el segundo toma el cierre anterior'
    );

    /* Idempotente: otra pasada no cambia nada. */
    await pool.query(sql);
    const otra = (await pool.query(
        'SELECT * FROM cierres_caja WHERE empresa_id = $1 ORDER BY fecha_creacion',
        [emp]
    )).rows;
    assert.equal(new Date(otra[1].periodo_desde).toISOString(), new Date(filas[1].periodo_desde).toISOString());
});
