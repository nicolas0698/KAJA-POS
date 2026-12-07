/* REPORTES DEL DÍA + ANULACIÓN POR ROL — regresión de "facturas fantasma".
 *
 * 1) RANGO DEL DÍA: los literales `'YYYY-MM-DD 00:00:00'` los interpreta la
 *    SESIÓN de PostgreSQL. En producción (pooler de Supabase) esa sesión
 *    queda en UTC y el "día" se corría a las 19:00 hora de Colombia: a esa
 *    hora la ventana rueda y TODO lo vendido antes desaparecía del reporte.
 *    Aquí se garantiza que el día completo entra, con o sin sesión en UTC.
 * 2) 0029: el CAJERO ya NO anula/elimina facturas (solo ADMINISTRADOR y
 *    DESARROLLADOR/DEVELOPER), pero sí registra devoluciones (el permiso
 *    nuevo `VENTA_DEVOLUCION`).
 */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool, ready } = require('../src/db/pool');
const Venta = require('../src/models/venta.model');
const Reporte = require('../src/models/reporte.model');
const { inicioDia, finDia, hoyISO, sumarDiasISO } = require('../src/utils/fecha');
const requirePermission = require('../src/middlewares/permisoMiddleware');
const { soloAdministrador } = require('../src/middlewares/permisoMiddleware');

let empresaId;

const callMw = (mw, req) => {
    let nextCalled = false;
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(b) { this.body = b; return this; }
    };
    mw(req, res, () => { nextCalled = true; });
    return { nextCalled, res };
};

/* `inicioDia` ya trae el offset local: reutilizamos su cola para construir
   horas concretas del mismo día (sin asumir -05:00 a mano). */
const horaDelDia = (diaISO, hhmm) => {
    const [fechaParte, horaParte] = inicioDia(diaISO).split('T');
    const offset = String(horaParte).slice(8); /* '00:00:00-05:00' -> '-05:00' */
    return `${fechaParte}T${hhmm}:00${offset}`;
};

test('setup', async () => {
    await ready;
    const empresa = await pool.query(
        "INSERT INTO empresas (nombre, nit) VALUES ('Rango Test','NIT-RANGO-TEST') RETURNING id"
    );
    empresaId = empresa.rows[0].id;
});

test('inicioDia/finDia: ISO con offset explícito y día completo', () => {
    const hoy = hoyISO();
    assert.match(inicioDia(hoy), /^\d{4}-\d{2}-\d{2}T00:00:00(Z|[+-]\d{2}:\d{2})$/);
    assert.match(finDia(hoy), /^\d{4}-\d{2}-\d{2}T00:00:00(Z|[+-]\d{2}:\d{2})$/);
    /* Mismo día pedido y siguiente día (intervalo semiabierto `< finDia`). */
    assert.equal(inicioDia(hoy).slice(0, 10), hoy);
    assert.equal(finDia(hoy).slice(0, 10), sumarDiasISO(hoy, 1));
    assert.ok(new Date(finDia(hoy)).getTime() > new Date(inicioDia(hoy)).getTime());
    /* Fecha inválida cae al día actual (no a NaN). */
    assert.equal(inicioDia('no-es-fecha').slice(0, 10), hoy);
    assert.equal(finDia('').slice(0, 10), sumarDiasISO(hoy, 1));
});

test('listar del día incluye la MAÑANA y la NOCHE (19:30), excluye ayer', async () => {
    const hoy = hoyISO();
    const ayer = sumarDiasISO(hoy, -1);

    const insertar = (numero, fechaIso) => pool.query(
        `INSERT INTO ventas (empresa_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
         VALUES ($1, $2, 'Caja principal', 'EFECTIVO', 1000, 0, 1000, 'EMITIDA', $3)`,
        [empresaId, numero, fechaIso]
    );

    await insertar('FAC-MANANA', horaDelDia(hoy, '10:00'));
    await insertar('FAC-NOCHE', horaDelDia(hoy, '19:30'));
    await insertar('FAC-MEDIANOCHE', horaDelDia(hoy, '23:59'));
    await insertar('FAC-AYER', horaDelDia(ayer, '20:00'));

    const res = await Venta.listar(empresaId, { desde: hoy, hasta: hoy });
    const numeros = res.rows.map((f) => f.numero_factura);

    assert.ok(numeros.includes('FAC-MANANA'), 'venta de las 10:00 debe aparecer');
    assert.ok(numeros.includes('FAC-NOCHE'), 'venta de las 19:30 debe aparecer');
    assert.ok(numeros.includes('FAC-MEDIANOCHE'), 'venta de las 23:59 debe aparecer');
    assert.ok(!numeros.includes('FAC-AYER'), 'venta de ayer NO debe aparecer');
    assert.equal(Number(res.total), 3);

    /* El resumen del POS (facturas + total) debe cuadrar con el listado. */
    const resumen = await Reporte.resumenDia(empresaId, { fecha: hoy });
    assert.equal(Number(resumen.count), 3);
    assert.equal(Number(resumen.total), 3000);

    /* El día siguiente solo trae la de ayer. */
    const manana = await Venta.listar(empresaId, { desde: sumarDiasISO(hoy, 1), hasta: sumarDiasISO(hoy, 1) });
    assert.equal(Number(manana.total), 0);
});

test('0029: el CAJERO no anula facturas; sí puede registrar devoluciones', async () => {
    /* Se SIMULA el estado previo a 0029 (0009 le daba `VENTA_ANULAR` al
       CAJERO) y se vuelve a ejecutar la migración real desde el archivo:
       así se comprueba que revoca, que concede devoluciones y que es
       idempotente.
       Nota: en pg-mem la matriz que reconstruye `0009` sale incompleta (no
       evalúa bien los INSERT..SELECT con JOIN); en PostgreSQL real es
       correcta, por eso el estado previo se monta a mano. */
    const contar = (rol, codigo) => pool.query(
        `SELECT COUNT(*)::int AS n
           FROM rol_permisos rp
           INNER JOIN roles r ON r.id = rp.rol_id
           INNER JOIN permisos p ON p.id = rp.permiso_id
          WHERE r.nombre = $1 AND p.codigo = $2`,
        [rol, codigo]
    );

    await pool.query(
        `INSERT INTO rol_permisos (rol_id, permiso_id)
         VALUES ((SELECT id FROM roles WHERE nombre = 'CAJERO'),
                 (SELECT id FROM permisos WHERE codigo = 'VENTA_ANULAR'))
         ON CONFLICT (rol_id, permiso_id) DO NOTHING`
    );
    assert.equal((await contar('CAJERO', 'VENTA_ANULAR')).rows[0].n, 1, 'estado previo: el cajero sí anulaba');

    const sql0029 = fs.readFileSync(
        path.join(__dirname, '..', 'db', 'migrations', '0029_revocar_anular_cajero.sql'),
        'utf8'
    );
    await pool.query(sql0029);
    assert.equal((await contar('CAJERO', 'VENTA_ANULAR')).rows[0].n, 0, '0029 revoca anular al CAJERO');
    assert.ok((await contar('CAJERO', 'VENTA_DEVOLUCION')).rows[0].n >= 1, '0029 concede devoluciones al CAJERO');

    /* Idempotente: volver a ejecutarla no cambia nada. */
    await pool.query(sql0029);
    assert.equal((await contar('CAJERO', 'VENTA_ANULAR')).rows[0].n, 0, 'idempotente');
    assert.equal((await contar('CAJERO', 'VENTA_DEVOLUCION')).rows[0].n, 1, 'idempotente (sin duplicados)');

    /* Fallback en código (si un rol no tiene filas en `rol_permisos`):
       el CAJERO tampoco recibe `VENTA_ANULAR` por defecto. */
    const { DEFAULT_ROLE_PERMISSIONS } = require('../src/services/auth.service');
    assert.ok(DEFAULT_ROLE_PERMISSIONS.CAJERO);
    assert.ok(!DEFAULT_ROLE_PERMISSIONS.CAJERO.includes('VENTA_ANULAR'), 'fallback CAJERO sin anular');
    assert.ok(DEFAULT_ROLE_PERMISSIONS.CAJERO.includes('VENTA_DEVOLUCION'), 'fallback CAJERO con devoluciones');
    assert.ok(DEFAULT_ROLE_PERMISSIONS.CAJERO.includes('VENTA_CREAR'), 'fallback CAJERO sigue vendiendo');
    assert.ok(DEFAULT_ROLE_PERMISSIONS.ADMINISTRADOR.includes('VENTA_ANULAR'));

    /* El middleware de la ruta PATCH /ventas/:id/anular. */
    assert.ok(callMw(soloAdministrador, { usuario: { rol: 'ADMINISTRADOR' } }).nextCalled);
    assert.ok(callMw(soloAdministrador, { usuario: { rol: 'DESARROLLADOR' } }).nextCalled);
    assert.ok(callMw(soloAdministrador, { usuario: { rol: 'DEVELOPER' } }).nextCalled);
    assert.equal(callMw(soloAdministrador, { usuario: { rol: 'CAJERO' } }).res.statusCode, 403);
    assert.equal(callMw(soloAdministrador, { usuario: { rol: 'EDITOR' } }).res.statusCode, 403);

    /* Devoluciones: cualquiera de los dos permisos habilita la ruta. */
    const devolver = requirePermission('VENTA_DEVOLUCION', 'VENTA_ANULAR');
    const ejecutar = (usuario) => new Promise((resolve, reject) => {
        devolver(
            { usuario },
            { status: (s) => ({ json: (body) => resolve({ status: s, body }) }) },
            (err) => (err ? reject(err) : resolve({ status: 200 }))
        );
    });
    assert.equal((await ejecutar({ rol: 'CAJERO', permisos: ['VENTA_DEVOLUCION'] })).status, 200);
    assert.equal((await ejecutar({ rol: 'CAJERO', permisos: ['VENTA_ANULAR'] })).status, 200);
    assert.equal((await ejecutar({ rol: 'CAJERO', permisos: ['VENTA_VER'] })).status, 403);
});
