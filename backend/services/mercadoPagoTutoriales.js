const crypto = require('node:crypto');
const storage = require('./tutorialStorage');

const VERSION_ACUERDO_TUTORIALES = '2026-12-01';
const esProduccion = () => process.env.NODE_ENV === 'production';
const token = () => esProduccion() ? process.env.MP_ACCESS_TOKEN : process.env.MP_ACCESS_TOKEN_TEST;
const secretoWebhook = () => esProduccion() ? process.env.MP_WEBHOOK_SECRET : process.env.MP_WEBHOOK_SECRET_TEST;
const webhookConfigurado = () => Boolean(token() && secretoWebhook());
const configurado = () => Boolean((!esProduccion() || process.env.TUTORIAL_PAYMENTS_ENABLED === 'true')
  && webhookConfigurado() && /^https:\/\//.test(process.env.FIXGO_FRONTEND_ORIGIN || '')
  && /^https:\/\//.test(process.env.FIXGO_API_ORIGIN || '')
  && (!esProduccion() || (process.env.TUTORIAL_TERMS_VERSION === VERSION_ACUERDO_TUTORIALES && storage.esR2() && storage.configurado())));

async function solicitud(ruta, opciones = {}) {
  if (opciones.method === 'POST' ? !configurado() : !token()) throw Object.assign(new Error('Cobros de tutoriales no configurados'), { status: 503 });
  const respuesta = await fetch(`https://api.mercadopago.com${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', ...opciones.headers },
    signal: AbortSignal.timeout(15000)
  });
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    console.error('Mercado Pago Orders respondió:', respuesta.status, datos?.code || datos?.error || 'Error');
    throw Object.assign(new Error('Mercado Pago no pudo procesar la solicitud'), { status: 502 });
  }
  return datos;
}

function claveIdempotencia(intentoId) {
  const bytes = crypto.createHash('sha256').update(`fixgo-tutorial-order-${intentoId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function crearOrden({ intentoId, tutorialId, titulo, precioCentavos, correoComprador, retorno }) {
  const importe = (precioCentavos / 100).toFixed(2);
  const datos = await solicitud('/v1/orders', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': claveIdempotencia(intentoId) },
    body: JSON.stringify({
      type: 'online', processing_mode: 'manual', total_amount: importe,
      external_reference: `fixgo-tutorial-${intentoId}`,
      payer: { email: correoComprador },
      items: [{ external_code: String(tutorialId), title: titulo, unit_price: importe, quantity: 1 }],
      config: { online: { success_url: retorno, pending_url: retorno, failure_url: retorno, auto_return: 'approved' } }
    })
  });
  if (!(esProduccion() ? /^ORD(?!TST)[A-Z0-9]+$/ : /^ORDTST[A-Z0-9]+$/).test(String(datos.id || '')) || typeof datos.checkout_url !== 'string'
    || !datos.checkout_url.startsWith('https://') || datos.currency !== 'MXN'
    || datos.external_reference !== `fixgo-tutorial-${intentoId}`) throw new Error('Order incompleta o de otro entorno');
  return { id: datos.id, url: datos.checkout_url };
}

const obtenerOrden = (id) => solicitud(`/v1/orders/${encodeURIComponent(id)}`);

function firmaValida({ firma, requestId, dataId }) {
  const secreto = secretoWebhook();
  if (!secreto || !requestId || !/^ORD[A-Z0-9]{10,77}$/i.test(String(dataId || ''))) return false;
  const partes = Object.fromEntries(String(firma || '').split(',').map(parte => parte.trim().split('=')));
  if (!/^\d{10,13}$/.test(partes.ts || '') || !/^[a-f0-9]{64}$/i.test(partes.v1 || '')) return false;
  const manifiesto = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${partes.ts};`;
  const esperado = crypto.createHmac('sha256', secreto).update(manifiesto).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(esperado, 'hex'), Buffer.from(partes.v1, 'hex'));
}

module.exports = { configurado, webhookConfigurado, crearOrden, obtenerOrden, firmaValida };
