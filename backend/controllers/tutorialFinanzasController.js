const db = require('../config/db');
const mp = require('../services/mercadoPagoTutoriales');
const { calcularReparto } = require('../services/tutorialComisiones');
const { calcularTransferencia } = require('../services/tutorialLiquidaciones');
const { centavos, procesarOrden } = require('../services/tutorialOrdenes');

const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const entero = (valor) => Number.isSafeInteger(valor) && valor >= 0;
const campo = (valor, max) => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= max ? valor.trim() : null;
const fallo = (res, error) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error('Finanzas de tutoriales:', error.code || error.name || 'Error');
  return res.status(500).json({ mensaje: 'No fue posible registrar la operación' });
};

async function saldoCreador(conexion, creadorId) {
  const [[ventas]] = await conexion.query(
    "SELECT COALESCE(SUM(i.creador_centavos),0) AS total FROM tutorial_intentos_pago i INNER JOIN tutorial_compras c ON c.id = i.compra_id INNER JOIN tutoriales v ON v.id = c.tutorial_id WHERE v.creador_id = ? AND i.estado = 'aprobado' AND i.creador_centavos IS NOT NULL",
    [creadorId]
  );
  const [[liquidaciones]] = await conexion.query(
    'SELECT COALESCE(SUM(participacion_centavos),0) AS participacion, COALESCE(SUM(retencion_centavos),0) AS retencion, COALESCE(SUM(importe_centavos),0) AS transferido FROM tutorial_liquidaciones WHERE creador_id = ?', [creadorId]
  );
  return { ganado_centavos: Number(ventas.total), liquidado_centavos: Number(liquidaciones.transferido),
    retenido_centavos: Number(liquidaciones.retencion),
    disponible_centavos: Number(ventas.total) - Number(liquidaciones.participacion) };
}

exports.misIngresos = async (req, res) => {
  try {
    const saldo = await saldoCreador(db.promise(), req.usuario.id);
    const [ventas] = await db.promise().query(
      "SELECT i.id, c.tutorial_id, v.titulo, i.estado, i.precio_centavos, i.tarifa_proveedor_centavos, i.neto_centavos, i.creador_centavos, i.updated_at FROM tutorial_intentos_pago i INNER JOIN tutorial_compras c ON c.id = i.compra_id INNER JOIN tutoriales v ON v.id = c.tutorial_id WHERE v.creador_id = ? AND i.estado IN ('aprobado','reembolsado','contracargo') ORDER BY i.updated_at DESC LIMIT 100",
      [req.usuario.id]
    );
    const [liquidaciones] = await db.promise().query(
      'SELECT id, participacion_centavos, retencion_centavos, importe_centavos, referencia_transferencia, fecha_transferencia, created_at FROM tutorial_liquidaciones WHERE creador_id = ? ORDER BY id DESC LIMIT 100',
      [req.usuario.id]
    );
    return res.json({ ...saldo, ventas, liquidaciones });
  } catch (error) { return fallo(res, error); }
};

exports.resumenAdmin = async (_req, res) => {
  try {
    const [creadores] = await db.promise().query(
      "SELECT v.creador_id, u.nombre, COUNT(*) AS ventas, COALESCE(SUM(CASE WHEN i.estado = 'aprobado' THEN i.creador_centavos ELSE 0 END),0) AS ganado_centavos, SUM(CASE WHEN i.estado = 'aprobado' AND i.creador_centavos IS NULL THEN 1 ELSE 0 END) AS sin_conciliar FROM tutorial_intentos_pago i INNER JOIN tutorial_compras c ON c.id = i.compra_id INNER JOIN tutoriales v ON v.id = c.tutorial_id INNER JOIN usuarios u ON u.id = v.creador_id WHERE i.estado IN ('aprobado','reembolsado','contracargo') GROUP BY v.creador_id, u.nombre ORDER BY v.creador_id"
    );
    const [pagos] = await db.promise().query('SELECT creador_id, SUM(participacion_centavos) AS participacion, SUM(retencion_centavos) AS retencion, SUM(importe_centavos) AS transferido FROM tutorial_liquidaciones GROUP BY creador_id');
    const porCreador = new Map(pagos.map(p => [Number(p.creador_id), p]));
    const [sinConciliar] = await db.promise().query(
      "SELECT i.id, i.orden_id, i.pago_id, i.precio_centavos, v.titulo, v.creador_id FROM tutorial_intentos_pago i INNER JOIN tutorial_compras c ON c.id = i.compra_id INNER JOIN tutoriales v ON v.id = c.tutorial_id WHERE i.estado = 'aprobado' AND i.neto_centavos IS NULL ORDER BY i.id DESC LIMIT 100"
    );
    return res.json({ sin_conciliar: sinConciliar, creadores: creadores.map(c => ({ ...c, ganado_centavos: Number(c.ganado_centavos),
      liquidado_centavos: Number(porCreador.get(Number(c.creador_id))?.transferido || 0),
      retenido_centavos: Number(porCreador.get(Number(c.creador_id))?.retencion || 0),
      disponible_centavos: Number(c.ganado_centavos) - Number(porCreador.get(Number(c.creador_id))?.participacion || 0) })) });
  } catch (error) { return fallo(res, error); }
};

// Los importes provienen de una línea SETTLEMENT del reporte oficial de Mercado Pago.
// Se verifica la order en línea antes de asentarlos; nunca se calcula una tarifa estimada.
exports.conciliar = async (req, res) => {
  const ordenId = campo(req.body?.orden_id, 128);
  const movimientoId = campo(req.body?.movimiento_id, 100);
  const reporteId = campo(req.body?.reporte_id, 150);
  const bruto = req.body?.bruto_centavos;
  const tarifa = req.body?.tarifa_centavos;
  const neto = req.body?.neto_centavos;
  if (!ordenId || !movimientoId || !reporteId || !entero(bruto) || !entero(tarifa) || !entero(neto)
    || bruto === 0 || tarifa >= bruto || bruto - tarifa !== neto)
    return res.status(400).json({ mensaje: 'Datos del reporte de liquidación inválidos' });
  try {
    const orden = await mp.obtenerOrden(ordenId);
    if (String(orden.id) !== ordenId || orden.status !== 'processed' || orden.status_detail !== 'accredited'
      || centavos(orden.total_paid_amount) !== bruto) throw errorHttp(409, 'La order no está acreditada por el importe indicado');
    await procesarOrden(orden);
    const conexion = await db.promise().getConnection();
    try {
      await conexion.beginTransaction();
      const [intentos] = await conexion.query('SELECT * FROM tutorial_intentos_pago WHERE orden_id = ? FOR UPDATE', [ordenId]);
      const intento = intentos[0];
      if (!intento || intento.estado !== 'aprobado' || Number(intento.precio_centavos) !== bruto)
        throw errorHttp(409, 'Intento de pago no acreditado');
      const [compras] = await conexion.query('SELECT * FROM tutorial_compras WHERE id = ? FOR UPDATE', [intento.compra_id]);
      const compra = compras[0];
      if (!compra || compra.estado !== 'aprobado' || String(compra.orden_id) !== ordenId
        || String(compra.pago_id) !== String(intento.pago_id)) throw errorHttp(409, 'Compra no acreditada');
      const [anteriores] = await conexion.query('SELECT movimiento_id FROM tutorial_conciliaciones WHERE intento_id = ?', [intento.id]);
      if (anteriores.length) {
        if (anteriores[0].movimiento_id !== movimientoId || Number(compra.neto_centavos) !== neto)
          throw errorHttp(409, 'La venta ya fue conciliada con otros datos');
        await conexion.commit();
        return res.json({ mensaje: 'Venta ya conciliada', compra_id: compra.id });
      }
      const reparto = calcularReparto(bruto, tarifa);
      await conexion.query('INSERT INTO tutorial_conciliaciones (intento_id, movimiento_id, reporte_id, registrado_por) VALUES (?, ?, ?, ?)',
        [intento.id, movimientoId, reporteId, req.usuario.id]);
      const importes = [tarifa, neto, reparto.creadorCentavos, reparto.fixgoCentavos];
      await conexion.query('UPDATE tutorial_intentos_pago SET tarifa_proveedor_centavos = ?, neto_centavos = ?, creador_centavos = ?, fixgo_centavos = ? WHERE id = ?', [...importes, intento.id]);
      await conexion.query('UPDATE tutorial_compras SET tarifa_proveedor_centavos = ?, neto_centavos = ?, creador_centavos = ?, fixgo_centavos = ? WHERE id = ?', [...importes, compra.id]);
      await conexion.commit();
      return res.json({ mensaje: 'Venta conciliada', compra_id: compra.id, creador_centavos: reparto.creadorCentavos,
        fixgo_centavos: reparto.fixgoCentavos });
    } catch (error) { await conexion.rollback().catch(() => {}); throw error; }
    finally { conexion.release(); }
  } catch (error) { return fallo(res, error); }
};

// Registro posterior a la transferencia. El comprobante y referencia son obligatorios.
exports.registrarLiquidacion = async (req, res) => {
  const creadorId = req.body?.creador_id;
  const participacion = req.body?.participacion_centavos;
  const retencion = req.body?.retencion_centavos;
  const importe = req.body?.importe_centavos;
  const referencia = campo(req.body?.referencia_transferencia, 120);
  const comprobante = campo(req.body?.comprobante, 500);
  const comprobanteFiscal = campo(req.body?.comprobante_fiscal, 500);
  const fecha = req.body?.fecha_transferencia;
  let importeCalculado;
  try { importeCalculado = calcularTransferencia(participacion, retencion); }
  catch { return res.status(400).json({ mensaje: 'Participación y retención inválidas' }); }
  if (!Number.isSafeInteger(creadorId) || creadorId < 1 || importe !== importeCalculado
    || !referencia || !comprobante || (retencion > 0 && !comprobanteFiscal)
    || !/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')))
    return res.status(400).json({ mensaje: 'Indica participación, retención, importe transferido, fecha y comprobantes válidos' });
  const conexion = await db.promise().getConnection().catch(() => null);
  if (!conexion) return res.status(503).json({ mensaje: 'Base de datos no disponible' });
  try {
    await conexion.beginTransaction();
    const [creadores] = await conexion.query("SELECT id FROM usuarios WHERE id = ? AND rol IN ('taller','mecanico') FOR UPDATE", [creadorId]);
    if (!creadores.length) throw errorHttp(404, 'Creador no encontrado');
    const saldo = await saldoCreador(conexion, creadorId);
    if (participacion > saldo.disponible_centavos) throw errorHttp(409, 'La participación excede el saldo conciliado disponible');
    const [resultado] = await conexion.query('INSERT INTO tutorial_liquidaciones (creador_id, participacion_centavos, retencion_centavos, importe_centavos, referencia_transferencia, comprobante, comprobante_fiscal, registrado_por, fecha_transferencia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [creadorId, participacion, retencion, importe, referencia, comprobante, comprobanteFiscal, req.usuario.id, fecha]);
    await conexion.commit();
    return res.status(201).json({ id: resultado.insertId, disponible_centavos: saldo.disponible_centavos - participacion });
  } catch (error) { await conexion.rollback().catch(() => {}); return fallo(res, error); }
  finally { conexion.release(); }
};
