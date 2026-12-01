const test = require('node:test');
const assert = require('node:assert/strict');
const storage = require('../services/tutorialStorage');

test('R2 privado emite enlaces temporales solo con configuración completa', async () => {
  const names = ['NODE_ENV', 'TUTORIAL_STORAGE', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    Object.assign(process.env, { NODE_ENV: 'production', TUTORIAL_STORAGE: 'r2', R2_ACCOUNT_ID: 'cuenta-prueba',
      R2_BUCKET: 'fixgo', R2_ACCESS_KEY_ID: 'clave-falsa', R2_SECRET_ACCESS_KEY: 'secreto-falso' });
    assert.equal(storage.configurado(), true);
    const url = await storage.urlTemporal('123e4567-e89b-42d3-a456-426614174000.mp4');
    const parsed = new URL(url);
    assert.equal(parsed.hostname, 'fixgo.cuenta-prueba.r2.cloudflarestorage.com');
    assert.equal(parsed.searchParams.get('X-Amz-Expires'), '1800');
    assert.match(parsed.pathname, /tutoriales\/123e4567-e89b-42d3-a456-426614174000\.mp4$/);
    await assert.rejects(storage.urlTemporal('../otro.mp4'), /inválido/);
    delete process.env.R2_SECRET_ACCESS_KEY;
    assert.equal(storage.configurado(), false);
  } finally {
    for (const name of names) previous[name] === undefined ? delete process.env[name] : process.env[name] = previous[name];
  }
});
