/* DASHBOARD POR PERIODO — regresion del bug "dashboard en 0".
 *
 * El dashboard NO debe cortar por dia calendario: cuando no se le envia un
 * rango, debe mostrar las facturas desde el ULTIMO CIERRE hasta ahora, igual
 * que la caja. Una venta hecha el mismo dia pero ANTES del cierre no debe
 * reaparecer en el dashboard.
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Reporte = require('../src/models/reporte.model');
const Cierre = require('../src/models/cierre.model');
const { hoyISO, sumarDiasISO } = require('../src/utils/fecha');

let empresaId;
let usuarioId;

const insertarVenta = (numero, fechaIso, total) => pool.query(
    `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
     VALUES ($1, $2, $3, 'Caja principal', 'EFECTIVO', $4, 0, $4, 'EMITIDA', $5) RETURNING id`,
    [empresaId, usuarioId, numero, total, fechaIso]
);

test('setup: empresa con ventas de ayer y de hoy (antes de cualquier cierre)', async () => {
    await ready;
    empresaId = (await pool.query(
        "INSERT INTO empresas (nombre, nit) VALUES ('Dashboard Periodo','NIT-DASH-PERIODO') RETURNING id"
    )).rows[0].id;
    usuarioId = (await pool.query(
        "INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero',$1) RETURNING id",
        [empresaId]
    )).rows[0].id;

    const hoy = hoyISO();
    const ayer = sumarDiasISO(hoy, -1);
    await insertarVenta('F-ANTES', `${ayer}T20:00:00-05:00`, 100);
    await insertarVenta('F-HOY', `${hoy}T09:00:00-05:00`, 200);
});

test('dashboard SIN rango toma el periodo desde el ULTIMO CIERRE', async () => {
    /* Primer cierre: cubre las dos ventas iniciales. */
    await Cierre.crear({ empresaId, usuarioId });

    /* Venta POSTERIOR al cierre (aunque sea el mismo dia calendario). */
    await insertarVenta('F-DESPUES', new Date().toISOString(), 300);

    const dashboard = await Reporte.dashboard(empresaId, {});
    assert.equal(Number(dashboard.kpis.facturas), 1, 'solo la venta posterior al cierre');
    assert.equal(Number(dashboard.kpis.ventas), 300);
    assert.ok(dashboard.periodo?.desde, 'devuelve el inicio del periodo usado');
    assert.ok(dashboard.periodo?.hasta, 'devuelve el fin del periodo usado');

    /* El resumen del dashboard debe cuadrar exactamente con el dashboard. */
    const resumen = await Reporte.resumenDia(empresaId, {});
    assert.equal(resumen.count, 1, 'resumen: solo lo posterior al cierre');
    assert.equal(resumen.total, 300);
    assert.equal(resumen.comparacion, 'periodo_anterior');

    /* GRAFICO: las fechas deben ser 'YYYY-MM-DD' y el dia de la venta debe
       traer sus datos (antes String(Date) daba "Wed Dec 09" y todo era 0). */
    assert.ok(dashboard.ventas_por_dia.length >= 1, 'el grafico tiene dias');
    for (const punto of dashboard.ventas_por_dia) {
        assert.match(String(punto.fecha), /^\d{4}-\d{2}-\d{2}$/, 'fecha normalizada');
    }
    const diaVenta = dashboard.periodo.hasta_dia;
    const punto = dashboard.ventas_por_dia.find((d) => d.fecha === diaVenta);
    assert.ok(punto, `el grafico incluye el dia ${diaVenta}`);
    assert.equal(Number(punto.facturas), 1, 'la venta posterior al cierre aparece en el grafico');
    assert.equal(Number(punto.total), 300);
});

test('un rango manual sigue usando dias (compatibilidad)', async () => {
    const hoy = hoyISO();
    const dashboard = await Reporte.dashboard(empresaId, { desde: hoy, hasta: hoy });
    /* Hoy incluye la venta de las 09:00 (antes del cierre) y la posterior. */
    assert.equal(Number(dashboard.kpis.facturas), 2);
    assert.equal(Number(dashboard.kpis.ventas), 500);
    assert.equal(dashboard.periodo, null, 'con rango manual no hay periodo abierto');
});
