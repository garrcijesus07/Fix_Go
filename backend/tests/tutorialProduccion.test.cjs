const test = require('node:test');
const assert = require('node:assert/strict');
const mp = require('../services/mercadoPagoTutoriales');

test('los cobros reales requieren activación, credenciales, términos y almacenamiento', () => {
  const names = ['NODE_ENV', 'TUTORIAL_PAYMENTS_ENABLED', 'MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET',
    'TUTORIAL_TERMS_VERSION', 'TUTORIAL_STORAGE', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'FIXGO_FRONTEND_ORIGIN', 'FIXGO_API_ORIGIN'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    Object.assign(process.env, { NODE_ENV: 'production', TUTORIAL_PAYMENTS_ENABLED: 'false',
      MP_ACCESS_TOKEN: 'token-falso', MP_WEBHOOK_SECRET: 'secreto-falso', TUTORIAL_TERMS_VERSION: '2026-12-01',
      TUTORIAL_STORAGE: 'r2', R2_ACCOUNT_ID: 'cuenta', R2_BUCKET: 'fixgo', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'clave', FIXGO_FRONTEND_ORIGIN: 'https://fixgo.test', FIXGO_API_ORIGIN: 'https://api.fixgo.test' });
    assert.equal(mp.configurado(), false);
    process.env.TUTORIAL_PAYMENTS_ENABLED = 'true';
    assert.equal(mp.configurado(), true);
    delete process.env.MP_WEBHOOK_SECRET;
    assert.equal(mp.configurado(), false);
    process.env.MP_WEBHOOK_SECRET = 'secreto-falso';
    delete process.env.TUTORIAL_TERMS_VERSION;
    assert.equal(mp.configurado(), false);
    process.env.TUTORIAL_TERMS_VERSION = 'versión-distinta';
    assert.equal(mp.configurado(), false);
    process.env.TUTORIAL_TERMS_VERSION = '2026-12-01';
    delete process.env.R2_SECRET_ACCESS_KEY;
    assert.equal(mp.configurado(), false);
  } finally {
    for (const name of names) previous[name] === undefined ? delete process.env[name] : process.env[name] = previous[name];
  }
});
