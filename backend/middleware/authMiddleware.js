const jwt = require('jsonwebtoken');
const db = require('../config/db');
const passwordChangeSchema = require('../utils/passwordChangeSchema');

const verificarToken = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const partes = typeof authHeader === 'string' ? authHeader.split(' ') : [];
    if (partes.length !== 2 || partes[0] !== 'Bearer' || !partes[1]) {
        return res.status(401).json({ mensaje: 'Autenticación requerida' });
    }

    let decoded;
    try {
        decoded = jwt.verify(partes[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
        return res.status(401).json({ mensaje: 'Token inválido o expirado' });
    }

    if (!Number.isInteger(Number(decoded.id)) || !Number.isInteger(decoded.av) || typeof decoded.rol !== 'string') {
        return res.status(401).json({ mensaje: 'Token inválido o expirado' });
    }

    passwordChangeSchema.tieneColumnaCambioPassword().then((tieneColumnaCambioPassword) => {
        const columnas = 'id, rol, activo, auth_version'
            + (tieneColumnaCambioPassword ? ', debe_cambiar_password' : '');
        db.query(`SELECT ${columnas} FROM usuarios WHERE id = ?`, [decoded.id], (err, rows) => {
        if (err) {
            console.error('Error al validar sesión:', err.code || err.name);
            return res.status(503).json({ mensaje: 'No fue posible validar la sesión' });
        }
        const usuario = rows[0];
        if (!usuario) return res.status(401).json({ mensaje: 'Sesión inválida o revocada' });
        if (!usuario.activo || usuario.rol !== decoded.rol) {
            db.query('UPDATE usuarios SET auth_version = auth_version + 1 WHERE id = ? AND auth_version = ?', [usuario.id, decoded.av], (updateError) => {
                if (updateError) console.error('Error al revocar sesión obsoleta:', updateError.code || updateError.name);
                return res.status(401).json({ mensaje: 'Sesión inválida o revocada' });
            });
            return;
        }
        if (Number(usuario.auth_version) !== decoded.av) {
            return res.status(401).json({ mensaje: 'Sesión inválida o revocada' });
        }
        const estaCambiandoPassword = req.method === 'PATCH'
            && req.baseUrl === '/api/auth'
            && req.path === '/password';
        const debeCambiarPassword = tieneColumnaCambioPassword
            ? Boolean(usuario.debe_cambiar_password)
            : Boolean(decoded.debe_cambiar_password);
        if (debeCambiarPassword && !estaCambiandoPassword) {
            return res.status(403).json({
                codigo: 'PASSWORD_CHANGE_REQUIRED',
                mensaje: 'Debes cambiar la contraseña temporal antes de continuar.'
            });
        }
        req.usuario = { id: usuario.id, rol: usuario.rol, av: Number(usuario.auth_version) };
        return next();
        });
    }).catch((error) => {
        console.error('Error al consultar estado de cambio de contraseña:', error.code || error.name || 'Error');
        return res.status(503).json({ mensaje: 'No fue posible validar la sesión' });
    });
};

module.exports = verificarToken;
