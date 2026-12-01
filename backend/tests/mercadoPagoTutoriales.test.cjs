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


test('la pausa de ventas mantiene consulta de órdenes y webhook para reembolsos', async () => {
  const keys = ['NODE_ENV', 'MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET', 'TUTORIAL_PAYMENTS_ENABLED'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const fetchAnterior = global.fetch;
  try {
    process.env.NODE_ENV = 'production';
    process.env.MP_ACCESS_TOKEN = 'token-simulado';
    process.env.MP_WEBHOOK_SECRET = 'secreto-simulado';
    process.env.TUTORIAL_PAYMENTS_ENABLED = 'false';
    assert.equal(mp.configurado(), false);
    assert.equal(mp.webhookConfigurado(), true);
    let consultada = false;
    global.fetch = async (url, options) => {
      consultada = true;
      assert.equal(url, 'https://api.mercadopago.com/v1/orders/ORD1234567890');
      assert.equal(options.headers.Authorization, 'Bearer token-simulado');
      return { ok: true, json: async () => ({ id: 'ORD1234567890' }) };
    };
    assert.deepEqual(await mp.obtenerOrden('ORD1234567890'), { id: 'ORD1234567890' });
    assert.equal(consultada, true);
  } finally {
    global.fetch = fetchAnterior;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
