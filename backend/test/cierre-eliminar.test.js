/* CIERRE DE CAJA — roles + ELIMINACIÓN (admin) + AUDITORÍA.
 * Cajero: hace cierre diario + ve; NO arqueo; NO elimina (ni el suyo).
 * Admin: hace cierre diario + arqueo + elimina cierre/arqueo (hard delete,
 *   cierre_ventas CASCADE, ventas intactas) + auditoría CIERRE_ELIMINADO. */
process.env.USE_PG_MEM = 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, ready } = require('../src/db/pool');
const Cierre = require('../src/models/cierre.model');
const { soloAdmin, puedeCerrarCaja } = require('../src/routes/cierre.routes');

let empresaId;
let cajeroId;
let adminId;

const callMw = (mw, req) => {
    let nextCalled = false;
    const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(b) { this.body = b; return this; } };
    mw(req, res, () => { nextCalled = true; });
    return { nextCalled, res };
};

test('setup', async () => {
    await ready;
    empresaId = (await pool.query("INSERT INTO empresas (nombre, nit) VALUES ('Elim Test','NIT-ELIM-TEST') RETURNING id")).rows[0].id;
    cajeroId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol) VALUES ('cajero','x','Cajero',$1,'CAJERO') RETURNING id", [empresaId])).rows[0].id;
    adminId = (await pool.query("INSERT INTO usuarios (usuario, password, nombre, empresa_id, rol) VALUES ('admin','x','Admin',$1,'ADMINISTRADOR') RETURNING id", [empresaId])).rows[0].id;
    // una venta hoy
    await pool.query(
        `INSERT INTO ventas (empresa_id, usuario_id, numero_factura, caja, metodo_pago, subtotal, iva, total, estado, fecha_creacion)
         VALUES ($1,$2,'F-1','Caja principal','EFECTIVO',100,0,100,'EMITIDA',$3)`,
        [empresaId, cajeroId, `${Cierre.hoyISO()} 10:00:00`]
    );
});

test('roles: CAJERO puede cierre diario, NO arqueo; admin sí; DELETE solo admin', async () => {
    // puedeCerrarCaja
    assert.ok(callMw(puedeCerrarCaja, { usuario: { rol: 'CAJERO' } }).nextCalled);
    assert.ok(callMw(puedeCerrarCaja, { usuario: { rol: 'ADMINISTRADOR' } }).nextCalled);
    assert.ok(callMw(puedeCerrarCaja, { usuario: { rol: 'DESARROLLADOR' } }).nextCalled);
    assert.equal(callMw(puedeCerrarCaja, { usuario: { rol: 'INVENTARIO' } }).res.statusCode, 403);
    assert.equal(callMw(puedeCerrarCaja, { usuario: { rol: 'CAJERO' } }).res.statusCode, 200); // hace cierre diario
    // soloAdmin (arqueo + DELETE)
    assert.ok(callMw(soloAdmin, { usuario: { rol: 'ADMINISTRADOR' } }).nextCalled);
    assert.ok(callMw(soloAdmin, { usuario: { rol: 'DESARROLLADOR' } }).nextCalled);
    assert.ok(callMw(soloAdmin, { usuario: { rol: 'DEVELOPER' } }).nextCalled);
    assert.equal(callMw(soloAdmin, { usuario: { rol: 'CAJERO' } }).res.statusCode, 403); // no arqueo, no eliminar, no propio
});

test('cajero genera cierre diario (usuario cajero); admin puede eliminarlo', async () => {
    const cierre = await Cierre.crear({ empresaId, usuarioId: cajeroId, notas: 'cierre cajero' });
    assert.ok(cierre.id);
    // snapshot discriminado
    const cvAntes = (await pool.query('SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1', [cierre.id])).rows[0].n;
    assert.equal(cvAntes, 1);
    // venta existe
    const ventasAntes = (await pool.query('SELECT COUNT(*)::int AS n FROM ventas WHERE empresa_id=$1', [empresaId])).rows[0].n;

    const res = await Cierre.eliminar({ cierreId: cierre.id, empresaId, usuarioId: adminId, usuarioNombre: 'Admin', usuarioRol: 'ADMINISTRADOR', motivo: 'error' });
    assert.equal(res.eliminado, true);
    // cierres_caja borrado
    const cierreAfter = (await pool.query('SELECT COUNT(*)::int AS n FROM cierres_caja WHERE id=$1', [cierre.id])).rows[0].n;
    assert.equal(cierreAfter, 0);
    // cierre_ventas CASCADE
    const cvAfter = (await pool.query('SELECT COUNT(*)::int AS n FROM cierre_ventas WHERE cierre_id=$1', [cierre.id])).rows[0].n;
    assert.equal(cvAfter, 0);
    // ventas intactas
    const ventasAfter = (await pool.query('SELECT COUNT(*)::int AS n FROM ventas WHERE empresa_id=$1', [empresaId])).rows[0].n;
    assert.equal(ventasAfter, ventasAntes);
    // auditoría de eliminación
    const aud = (await pool.query("SELECT * FROM auditoria WHERE accion='CIERRE_ELIMINADO' AND empresa_id=$1", [empresaId])).rows;
    assert.ok(aud.length >= 1);
    const a = aud[aud.length - 1];
    assert.equal(Number(a.entidad_id), Number(cierre.id));
    assert.equal(a.entidad, 'cierre_caja');
    assert.equal(Number(a.usuario_id), Number(adminId));
    const detalle = typeof a.detalle === 'string' ? JSON.parse(a.detalle) : a.detalle;
    assert.equal(detalle.cierre_id, cierre.id);
    assert.equal(detalle.tipo, 'CIERRE');
    assert.equal(detalle.eliminado_por_rol, 'ADMINISTRADOR');
    assert.equal(detalle.eliminado_por_usuario_id, adminId);
    assert.equal(detalle.motivo, 'error');
    assert.ok(detalle.antes);
    // no eliminar inexistente
    const nope = await Cierre.eliminar({ cierreId: 999999, empresaId, usuarioId: adminId });
    assert.equal(nope.eliminado, false);
});

test('admin puede eliminar ARQUEO', async () => {
    const arq = await Cierre.guardarArqueo({ empresaId, usuarioId: adminId, usuarioNombre: 'Admin', fecha: Cierre.hoyISO(), baseInicial: 0, efectivoContado: null });
    const cierre = (await pool.query("SELECT tipo FROM cierres_caja WHERE id=$1", [arq.id])).rows[0];
    assert.equal(cierre.tipo, 'ARQUEO');
    const res = await Cierre.eliminar({ cierreId: arq.id, empresaId, usuarioId: adminId, usuarioNombre: 'Admin', usuarioRol: 'ADMINISTRADOR' });
    assert.equal(res.eliminado, true);
    const aud = (await pool.query("SELECT * FROM auditoria WHERE accion='CIERRE_ELIMINADO' AND empresa_id=$1", [empresaId])).rows;
    const last = aud[aud.length - 1];
    const detalle = typeof last.detalle === 'string' ? JSON.parse(last.detalle) : last.detalle;
    assert.equal(detalle.tipo, 'ARQUEO');
});
