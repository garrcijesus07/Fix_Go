const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calcularReparto } = require('../services/tutorialComisiones');

test('reparte el neto real 55/45 sin perder centavos', () => {
  assert.deepEqual(calcularReparto(10000, 400), { netoCentavos: 9600, creadorCentavos: 5280, fixgoCentavos: 4320 });
  const centavo = calcularReparto(101, 0);
  assert.equal(centavo.creadorCentavos + centavo.fixgoCentavos, 101);
  assert.equal(centavo.creadorCentavos, 56);
});

test('rechaza tarifas incompatibles con la venta', () => {
  assert.throws(() => calcularReparto(100, 100), RangeError);
  assert.throws(() => calcularReparto(100, -1), RangeError);
  assert.throws(() => calcularReparto(100.1, 1), RangeError);
});
