const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mp = require('../services/mercadoPagoTutoriales');

test('firma del webhook: acepta HMAC correcto y rechaza alteraciones', () => {
  const anterior = process.env.MP_WEBHOOK_SECRET_TEST;
  process.env.MP_WEBHOOK_SECRET_TEST = 'clave-de-prueba-no-real';
  try {
    const dataId = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9'; const requestId = 'req-abc'; const ts = '1764547200';
    const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
    const hash = crypto.createHmac('sha256', process.env.MP_WEBHOOK_SECRET_TEST).update(manifest).digest('hex');
    const firma = `ts=${ts},v1=${hash}`;
    assert.equal(mp.firmaValida({ firma, requestId, dataId }), true);
    assert.equal(mp.firmaValida({ firma, requestId, dataId: 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP8' }), false);
    assert.equal(mp.firmaValida({ firma, requestId: 'otro', dataId }), false);
    assert.equal(mp.firmaValida({ firma: 'ts=1764547200,v1=0', requestId, dataId }), false);
  } finally {
    if (anterior === undefined) delete process.env.MP_WEBHOOK_SECRET_TEST;
    else process.env.MP_WEBHOOK_SECRET_TEST = anterior;
  }
});
