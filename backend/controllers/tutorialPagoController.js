const db = require('../config/db');
const mp = require('../services/mercadoPagoTutoriales');
const { procesarOrden } = require('../services/tutorialOrdenes');

const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const responderError = (res, error) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error('Error de pago de tutorial:', error.code || error.name || 'Error');
  return res.status(500).json({ mensaje: 'No fue posible procesar el pago del tutorial' });
};
exports.configuracion = (_req, res) => res.json({ compras_habilitadas: mp.configurado(),
  version_terminos: process.env.NODE_ENV === 'production' ? process.env.TUTORIAL_TERMS_VERSION || null : 'prueba-1',
  entorno: process.env.NODE_ENV === 'production' ? 'produccion' : 'prueba' });

exports.iniciar = async (req, res) => {
  if (!mp.configurado()) return res.status(503).json({ mensaje: 'Los pagos de tutoriales aún no están configurados' });
  const tutorialId = Number(req.params.id);
  if (!Number.isSafeInteger(tutorialId) || tutorialId <= 0) return res.status(400).json({ mensaje: 'Tutorial inválido' });
  const origen = process.env.FIXGO_FRONTEND_ORIGIN;
  if (!/^https:\/\//.test(origen || '')) return res.status(503).json({ mensaje: 'Falta configurar el retorno HTTPS de FixGo' });
  let intentoId; let compraId; let video;
  const conexion = await db.promise().getConnection().catch(error => { console.error(error.code); return null; });
  if (!conexion) return res.status(503).json({ mensaje: 'Base de datos no disponible' });
  try {
    await conexion.beginTransaction();
    const [videos] = await conexion.query(
      "SELECT v.id, v.titulo, v.precio_centavos, v.creador_id FROM tutoriales v INNER JOIN usuarios u ON u.id = v.creador_id INNER JOIN talleres t ON t.id = v.taller_id WHERE v.id = ? AND v.acceso = 'pago' AND v.estado = 'publicado' AND u.activo = 1 AND t.activo = 1 FOR UPDATE",
      [tutorialId]
    );
    video = videos[0];
    if (!video || !Number.isSafeInteger(Number(video.precio_centavos)) || !video.precio_centavos) throw errorHttp(404, 'Tutorial de pago no disponible');
    if (Number(video.creador_id) === req.usuario.id) throw errorHttp(409, 'Ya eres el creador de este tutorial');
    const [compradores] = await conexion.query('SELECT correo FROM usuarios WHERE id = ? AND activo = 1', [req.usuario.id]);
    if (!compradores.length) throw errorHttp(401, 'Comprador no disponible');
    video.correoComprador = compradores[0].correo;
    const [compras] = await conexion.query('SELECT id, estado FROM tutorial_compras WHERE tutorial_id = ? AND comprador_id = ? FOR UPDATE', [tutorialId, req.usuario.id]);
    if (compras.length) {
      compraId = compras[0].id;
      if (compras[0].estado === 'aprobado') throw errorHttp(409, 'Ya tienes acceso permanente a este video');
      const [vigentes] = await conexion.query("SELECT id, estado, checkout_url FROM tutorial_intentos_pago WHERE compra_id = ? AND estado IN ('creando','pendiente') ORDER BY id DESC LIMIT 1 FOR UPDATE", [compraId]);
      if (vigentes.length) {
        await conexion.commit();
        if (vigentes[0].checkout_url) return res.json({ checkout_url: vigentes[0].checkout_url });
        return res.status(409).json({ mensaje: 'Ya se está preparando el pago; inténtalo en unos segundos' });
      }
      await conexion.query("UPDATE tutorial_compras SET estado = 'pendiente', precio_centavos = ?, orden_id = NULL, pago_id = NULL, tarifa_proveedor_centavos = NULL, neto_centavos = NULL, creador_centavos = NULL, fixgo_centavos = NULL WHERE id = ?", [video.precio_centavos, compraId]);
    } else {
      const [nueva] = await conexion.query('INSERT INTO tutorial_compras (tutorial_id, comprador_id, precio_centavos) VALUES (?, ?, ?)', [tutorialId, req.usuario.id, video.precio_centavos]);
      compraId = nueva.insertId;
    }
    const [nuevoIntento] = await conexion.query('INSERT INTO tutorial_intentos_pago (compra_id, precio_centavos) VALUES (?, ?)', [compraId, video.precio_centavos]);
    intentoId = nuevoIntento.insertId;
    await conexion.commit();
  } catch (error) {
    await conexion.rollback().catch(() => {});
    return responderError(res, error);
  } finally { conexion.release(); }

  try {
    const ruta = req.usuario.rol === 'taller' ? '/taller/tutoriales' : '/mecanico/tutoriales';
    const retorno = `${origen.replace(/\/$/, '')}${ruta}?compra=${compraId}`;
    const orden = await mp.crearOrden({ intentoId, tutorialId, titulo: video.titulo,
      precioCentavos: Number(video.precio_centavos), correoComprador: video.correoComprador, retorno });
    await db.promise().query("UPDATE tutorial_intentos_pago SET estado = 'pendiente', orden_id = ?, checkout_url = ? WHERE id = ? AND estado = 'creando'", [orden.id, orden.url, intentoId]);
    await db.promise().query('UPDATE tutorial_compras SET orden_id = ? WHERE id = ?', [orden.id, compraId]);
    return res.json({ checkout_url: orden.url });
  } catch (error) {
    await db.promise().query("UPDATE tutorial_intentos_pago SET estado = 'rechazado' WHERE id = ? AND estado = 'creando'", [intentoId]).catch(() => {});
    return responderError(res, error);
  }
};

exports.misCompras = async (req, res) => {
  try {
    const [compras] = await db.promise().query(
      "SELECT c.id, c.tutorial_id, c.estado, c.precio_centavos, c.updated_at, v.titulo FROM tutorial_compras c INNER JOIN tutoriales v ON v.id = c.tutorial_id WHERE c.comprador_id = ? ORDER BY c.updated_at DESC LIMIT 100",
      [req.usuario.id]
    );
    res.json({ compras });
  } catch (error) { responderError(res, error); }
};

exports.reconciliar = async (req, res) => {
  try {
    const [pendientes] = await db.promise().query(
      "SELECT i.orden_id FROM tutorial_intentos_pago i INNER JOIN tutorial_compras c ON c.id = i.compra_id WHERE c.comprador_id = ? AND c.estado IN ('pendiente','aprobado') AND i.estado IN ('pendiente','aprobado') AND i.orden_id = c.orden_id ORDER BY i.id DESC LIMIT 5",
      [req.usuario.id]
    );
    for (const intento of pendientes) {
      const orden = await mp.obtenerOrden(intento.orden_id);
      if (String(orden.id) !== String(intento.orden_id)) throw errorHttp(409, 'Order no corresponde al intento');
      await procesarOrden(orden);
    }
    return res.json({ revisadas: pendientes.length });
  } catch (error) { return responderError(res, error); }
};

exports.webhook = async (req, res) => {
  if (!mp.webhookConfigurado()) return res.sendStatus(503);
  if (Boolean(req.body?.live_mode) !== (process.env.NODE_ENV === 'production')) return res.sendStatus(400);
  const orderId = req.query['data.id'];
  if (req.body?.type !== 'order' || req.query.type !== 'order' || String(req.body?.data?.id) !== String(orderId)) return res.sendStatus(400);
  if (!mp.firmaValida({ firma: req.headers['x-signature'], requestId: req.headers['x-request-id'], dataId: orderId })) return res.sendStatus(401);
  try {
    const orden = await mp.obtenerOrden(orderId);
    if (String(orden.id) !== String(orderId)) throw errorHttp(409, 'Order no coincide con la notificación');
    await procesarOrden(orden);
    return res.sendStatus(200);
  } catch (error) { return responderError(res, error); }
};
// Respaldo operativo cuando la entrega automática del webhook falla.
exports.revisarOrdenAdmin = async (req, res) => {
  const ordenId = String(req.body?.orden_id || '');
  if (!/^ORD[A-Z0-9]{10,77}$/.test(ordenId)) return res.status(400).json({ mensaje: 'Order inválida' });
  try {
    const orden = await mp.obtenerOrden(ordenId);
    if (String(orden.id) !== ordenId) throw errorHttp(409, 'Order no coincide');
    const resultado = await procesarOrden(orden);
    return res.json(resultado);
  } catch (error) { return responderError(res, error); }
};
