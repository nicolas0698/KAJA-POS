/* CIERRE DE CAJA: snapshot discriminado de TODAS las ventas del día (no truncar),
 * estado EMITIDA/ANULADA, método, montos, venta_pagos; append-only; con fecha. */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Cierre = require('../src/models/cierre.model');

let empresaId;
let usuarioId;
const N_EMITIDA = 110; /* > pageSize 100 y > default 25: no truncar */
const N_ANULADA = 3;

test('setup', async () => {
    await ready;
    const e = await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Cierre Test','NIT-CIERRE-TEST') RETURNING id");
    empresaId = e.rows[0].id;
    usuarioId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id) VALUES ('cajero','x','Cajero Test',$1) RETURNING id", [empresaId])).rows[0].id;
    const hoy = Cierre.hoyISO();
    const ts = `${hoy} 10:00:00`;
    // ventas EMITIDA simples EFECTIVO
    for (let i = 1; i <= N_EMITIDA; i += 1) {
        await pool.query(
            `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
             VALUES ($1,$2,$3,'Caja principal','EFECTIVO',100,0,100,'EMITIDA',$4)`,
            [empresaId, usuarioId, `F-E-${String(i).padStart(4, '0')}`, ts]
        );
    }
    // ventas ANULADA
    for (let i = 1; i <= N_ANULADA; i += 1) {
        await pool.query(
            `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
             VALUES ($1,$2,$3,'Caja principal','EFECTIVO',50,0,50,'ANULADA',$4)`,
            [empresaId, usuarioId, `F-A-${String(i).padStart(4, '0')}`, ts]
        );
    }
    // una venta MIXTO EMITIDA con venta_pagos
    const mixto = await pool.query(
        `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
         VALUES ($1,$2,'F-MIXTO','Caja principal','MIXTO',200,0,200,'EMITIDA',$3) RETURNING id`,
        [empresaId, usuarioId, ts]
    );
    const mixtoId = mixto.rows[0].id;
    await pool.query("INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto) VALUES ($1,$2,'EFECTIVO',120)", [mixtoId, empresaId]);
    await pool.query("INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto) VALUES ($1,$2,'TARJETA',80)", [mixtoId, empresaId]);
});

test('cierre diario guarda fecha + total_otros y snapshot de CADA venta del día (sin LIMIT)', async () => {
    const res = await Cierre.crear({ empresaId, usuarioId, notas: 'cierre test' });
    assert.ok(res.id);
    const cierreId = res.id;

    // totales solo EMITIDA; ANULADA informativa
    const emitidas = N_EMITIDA + 1; // + MIXTO
    assert.equal(res.ventas, emitidas);
    assert.equal(Number(res.anuladas_count), N_ANULADA);
    // efectivo = N_EMITIDA*100 + MIXTO 120 ; tarjeta = 80 ; total_otros=0
    assert.equal(Number(res.totalEfectivo), N_EMITIDA * 100 + 120);
    assert.equal(Number(res.totalGeneral), N_EMITIDA * 100 + 200);

    // cierres_caja: con fecha + total_otros + tipo
    const cierre = (await pool.query('SELECT * FROM cierres_caja WHERE id=$1', [cierreId])).rows[0];
    assert.ok(cierre.fecha);
    assert.ok(cierre.fecha_creacion);
    assert.equal(cierre.tipo, 'CIERRE');
    assert.equal(cierre.estado, 'CERRADA');
    assert.ok('total_otros' in cierre);
    assert.equal(Number(cierre.total_otros), 0);

    // cierre_ventas: TODAS las ventas del día (EMITIDA + ANULADA + MIXTO), sin truncar a 100
    const totalSales = N_EMITIDA + N_ANULADA + 1;
    const count = (await pool.query('SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1', [cierreId])).rows[0].n;
    assert.equal(count, totalSales);

    // discriminación por estado
    const anuladas = (await pool.query("SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1 AND estado='ANULADA'", [cierreId])).rows[0].n;
    assert.equal(anuladas, N_ANULADA);
    const emitidasCv = (await pool.query("SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1 AND estado='EMITIDA'", [cierreId])).rows[0].n;
    assert.equal(emitidasCv, emitidas);

    // discriminación por método + snapshot venta_pagos
    const mixtoRow = (await pool.query("SELECT * FROM cierre_ventas WHERE cierre_id=$1 AND numero_factura='F-MIXTO'", [cierreId])).rows[0];
    assert.ok(mixtoRow);
    assert.equal(mixtoRow.metodo_pago, 'MIXTO');
    const pagos = JSON.parse(mixtoRow.pagos_detalle);
    assert.equal(pagos.length, 2);
    assert.equal(pagos.find((p) => p.metodo_pago === 'EFECTIVO').monto, 120);
    assert.equal(pagos.find((p) => p.metodo_pago === 'TARJETA').monto, 80);

    // venta simple sin venta_pagos -> pagos_detalle null; campos por venta
    const simple = (await pool.query("SELECT * FROM cierre_ventas WHERE cierre_id=$1 AND numero_factura='F-E-0001'", [cierreId])).rows[0];
    assert.equal(simple.pagos_detalle, null);
    assert.equal(Number(simple.total), 100);
    assert.equal(simple.estado, 'EMITIDA');
    assert.ok(simple.fecha_creacion);
    assert.ok(simple.usuario_nombre);

    // API del modelo
    const ventasCierre = await Cierre.detalleVentas(cierreId, empresaId);
    assert.equal(ventasCierre.length, totalSales);
    const obt = await Cierre.obtener(cierreId, empresaId);
    assert.equal(Number(obt.id), Number(cierreId));
});

test('arqueo también genera snapshot discriminado', async () => {
    const arq = await Cierre.guardarArqueo({ empresaId, usuarioId, usuarioNombre: 'Cajero Test', fecha: Cierre.hoyISO(), baseInicial: 0, efectivoContado: null });
    assert.ok(arq.id);
    const count = (await pool.query('SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1', [arq.id])).rows[0].n;
    assert.ok(count >= N_EMITIDA);
    const cierre = (await pool.query('SELECT tipo FROM cierres_caja WHERE id=$1', [arq.id])).rows[0];
    assert.equal(cierre.tipo, 'ARQUEO');
});
