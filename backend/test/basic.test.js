const test = require('node:test');
const assert = require('node:assert/strict');

const { LIMITE_FREE } = require('../services/plan.service');

test('plan service expone limite free por defecto', () => {
  assert.equal(typeof LIMITE_FREE, 'number');
  assert.ok(LIMITE_FREE >= 1);
});

test('normalización básica de fechas', () => {
  const date = new Date('2026-11-10T12:00:00Z');
  assert.equal(date.toISOString().slice(0, 10), '2026-11-10');
});

