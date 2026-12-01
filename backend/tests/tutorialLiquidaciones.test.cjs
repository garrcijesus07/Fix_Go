const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calcularTransferencia } = require('../services/tutorialLiquidaciones');

test('transfiere participación menos retenciones reales sin alterar el 55 %', () => {
  assert.equal(calcularTransferencia(5500, 800), 4700);
  assert.equal(calcularTransferencia(5500, 0), 5500);
  for (const [participacion, retencion] of [[0, 0], [100, -1], [100, 100], [100, 101], [1.5, 0]]) {
    assert.throws(() => calcularTransferencia(participacion, retencion));
  }
});
