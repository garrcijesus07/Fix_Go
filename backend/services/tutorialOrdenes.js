const db = require('../config/db');

const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const centavos = (importe) => {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(importe ?? ''))) return null;
  const [pesos, fraccion = ''] = String(importe).split('.');
  const valor = Number(pesos) * 100 + Number(fraccion.padEnd(2, '0'));
  return Number.isSafeInteger(valor) ? valor : null;
};

async function procesarOrden(orden) {
  const idEsperado = process.env.NODE_ENV === 'production' ? /^ORD(?!TST)[A-Z0-9]+$/ : /^ORDTST[A-Z0-9]+$/;
  if (!idEsperado.test(String(orden.id || '')) || orden.currency !== 'MXN'
    || orden.type !== 'online' || orden.processing_mode !== 'manual') throw errorHttp(400, 'Order no coincide con el entorno configurado');
  const match = /^fixgo-tutorial-(\d+)$/.exec(String(orden.external_reference || ''));
  if (!match) return { ajena: true };
  const intentoId = Number(match[1]);
  if (!Number.isSafeInteger(intentoId) || intentoId < 1) throw errorHttp(400, 'Referencia inválida');
  const [referencias] = await db.promise().query('SELECT compra_id FROM tutorial_intentos_pago WHERE id = ?', [intentoId]);
  if (!referencias.length) throw errorHttp(404, 'Intento no encontrado');
  const conexion = await db.promise().getConnection();
  try {
    await conexion.beginTransaction();
    const [compras] = await conexion.query('SELECT * FROM tutorial_compras WHERE id = ? FOR UPDATE', [referencias[0].compra_id]);
    const [intentos] = await conexion.query('SELECT * FROM tutorial_intentos_pago WHERE id = ? FOR UPDATE', [intentoId]);
    const compra = compras[0]; const intento = intentos[0];
    if (!compra || !intento || Number(intento.compra_id) !== Number(compra.id)
      || String(intento.orden_id) !== String(orden.id)
      || centavos(orden.total_amount) !== Number(intento.precio_centavos)) throw errorHttp(409, 'Order no corresponde al intento');
    if (orden.status === 'processed' && orden.status_detail === 'accredited') {
      if (String(compra.orden_id) !== String(orden.id)) throw errorHttp(409, 'La order no es el intento vigente de esta compra');
      const pagos = orden.transactions?.payments || [];
      const aprobados = pagos.filter(p => p.status === 'processed' && p.status_detail === 'accredited');
      if (centavos(orden.total_paid_amount) !== Number(intento.precio_centavos) || aprobados.length !== 1
        || centavos(aprobados[0].amount) !== Number(intento.precio_centavos)
        || !/^PAY[A-Z0-9]+$/.test(String(aprobados[0].id || ''))) throw errorHttp(409, 'Pago de order no conciliado');
      const pagoId = String(aprobados[0].id);
      if (intento.pago_id && String(intento.pago_id) !== pagoId) throw errorHttp(409, 'Intento asociado a otro pago');
      if (compra.estado === 'aprobado' && String(compra.pago_id) !== pagoId) throw errorHttp(409, 'Compra ya aprobada con otro pago');
      await conexion.query("UPDATE tutorial_intentos_pago SET estado = 'aprobado', pago_id = ? WHERE id = ?", [pagoId, intentoId]);
      await conexion.query("UPDATE tutorial_compras SET estado = 'aprobado', pago_id = ? WHERE id = ?", [pagoId, compra.id]);
    } else if (orden.status === 'refunded' || orden.status === 'charged_back'
      || (orden.status === 'processed' && orden.status_detail === 'partially_refunded')) {
      const estado = orden.status === 'charged_back' ? 'contracargo' : 'reembolsado';
      await conexion.query('UPDATE tutorial_intentos_pago SET estado = ? WHERE id = ?', [estado, intentoId]);
      if (String(compra.orden_id) === String(orden.id)) await conexion.query('UPDATE tutorial_compras SET estado = ? WHERE id = ?', [estado, compra.id]);
    } else if (['failed', 'canceled'].includes(orden.status)) {
      await conexion.query("UPDATE tutorial_intentos_pago SET estado = 'rechazado' WHERE id = ? AND estado <> 'aprobado'", [intentoId]);
    }
    await conexion.commit();
    return { estado: orden.status };
  } catch (error) { await conexion.rollback().catch(() => {}); throw error; }
  finally { conexion.release(); }
}

module.exports = { procesarOrden, centavos };
