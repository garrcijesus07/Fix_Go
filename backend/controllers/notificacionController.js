const db = require('../config/db');
const { tablaDisponible } = require('../services/notificaciones');

const tablaRequerida = async (res) => {
    if (await tablaDisponible(db.promise())) return true;
    res.status(503).json({ mensaje: 'Las notificaciones requieren la migracion 012_notificaciones_internas.sql' });
    return false;
};

exports.obtenerNotificaciones = async (req, res) => {
    if (!(await tablaRequerida(res))) return;
    const limiteSolicitado = req.query.limite === undefined ? 50 : Number(req.query.limite);
    if (!Number.isInteger(limiteSolicitado) || limiteSolicitado < 1 || limiteSolicitado > 100) {
        return res.status(400).json({ mensaje: 'limite debe ser un entero entre 1 y 100' });
    }
    try {
        const [notificaciones] = await db.promise().query(
            `SELECT id, titulo, mensaje, tipo, cita_id, leida, created_at
             FROM notificaciones WHERE usuario_id = ?
             ORDER BY created_at DESC, id DESC LIMIT ?`,
            [req.usuario.id, limiteSolicitado]
        );
        return res.json(notificaciones.map((item) => ({ ...item, leida: Boolean(item.leida) })));
    } catch (error) {
        console.error('Error al consultar notificaciones:', error);
        return res.status(500).json({ mensaje: 'Error al consultar las notificaciones' });
    }
};

exports.contarNoLeidas = async (req, res) => {
    if (!(await tablaRequerida(res))) return;
    try {
        const [[resultado]] = await db.promise().query(
            'SELECT COUNT(*) AS total FROM notificaciones WHERE usuario_id = ? AND leida = 0',
            [req.usuario.id]
        );
        return res.json({ no_leidas: Number(resultado.total) });
    } catch (error) {
        console.error('Error al contar notificaciones:', error);
        return res.status(500).json({ mensaje: 'Error al contar las notificaciones' });
    }
};

exports.marcarLeida = async (req, res) => {
    if (!(await tablaRequerida(res))) return;
    const notificacionId = Number(req.params.id);
    if (!Number.isSafeInteger(notificacionId) || notificacionId <= 0) {
        return res.status(400).json({ mensaje: 'Notificacion no valida' });
    }
    try {
        const [resultado] = await db.promise().query(
            'UPDATE notificaciones SET leida = 1 WHERE id = ? AND usuario_id = ?',
            [notificacionId, req.usuario.id]
        );
        if (!resultado.affectedRows) {
            const [propias] = await db.promise().query(
                'SELECT id FROM notificaciones WHERE id = ? AND usuario_id = ?',
                [notificacionId, req.usuario.id]
            );
            if (!propias.length) return res.status(404).json({ mensaje: 'Notificacion no encontrada' });
        }
        return res.json({ mensaje: 'Notificacion marcada como leida' });
    } catch (error) {
        console.error('Error al marcar notificacion como leida:', error);
        return res.status(500).json({ mensaje: 'Error al actualizar la notificacion' });
    }
};

exports.marcarTodasLeidas = async (req, res) => {
    if (!(await tablaRequerida(res))) return;
    try {
        const [resultado] = await db.promise().query(
            'UPDATE notificaciones SET leida = 1 WHERE usuario_id = ? AND leida = 0',
            [req.usuario.id]
        );
        return res.json({ mensaje: 'Notificaciones marcadas como leidas', actualizadas: resultado.affectedRows });
    } catch (error) {
        console.error('Error al marcar todas las notificaciones como leidas:', error);
        return res.status(500).json({ mensaje: 'Error al actualizar las notificaciones' });
    }
};
