const fs = require('node:fs');
const path = require('node:path');
const db = require('../config/db');
const { directorio } = require('../middleware/tutorialVideoMiddleware');
const mp = require('../services/mercadoPagoTutoriales');
const storage = require('../services/tutorialStorage');

const idValido = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0;
const texto = (value, max) => typeof value === 'string' && value.trim() && Array.from(value.trim()).length <= max ? value.trim() : null;
const fallo = (res, error) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error('Error en tutoriales:', error.code || error.name || 'Error');
  return res.status(error.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ mensaje: error.code === 'ER_NO_SUCH_TABLE' ? 'Falta aplicar la migración de tutoriales' : 'No fue posible completar la operación' });
};
const afiliacion = async (usuario) => {
  const sql = usuario.rol === 'taller'
    ? 'SELECT t.id FROM talleres t WHERE t.usuario_id = ? AND t.activo = 1 LIMIT 1'
    : 'SELECT t.id FROM mecanicos_taller mt INNER JOIN talleres t ON t.id = mt.taller_id WHERE mt.mecanico_id = ? AND t.activo = 1 LIMIT 1';
  const [rows] = await db.promise().query(sql, [usuario.id]);
  return rows[0]?.id || null;
};
const base = `SELECT v.id, v.creador_id, v.taller_id, v.titulo, v.descripcion, v.categoria, v.acceso, v.estado, v.precio_centavos, v.acepto_autorizacion, v.created_at, u.nombre AS creador, t.nombre AS taller,
 (SELECT COUNT(*) FROM tutorial_compras c WHERE c.tutorial_id = v.id AND c.comprador_id = ? AND c.estado = 'aprobado') AS comprado
 FROM tutoriales v INNER JOIN usuarios u ON u.id = v.creador_id INNER JOIN talleres t ON t.id = v.taller_id`;

exports.listar = async (req, res) => {
  try {
    const [tutoriales] = await db.promise().query(`${base} WHERE v.estado = 'publicado' AND u.activo = 1 AND t.activo = 1 ORDER BY v.created_at DESC LIMIT 100`, [req.usuario.id]);
    res.json({ tutoriales });
  } catch (error) { fallo(res, error); }
};
exports.listarPropios = async (req, res) => {
  try {
    const [tutoriales] = await db.promise().query(`${base} WHERE v.creador_id = ? ORDER BY v.created_at DESC LIMIT 100`, [req.usuario.id, req.usuario.id]);
    res.json({ tutoriales });
  } catch (error) { fallo(res, error); }
};
exports.crear = async (req, res) => {
  const limpiar = () => req.file && fs.promises.unlink(req.file.path).catch(() => {});
  try {
    const titulo = texto(req.body.titulo, 150);
    const descripcion = texto(req.body.descripcion, 2000);
    const categoria = texto(req.body.categoria, 80);
    const acceso = req.body.acceso;
    const precioCentavos = acceso === 'pago' ? Number(req.body.precio_centavos) : null;
    if (!titulo || !descripcion || !categoria || !['gratuito', 'pago'].includes(acceso) || req.body.autorizacion !== 'true'
      || (acceso === 'pago' && (!Number.isSafeInteger(precioCentavos) || precioCentavos < 100 || precioCentavos > 1000000))) {
      await limpiar();
      return res.status(400).json({ mensaje: 'Completa los campos, acepta la autorización y fija un precio de $1 a $10,000 MXN para videos de pago' });
    }
    const tallerId = await afiliacion(req.usuario);
    if (!tallerId) { await limpiar(); return res.status(403).json({ mensaje: 'Necesitas un taller activo o una afiliación vigente' }); }
    const estado = acceso === 'gratuito' ? 'publicado' : 'borrador';
    if (storage.esR2()) {
      const [[uso]] = await db.promise().query('SELECT COALESCE(SUM(bytes), 0) AS total FROM tutoriales');
      if (Number(uso.total) + req.file.size > 8 * 1024 * 1024 * 1024) {
        await limpiar(); return res.status(507).json({ mensaje: 'Capacidad gratuita de videos alcanzada; contacta a FixGo' });
      }
    }
    await storage.guardar(req.file);
    const [result] = await db.promise().query(
      'INSERT INTO tutoriales (creador_id, taller_id, titulo, descripcion, categoria, acceso, precio_centavos, estado, archivo, mime, bytes, acepto_autorizacion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
      [req.usuario.id, tallerId, titulo, descripcion, categoria, acceso, precioCentavos, estado, req.file.filename, req.file.mimetype, req.file.size]
    );
    return res.status(201).json({ id: result.insertId, estado, mensaje: estado === 'borrador' ? 'Video de pago guardado como borrador hasta habilitar cobros y acuerdo comercial' : 'Tutorial publicado' });
  } catch (error) { await limpiar();
    if (req.file && storage.esR2()) await storage.eliminar(req.file.filename, directorio).catch(() => {});
    return fallo(res, error); }
};
exports.actualizar = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido' });
  const titulo = texto(req.body.titulo, 150);
  const descripcion = texto(req.body.descripcion, 2000);
  const categoria = texto(req.body.categoria, 80);
  if (!titulo || !descripcion || !categoria) return res.status(400).json({ mensaje: 'Completa los campos del tutorial' });
  try {
    const [result] = await db.promise().query('UPDATE tutoriales SET titulo = ?, descripcion = ?, categoria = ? WHERE id = ? AND creador_id = ?', [titulo, descripcion, categoria, Number(req.params.id), req.usuario.id]);
    return res.status(result.affectedRows ? 200 : 404).json({ mensaje: result.affectedRows ? 'Tutorial actualizado' : 'Tutorial no encontrado' });
  } catch (error) { return fallo(res, error); }
};
exports.eliminar = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido' });
  try {
    const [rows] = await db.promise().query('SELECT archivo FROM tutoriales WHERE id = ? AND creador_id = ?', [Number(req.params.id), req.usuario.id]);
    if (!rows.length) return res.status(404).json({ mensaje: 'Tutorial no encontrado' });
    const [[compras]] = await db.promise().query('SELECT COUNT(*) AS total FROM tutorial_compras WHERE tutorial_id = ?', [Number(req.params.id)]);
    if (Number(compras.total) > 0) return res.status(409).json({ mensaje: 'El video tiene una orden iniciada o una compra registrada. Puedes mantenerlo retirado para impedir nuevas ventas.' });
    await db.promise().query('DELETE FROM tutoriales WHERE id = ? AND creador_id = ?', [Number(req.params.id), req.usuario.id]);
    await storage.eliminar(rows[0].archivo, directorio).catch((error) => console.error('No se pudo borrar el archivo del tutorial:', error.code));
    return res.json({ mensaje: 'Tutorial eliminado' });
  } catch (error) { return fallo(res, error); }
};
exports.retirar = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido' });
  try {
    const [result] = await db.promise().query("UPDATE tutoriales SET estado = 'retirado' WHERE id = ? AND creador_id = ? AND estado = 'publicado'", [Number(req.params.id), req.usuario.id]);
    return res.status(result.affectedRows ? 200 : 404).json({ mensaje: result.affectedRows ? 'Tutorial retirado de nuevas ventas' : 'Tutorial publicado no encontrado' });
  } catch (error) { return fallo(res, error); }
};
exports.publicarPago = async (req, res) => {
  if (!mp.configurado()) return res.status(503).json({ mensaje: 'Configura el almacenamiento, los términos y Mercado Pago antes de publicar' });
  const version = process.env.NODE_ENV === 'production' ? process.env.TUTORIAL_TERMS_VERSION : 'prueba-1';
  if (!idValido(req.params.id) || req.body?.acepto_terminos !== true || req.body?.version_terminos !== version)
    return res.status(400).json({ mensaje: 'Confirma la versión vigente de las condiciones de venta' });
  try {
    const tallerId = await afiliacion(req.usuario);
    if (!tallerId) return res.status(403).json({ mensaje: 'Se requiere afiliación vigente' });
    const [result] = await db.promise().query(
      "UPDATE tutoriales SET estado = 'publicado', acuerdo_ventas_version = ?, acuerdo_ventas_aceptado_at = CURRENT_TIMESTAMP WHERE id = ? AND creador_id = ? AND taller_id = ? AND acceso = 'pago' AND precio_centavos >= 100 AND estado = 'borrador'",
      [version, Number(req.params.id), req.usuario.id, tallerId]
    );
    return res.status(result.affectedRows ? 200 : 404).json({ mensaje: result.affectedRows ? 'Video de pago publicado' : 'Borrador de pago no encontrado' });
  } catch (error) { return fallo(res, error); }
};
exports.verVideo = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido' });
  try {
    const [rows] = await db.promise().query('SELECT v.archivo, v.mime, v.creador_id, v.estado, v.acceso, u.activo AS creador_activo, t.activo AS taller_activo FROM tutoriales v INNER JOIN usuarios u ON u.id = v.creador_id INNER JOIN talleres t ON t.id = v.taller_id WHERE v.id = ?', [Number(req.params.id)]);
    const video = rows[0];
    if (!video) return res.status(404).json({ mensaje: 'Video no disponible' });
    const esGratis = video.estado === 'publicado' && video.acceso === 'gratuito' && video.creador_activo && video.taller_activo;
    let comprado = false;
    if (video.creador_id !== req.usuario.id && !esGratis) {
      const [compras] = await db.promise().query("SELECT id FROM tutorial_compras WHERE tutorial_id = ? AND comprador_id = ? AND estado = 'aprobado' LIMIT 1", [Number(req.params.id), req.usuario.id]);
      comprado = compras.length > 0;
    }
    if (video.creador_id !== req.usuario.id && !esGratis && !comprado) return res.status(404).json({ mensaje: 'Video no disponible' });
    if (storage.esR2()) return res.set('Cache-Control', 'private, no-store').json({ url: await storage.urlTemporal(video.archivo) });
    if (req.query.formato === 'url') return res.set('Cache-Control', 'private, no-store').json({ url: null });
    const archivo = path.join(directorio, video.archivo);
    const { size } = await fs.promises.stat(archivo);
    const rango = req.headers.range;
    let inicio = 0; let fin = size - 1;
    if (rango) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(rango);
      if (!match) return res.status(416).set('Content-Range', `bytes */${size}`).end();
      inicio = Number(match[1]); fin = match[2] ? Number(match[2]) : Math.min(inicio + 1024 * 1024 - 1, size - 1);
      if (inicio >= size || fin < inicio || fin >= size) return res.status(416).set('Content-Range', `bytes */${size}`).end();
    }
    res.status(rango ? 206 : 200).set({ 'Content-Type': video.mime, 'Content-Length': fin - inicio + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', ...(rango ? { 'Content-Range': `bytes ${inicio}-${fin}/${size}` } : {}) });
    fs.createReadStream(archivo, { start: inicio, end: fin }).on('error', () => res.destroy()).pipe(res);
  } catch (error) { if (error.code === 'ENOENT') return res.status(404).json({ mensaje: 'Archivo no disponible' }); return fallo(res, error); }
};
