const test = require('node:test');
const assert = require('node:assert/strict');

const paginacion = require('../src/utils/paginacion');
const toBool = require('../src/utils/toBool');
const requirePermission = require('../src/middlewares/permisoMiddleware');
const { responder } = require('../src/controllers/chat.controller');

test('paginacion: valores por defecto y límites', () => {
  const r = paginacion({});
  assert.equal(r.page, 1);
  assert.ok(r.pageSize >= 1);
  assert.ok(r.offset >= 0);
  const r2 = paginacion({ page: 'abc', pageSize: 'xyz' }, { porDefecto: 10, maximo: 50 });
  assert.equal(r2.page, 1);
  assert.equal(r2.pageSize, 10);
});

test('toBool: estricto', () => {
  assert.equal(toBool(true), true);
  assert.equal(toBool(1), true);
  assert.equal(toBool('true'), true);
  assert.equal(toBool('1'), true);
  assert.equal(toBool('false'), false);
  assert.equal(toBool(undefined), false);
});

test('requirePermission: desarrollador tiene bypass, permisos por OR', async () => {
  const middleware = requirePermission('VENTA_CREAR', 'VENTA_VER');
  const ejecutar = (usuario) => new Promise((resolve, reject) => {
    middleware({ usuario }, { status: (s) => ({ json: (body) => resolve({ status: s, body }) }) }, (err) => err ? reject(err) : resolve({ status: 200 }));
  });

  assert.equal((await ejecutar({ rol: 'DESARROLLADOR', permisos: [] })).status, 200);
  assert.equal((await ejecutar({ rol: 'CAJERO', permisos: ['VENTA_VER'] })).status, 200);
  assert.equal((await ejecutar({ rol: 'CAJERO', permisos: ['USUARIO_VER'] })).status, 403);
  assert.equal((await ejecutar({ rol: 'ADMINISTRADOR', permisos: [] })).status, 403);
});

test('chat: base de conocimientos local', () => {
  assert.match(responder('hola'), /KAJA/);
  assert.match(responder('¿Cómo importo un Excel?'), /Excel/);
  assert.match(responder('cosa desconocida'), /inventario/);
});
