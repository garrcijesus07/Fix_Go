const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fotosPerfil = require('../services/perfiles');
const limitadorLogin = require('../middleware/loginRateLimit');
const passwordChangeSchema = require('../utils/passwordChangeSchema');

const PASSWORD_MIN = 12;
const PASSWORD_MAX_BYTES = 72;
const emailValido = (valor) => typeof valor === 'string' && valor.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
const bytesPassword = (valor) => Buffer.byteLength(valor, 'utf8');
const passwordValida = (valor) => typeof valor === 'string' && Array.from(valor).length >= PASSWORD_MIN && bytesPassword(valor) <= PASSWORD_MAX_BYTES;
const emitirToken = (usuario, version = Number(usuario.auth_version) || 0, debeCambiarPassword = Boolean(usuario.debe_cambiar_password)) => jwt.sign(
    { id: usuario.id, rol: usuario.rol, av: version, debe_cambiar_password: debeCambiarPassword }, process.env.JWT_SECRET,
    { expiresIn: '8h', algorithm: 'HS256' }
);
const HASH_DUMMY = bcrypt.hashSync(require('crypto').randomBytes(32).toString('hex'), 10);

const CAMPOS_PERFIL = 'id, nombre, correo, telefono, rol, foto_perfil';

const usuarioSeguro = (usuario) => ({
    id: usuario.id,
    nombre: usuario.nombre,
    correo: usuario.correo,
    telefono: usuario.telefono,
    rol: usuario.rol,
    foto_perfil: usuario.foto_perfil ? '/auth/perfil/foto' : null
});

const consultarUsuario = (id, callback) => db.query(
    `SELECT ${CAMPOS_PERFIL} FROM usuarios WHERE id = ?`,
    [id],
    callback
);

exports.register = async (req, res) => {

    const { nombre, correo, password, rol } = req.body || {};
    const rolesRegistroPublico = ['cliente', 'taller', 'mecanico'];
    const nombreLimpio = typeof nombre === 'string' ? nombre.trim() : '';
    const correoLimpio = typeof correo === 'string' ? correo.trim().toLowerCase() : '';

    if (!nombreLimpio || nombreLimpio.length > 100 || !emailValido(correoLimpio)) {
        return res.status(400).json({ mensaje: 'Nombre o correo inválido' });
    }
    if (!passwordValida(password)) {
        return res.status(400).json({ mensaje: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres y no superar ${PASSWORD_MAX_BYTES} bytes UTF-8` });
    }

    if (rol === 'administrador') {
        return res.status(403).json({
            mensaje: 'No esta permitido registrar administradores'
        });
    }

    if (!rolesRegistroPublico.includes(rol)) {
        return res.status(400).json({
            mensaje: 'Rol no permitido para registro publico'
        });
    }

    try {

        const hashedPassword = await bcrypt.hash(password, 10);

        const sql = `
            INSERT INTO usuarios
            (nombre, correo, password, rol)
            VALUES (?, ?, ?, ?)
        `;

        db.query(
            sql,
            [nombreLimpio, correoLimpio, hashedPassword, rol],
            (err, result) => {

                if (err) {
                    console.error('Error al registrar usuario:', err.code || err.name);
                    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'No fue posible completar el registro con esos datos' });
                    return res.status(500).json({ mensaje: 'No fue posible completar el registro' });
                }

                res.status(201).json({
                    mensaje: 'Usuario registrado correctamente'
                });

            }
        );

    } catch (error) {

        console.error('Error al procesar registro:', error.name || 'Error');
        return res.status(500).json({ mensaje: 'No fue posible completar el registro' });

    }

};

exports.login = async (req, res) => {
    const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!emailValido(correo) || typeof password !== 'string' || !password || bytesPassword(password) > PASSWORD_MAX_BYTES) {
        return res.status(400).json({ mensaje: 'Correo o contraseña inválidos' });
    }
    try {
        const tieneColumnaCambioPassword = await passwordChangeSchema.tieneColumnaCambioPassword();
        const columnas = 'id, nombre, correo, password, rol, activo, auth_version'
            + (tieneColumnaCambioPassword ? ', debe_cambiar_password' : '');
        const [rows] = await db.promise().query(
            `SELECT ${columnas} FROM usuarios WHERE correo = ?`, [correo]
        );
        const usuario = rows[0];
        const coincide = await bcrypt.compare(password, usuario?.password || HASH_DUMMY);
        if (!usuario || !usuario.activo || !coincide) {
            const intentos = limitadorLogin.registrarFallo(req);
            if (intentos > 20) {
                res.set('Retry-After', '900');
                return res.status(429).json({ mensaje: 'Demasiados intentos. Inténtalo de nuevo más tarde.' });
            }
            return res.status(401).json({ mensaje: 'Correo o contraseña incorrectos' });
        }
        limitadorLogin.limpiar(req);
        return res.json({
            mensaje: 'Login correcto', token: emitirToken(usuario), usuario: usuario.nombre,
            rol: usuario.rol, debe_cambiar_password: Boolean(usuario.debe_cambiar_password)
        });
    } catch (error) {
        console.error('Error al iniciar sesión:', error.code || error.name || 'Error');
        return res.status(500).json({ mensaje: 'No fue posible iniciar sesión' });
    }
};
exports.obtenerPerfil = (req, res) => {
    consultarUsuario(req.usuario.id, (err, result) => {
        if (err) {
            console.error('Error al consultar el perfil:', err);
            return res.status(500).json({ mensaje: 'Error al consultar el perfil' });
        }
        if (result.length === 0) {
            return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        }
        return res.json({ usuario: usuarioSeguro(result[0]) });
    });
};

exports.actualizarPerfil = (req, res) => {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const telefonoNormalizado = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
    const telefono = telefonoNormalizado || null;

    if (!nombre) return res.status(400).json({ mensaje: 'El nombre es obligatorio' });
    if (nombre.length > 100) {
        return res.status(400).json({ mensaje: 'El nombre admite hasta 100 caracteres' });
    }
    if (telefono && telefono.length > 20) {
        return res.status(400).json({ mensaje: 'El telefono admite hasta 20 caracteres' });
    }

    db.query(
        'UPDATE usuarios SET nombre = ?, telefono = ? WHERE id = ?',
        [nombre, telefono, req.usuario.id],
        (err, result) => {
            if (err) {
                console.error('Error al actualizar el perfil:', err);
                return res.status(500).json({ mensaje: 'Error al actualizar el perfil' });
            }
            if (result.affectedRows === 0) {
                return res.status(404).json({ mensaje: 'Usuario no encontrado' });
            }
            consultarUsuario(req.usuario.id, (consultaError, usuarios) => {
                if (consultaError || usuarios.length === 0) {
                    if (consultaError) console.error('Error al recuperar el perfil:', consultaError);
                    return res.status(500).json({ mensaje: 'Error al consultar el perfil' });
                }
                return res.json({
                    mensaje: 'Perfil actualizado correctamente',
                    usuario: usuarioSeguro(usuarios[0])
                });
            });
        }
    );
};

exports.cambiarPassword = async (req, res) => {
    const passwordActual = req.body?.password_actual;
    const passwordNueva = req.body?.password_nueva;
    if (typeof passwordActual !== 'string' || !passwordActual || bytesPassword(passwordActual) > PASSWORD_MAX_BYTES) {
        return res.status(400).json({ mensaje: 'La contraseña actual es inválida' });
    }
    if (!passwordValida(passwordNueva)) {
        return res.status(400).json({ mensaje: `La nueva contraseña debe tener al menos ${PASSWORD_MIN} caracteres y no superar ${PASSWORD_MAX_BYTES} bytes UTF-8` });
    }
    try {
        const tieneColumnaCambioPassword = await passwordChangeSchema.tieneColumnaCambioPassword();
        const columnas = 'password, auth_version, activo, rol'
            + (tieneColumnaCambioPassword ? ', debe_cambiar_password' : '');
        const [rows] = await db.promise().query(
            `SELECT ${columnas} FROM usuarios WHERE id = ?`, [req.usuario.id]
        );
        if (!rows.length || !rows[0].activo) return res.status(401).json({ mensaje: 'Sesión inválida o revocada' });
        const usuario = rows[0];
        if (!await bcrypt.compare(passwordActual, usuario.password)) {
            return res.status(400).json({ mensaje: 'La contraseña actual es incorrecta' });
        }
        if (await bcrypt.compare(passwordNueva, usuario.password)) {
            return res.status(400).json({ mensaje: 'La nueva contraseña debe ser diferente a la actual' });
        }
        const hash = await bcrypt.hash(passwordNueva, 10);
        const actualizacionSql = tieneColumnaCambioPassword
            ? 'UPDATE usuarios SET password = ?, debe_cambiar_password = 0, auth_version = auth_version + 1 WHERE id = ? AND auth_version = ? AND activo = 1'
            : 'UPDATE usuarios SET password = ?, auth_version = auth_version + 1 WHERE id = ? AND auth_version = ? AND activo = 1';
        const [actualizacion] = await db.promise().query(
            actualizacionSql, [hash, req.usuario.id, usuario.auth_version]
        );
        if (!actualizacion.affectedRows) return res.status(409).json({ mensaje: 'La cuenta cambió durante la operación. Inicia sesión nuevamente.' });
        const version = Number(usuario.auth_version) + 1;
        return res.json({ mensaje: 'Contraseña actualizada correctamente', token: emitirToken({ id: req.usuario.id, rol: usuario.rol, debe_cambiar_password: 0 }, version, false), rol: usuario.rol });
    } catch (error) {
        console.error('Error al cambiar contraseña:', error.code || error.name || 'Error');
        return res.status(500).json({ mensaje: 'No fue posible cambiar la contraseña' });
    }
};
exports.obtenerFotoPerfil = async (req, res) => {
    try {
        const [usuarios] = await db.promise().query(
            'SELECT foto_perfil FROM usuarios WHERE id = ?',
            [req.usuario.id]
        );
        if (!usuarios.length || !usuarios[0].foto_perfil) {
            return res.status(404).json({ mensaje: 'Foto de perfil no encontrada' });
        }
        const foto = await fotosPerfil.leer(usuarios[0].foto_perfil);
        res.set('Content-Type', foto.tipo);
        res.set('Cache-Control', 'private, max-age=300');
        return res.send(foto.buffer);
    } catch (error) {
        if (error.status === 404) return res.status(404).json({ mensaje: error.message });
        console.error('Error al consultar la foto de perfil:', error);
        return res.status(500).json({ mensaje: 'Error al consultar la foto de perfil' });
    }
};

exports.actualizarFotoPerfil = async (req, res) => {
    let nuevaFoto;
    try {
        const [usuarios] = await db.promise().query(
            'SELECT foto_perfil FROM usuarios WHERE id = ?',
            [req.usuario.id]
        );
        if (!usuarios.length) return res.status(404).json({ mensaje: 'Usuario no encontrado' });

        nuevaFoto = await fotosPerfil.guardar(req.file);
        const [resultado] = await db.promise().query(
            'UPDATE usuarios SET foto_perfil = ? WHERE id = ?',
            [nuevaFoto, req.usuario.id]
        );
        if (!resultado.affectedRows) {
            await fotosPerfil.eliminar(nuevaFoto);
            return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        }

        const anterior = usuarios[0].foto_perfil;
        if (anterior && anterior !== nuevaFoto) {
            try { await fotosPerfil.eliminar(anterior); }
            catch (limpiezaError) { console.error('Error al retirar la foto anterior:', limpiezaError); }
        }
        return res.json({
            mensaje: 'Foto de perfil actualizada correctamente',
            foto_perfil: '/auth/perfil/foto'
        });
    } catch (error) {
        if (nuevaFoto) {
            try { await fotosPerfil.eliminar(nuevaFoto); }
            catch (limpiezaError) { console.error('Error al limpiar la foto nueva:', limpiezaError); }
        }
        console.error('Error al actualizar la foto de perfil:', error);
        return res.status(error.status || 500).json({
            mensaje: error.status ? error.message : 'Error al actualizar la foto de perfil'
        });
    }
};

exports.eliminarFotoPerfil = async (req, res) => {
    try {
        const [usuarios] = await db.promise().query(
            'SELECT foto_perfil FROM usuarios WHERE id = ?',
            [req.usuario.id]
        );
        if (!usuarios.length) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        const anterior = usuarios[0].foto_perfil;
        if (!anterior) return res.json({ mensaje: 'Foto de perfil eliminada correctamente', foto_perfil: null });

        await db.promise().query('UPDATE usuarios SET foto_perfil = NULL WHERE id = ?', [req.usuario.id]);
        try { await fotosPerfil.eliminar(anterior); }
        catch (limpiezaError) {
            console.error('Error al eliminar el archivo de perfil:', limpiezaError);
            return res.status(500).json({ mensaje: 'La foto se retiro del perfil, pero no fue posible limpiar el archivo' });
        }
        return res.json({ mensaje: 'Foto de perfil eliminada correctamente', foto_perfil: null });
    } catch (error) {
        console.error('Error al eliminar la foto de perfil:', error);
        return res.status(500).json({ mensaje: 'Error al eliminar la foto de perfil' });
    }
};
