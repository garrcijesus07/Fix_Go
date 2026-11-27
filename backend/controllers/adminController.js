const db = require('../config/db');
const bcrypt = require('bcryptjs');
const { randomBytes } = require('node:crypto');
const passwordChangeSchema = require('../utils/passwordChangeSchema');

const ESTADOS = new Set(['activo', 'inactivo']);
const ROLES = new Set(['administrador', 'taller', 'mecanico', 'cliente']);
const responderError = (res, etiqueta, error, mensaje = 'No fue posible completar la operacion') => {
    console.error(`${etiqueta}:`, error.code || error.name || 'Error');
    return res.status(500).json({ mensaje });
};
const queryEstado = (valor) => {
    if (valor === undefined || valor === '') return null;
    if (!ESTADOS.has(valor)) return undefined;
    return valor === 'activo' ? 1 : 0;
};
const validarId = (valor) => {
    const id = Number(valor);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const PASSWORD_MIN = 12;
const PASSWORD_MAX_BYTES = 72;
const passwordValida = (valor) => typeof valor === 'string'
    && Array.from(valor).length >= PASSWORD_MIN
    && Buffer.byteLength(valor, 'utf8') <= PASSWORD_MAX_BYTES;

exports.crearUsuario = async (req, res) => {
    const body = req.body || {};
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    const correo = typeof body.correo === 'string' ? body.correo.trim().toLowerCase() : '';
    const telefono = typeof body.telefono === 'string' ? body.telefono.trim() : '';
    const rol = body.rol;
    if (!['cliente', 'taller', 'mecanico'].includes(rol)) {
        return res.status(400).json({ mensaje: 'Solo se pueden crear cuentas de cliente, taller o mecanico' });
    }
    if (!nombre || nombre.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 100 || telefono.length > 20) {
        return res.status(400).json({ mensaje: 'Nombre, correo o telefono no valido' });
    }
    if (!passwordValida(body.password)) {
        return res.status(400).json({ mensaje: `La contrasena debe tener al menos ${PASSWORD_MIN} caracteres y no superar ${PASSWORD_MAX_BYTES} bytes UTF-8` });
    }

    let taller = null;
    let categoriaIds = [];
    let tallerId = null;
    if (rol === 'taller') {
        taller = body.taller;
        categoriaIds = Array.isArray(taller?.categoria_ids) ? taller.categoria_ids.map(Number) : [];
        if (!taller || typeof taller.nombre !== 'string' || !taller.nombre.trim() || taller.nombre.trim().length > 150
            || (taller.descripcion != null && (typeof taller.descripcion !== 'string' || taller.descripcion.length > 10000))
            || (taller.direccion != null && (typeof taller.direccion !== 'string' || taller.direccion.length > 5000))
            || (taller.telefono != null && (typeof taller.telefono !== 'string' || taller.telefono.trim().length > 20))
            || !categoriaIds.length || categoriaIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
            || new Set(categoriaIds).size !== categoriaIds.length) {
            return res.status(400).json({ mensaje: 'Los datos del taller o sus categorias no son validos' });
        }
    }
    if (rol === 'mecanico') {
        tallerId = validarId(body.taller_id);
        if (!tallerId) return res.status(400).json({ mensaje: 'Selecciona un taller valido para el mecanico' });
    }

    let connection;
    try {
        const hash = await bcrypt.hash(body.password, 10);
        const tieneColumnaCambioPassword = await passwordChangeSchema.tieneColumnaCambioPassword();
        connection = await db.promise().getConnection();
        await connection.beginTransaction();

        let categorias = [];
        if (rol === 'taller') {
            [categorias] = await connection.query(
                'SELECT id, slug FROM categorias WHERE id IN (?) AND activo = 1 FOR UPDATE', [categoriaIds]
            );
            if (categorias.length !== categoriaIds.length) {
                await connection.rollback();
                return res.status(400).json({ mensaje: 'Una o mas categorias no existen o estan inactivas' });
            }
        }
        if (rol === 'mecanico') {
            const [[tallerActivo]] = await connection.query(
                'SELECT id FROM talleres WHERE id = ? AND activo = 1 FOR UPDATE', [tallerId]
            );
            if (!tallerActivo) {
                await connection.rollback();
                return res.status(400).json({ mensaje: 'El taller seleccionado no existe o esta inactivo' });
            }
        }

        const camposCambioPassword = tieneColumnaCambioPassword ? ', debe_cambiar_password' : '';
        const valoresCambioPassword = tieneColumnaCambioPassword ? ', 0' : '';
        const [usuarioResult] = await connection.query(
            `INSERT INTO usuarios (nombre, correo, password, rol, telefono, activo${camposCambioPassword})
             VALUES (?, ?, ?, ?, ?, 1${valoresCambioPassword})`,
            [nombre, correo, hash, rol, telefono || null]
        );

        let nuevoTallerId = null;
        if (rol === 'taller') {
            const [tallerResult] = await connection.query(
                `INSERT INTO talleres (usuario_id, nombre, categoria, descripcion, direccion, telefono, activo)
                 VALUES (?, ?, ?, ?, ?, ?, 1)`,
                [usuarioResult.insertId, taller.nombre.trim(), categorias[0].slug,
                    typeof taller.descripcion === 'string' ? taller.descripcion.trim() || null : null,
                    typeof taller.direccion === 'string' ? taller.direccion.trim() || null : null,
                    typeof taller.telefono === 'string' ? taller.telefono.trim() || null : null]
            );
            nuevoTallerId = tallerResult.insertId;
            for (const categoriaId of categoriaIds) {
                await connection.query(
                    'INSERT INTO taller_categoria (taller_id, categoria_id) VALUES (?, ?)',
                    [nuevoTallerId, categoriaId]
                );
            }
        } else if (rol === 'mecanico') {
            await connection.query(
                'INSERT INTO mecanicos_taller (mecanico_id, taller_id) VALUES (?, ?)',
                [usuarioResult.insertId, tallerId]
            );
        }

        await connection.commit();
        return res.status(201).json({
            mensaje: 'Cuenta creada correctamente',
            usuario: { id: usuarioResult.insertId, nombre, correo, telefono: telefono || null, rol, activo: true },
            ...(nuevoTallerId ? { taller_id: nuevoTallerId } : {}),
            ...(rol === 'mecanico' ? { taller_id: tallerId } : {})
        });
    } catch (error) {
        if (connection) await connection.rollback().catch(() => {});
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe una cuenta con ese correo o una relacion duplicada' });
        return responderError(res, 'Error al crear cuenta desde administracion', error);
    } finally {
        if (connection) connection.release();
    }
};

exports.restablecerPassword = async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'Id de usuario no valido' });
    try {
        if (!await passwordChangeSchema.tieneColumnaCambioPassword()) {
            return res.status(503).json({ mensaje: 'La migracion 011 debe aplicarse antes de restablecer contrasenas' });
        }
        const passwordTemporal = randomBytes(24).toString('base64url');
        const hash = await bcrypt.hash(passwordTemporal, 10);
        const connection = await db.promise().getConnection();
        try {
            await connection.beginTransaction();
            const [[usuario]] = await connection.query(
                'SELECT id, rol FROM usuarios WHERE id = ? FOR UPDATE', [id]
            );
            if (!usuario) {
                await connection.rollback();
                return res.status(404).json({ mensaje: 'Usuario no encontrado' });
            }
            if (usuario.rol === 'administrador') {
                await connection.rollback();
                return res.status(409).json({ mensaje: 'No se permite restablecer la contrasena de una cuenta administradora' });
            }
            await connection.query(
                `UPDATE usuarios SET password = ?, auth_version = auth_version + 1,
                 debe_cambiar_password = 1 WHERE id = ?`, [hash, id]
            );
            await connection.commit();
            return res.json({ mensaje: 'Contrasena temporal generada. Debe compartirse de forma segura.', contrasena_temporal: passwordTemporal });
        } catch (error) {
            await connection.rollback().catch(() => {});
            throw error;
        } finally {
            connection.release();
        }
    } catch (error) {
        return responderError(res, 'Error al restablecer contrasena desde administracion', error);
    }
};

exports.listarUsuarios = async (req, res) => {
    const estado = queryEstado(req.query.estado);
    const rol = req.query.rol || '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (estado === undefined || (rol && !ROLES.has(rol))) return res.status(400).json({ mensaje: 'Filtro de usuario no valido' });
    try {
        const condiciones = [];
        const params = [];
        if (estado !== null) { condiciones.push('activo = ?'); params.push(estado); }
        if (rol) { condiciones.push('rol = ?'); params.push(rol); }
        if (q) { condiciones.push('(nombre LIKE ? OR correo LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
        const [usuarios] = await db.promise().query(
            `SELECT id, nombre, correo, telefono, rol, activo, created_at
             FROM usuarios ${condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''}
             ORDER BY nombre, id`, params
        );
        return res.json(usuarios.map((u) => ({ ...u, activo: Boolean(u.activo) })));
    } catch (error) { return responderError(res, 'Error al listar usuarios admin', error); }
};

exports.detalleUsuario = async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'Id de usuario no valido' });
    try {
        const [[usuario]] = await db.promise().query(
            'SELECT id, nombre, correo, telefono, rol, activo, created_at FROM usuarios WHERE id = ?', [id]
        );
        if (!usuario) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        const [propietario] = await db.promise().query(
            'SELECT id, nombre, activo FROM talleres WHERE usuario_id = ? ORDER BY id', [id]
        );
        const [afiliaciones] = await db.promise().query(
            `SELECT t.id, t.nombre, t.activo FROM mecanicos_taller mt
             INNER JOIN talleres t ON t.id = mt.taller_id WHERE mt.mecanico_id = ? ORDER BY t.nombre`, [id]
        );
        return res.json({ usuario: { ...usuario, activo: Boolean(usuario.activo) }, talleres: propietario.map((t) => ({ ...t, activo: Boolean(t.activo) })), afiliaciones: afiliaciones.map((t) => ({ ...t, activo: Boolean(t.activo) })) });
    } catch (error) { return responderError(res, 'Error al consultar usuario admin', error); }
};

exports.actualizarUsuario = async (req, res) => {
    const id = validarId(req.params.id);
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
    const rol = req.body?.rol;
    if (!id) return res.status(400).json({ mensaje: 'Id de usuario no valido' });
    if (!nombre || nombre.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 100 || telefono.length > 20) {
        return res.status(400).json({ mensaje: 'Datos de cuenta no validos' });
    }
    if (!ROLES.has(rol)) return res.status(400).json({ mensaje: 'Rol no valido' });
    let connection;
    try {
        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        const [[target]] = await connection.query('SELECT id, rol FROM usuarios WHERE id = ? FOR UPDATE', [id]);
        if (!target) { await connection.rollback(); return res.status(404).json({ mensaje: 'Usuario no encontrado' }); }
        if (id === Number(req.usuario.id) && rol !== target.rol) {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'No puedes cambiar tu propio rol desde esta pantalla' });
        }
        if (rol === 'administrador' && target.rol !== 'administrador') {
            await connection.rollback();
            return res.status(400).json({ mensaje: 'No se permite asignar el rol administrador desde la gestion de cuentas' });
        }
        await connection.query(
            `UPDATE usuarios SET auth_version = auth_version + IF(rol <> ?, 1, 0),
             nombre = ?, correo = ?, telefono = ?, rol = ? WHERE id = ?`,
            [rol, nombre, correo, telefono || null, rol, id]
        );
        await connection.commit();
        return res.json({ mensaje: 'Cuenta actualizada correctamente' });
    } catch (error) {
        if (connection) await connection.rollback().catch(() => {});
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'El correo ya pertenece a otra cuenta' });
        return responderError(res, 'Error al actualizar usuario admin', error);
    } finally { if (connection) connection.release(); }
};

exports.actualizarEstadoUsuario = async (req, res) => {
    const id = validarId(req.params.id);
    const activo = req.body?.activo;
    if (!id) return res.status(400).json({ mensaje: 'Id de usuario no valido' });
    if (typeof activo !== 'boolean') return res.status(400).json({ mensaje: 'activo debe ser booleano' });
    if (id === Number(req.usuario.id)) return res.status(409).json({ mensaje: 'No puedes desactivar ni reactivar tu propia cuenta desde esta pantalla' });
    try {
        const [result] = await db.promise().query(
            'UPDATE usuarios SET auth_version = auth_version + 1, activo = ? WHERE id = ? AND activo <> ?',
            [activo ? 1 : 0, id, activo ? 1 : 0]
        );
        if (!result.affectedRows) {
            const [[exists]] = await db.promise().query('SELECT id FROM usuarios WHERE id = ?', [id]);
            if (!exists) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        }
        return res.json({ mensaje: `Cuenta ${activo ? 'activada' : 'desactivada'} correctamente` });
    } catch (error) { return responderError(res, 'Error al cambiar estado de usuario', error); }
};

const obtenerTalleresConRelaciones = async (connection, ids) => {
    if (!ids.length) return [];
    const [categorias] = await connection.query(
        `SELECT tc.taller_id, c.id, c.nombre, c.slug, c.activo
         FROM taller_categoria tc INNER JOIN categorias c ON c.id = tc.categoria_id
         WHERE tc.taller_id IN (?) ORDER BY c.nombre`, [ids]
    );
    const [mecanicos] = await connection.query(
        `SELECT mt.taller_id, u.id, u.nombre, u.correo, u.activo
         FROM mecanicos_taller mt INNER JOIN usuarios u ON u.id = mt.mecanico_id
         WHERE mt.taller_id IN (?) ORDER BY u.nombre`, [ids]
    );
    const cats = new Map(), mecs = new Map();
    for (const c of categorias) cats.set(c.taller_id, [...(cats.get(c.taller_id) || []), { ...c, activo: Boolean(c.activo) }]);
    for (const m of mecanicos) mecs.set(m.taller_id, [...(mecs.get(m.taller_id) || []), { ...m, activo: Boolean(m.activo) }]);
    return ids.map((id) => ({ categorias: cats.get(id) || [], mecanicos: mecs.get(id) || [] }));
};

const cargarTalleres = async (whereSql, params) => {
    const [rows] = await db.promise().query(
        `SELECT t.id, t.usuario_id, t.nombre, t.categoria, t.descripcion, t.direccion,
                t.telefono, t.activo, u.nombre AS propietario_nombre,
                u.correo AS propietario_correo, u.activo AS propietario_activo
         FROM talleres t INNER JOIN usuarios u ON u.id = t.usuario_id
         ${whereSql} ORDER BY t.nombre, t.id`, params
    );
    const relaciones = await obtenerTalleresConRelaciones(db.promise(), rows.map((t) => t.id));
    return rows.map((t, i) => ({ ...t, activo: Boolean(t.activo), propietario_activo: Boolean(t.propietario_activo), ...relaciones[i] }));
};

exports.listarTalleres = async (req, res) => {
    const estado = queryEstado(req.query.estado);
    const categoriaId = req.query.categoria_id === undefined || req.query.categoria_id === '' ? null : validarId(req.query.categoria_id);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 150) : '';
    if (estado === undefined || (req.query.categoria_id && !categoriaId)) return res.status(400).json({ mensaje: 'Filtro de taller no valido' });
    const filtros = [], params = [];
    if (estado !== null) { filtros.push('t.activo = ?'); params.push(estado); }
    if (q) { filtros.push('t.nombre LIKE ?'); params.push(`%${q}%`); }
    if (categoriaId) { filtros.push('EXISTS (SELECT 1 FROM taller_categoria tc WHERE tc.taller_id=t.id AND tc.categoria_id=?)'); params.push(categoriaId); }
    try { return res.json(await cargarTalleres(filtros.length ? `WHERE ${filtros.join(' AND ')}` : '', params)); }
    catch (error) { return responderError(res, 'Error al listar talleres admin', error); }
};

exports.detalleTaller = async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'Id de taller no valido' });
    try {
        const talleres = await cargarTalleres('WHERE t.id = ?', [id]);
        if (!talleres.length) return res.status(404).json({ mensaje: 'Taller no encontrado' });
        return res.json(talleres[0]);
    } catch (error) { return responderError(res, 'Error al consultar taller admin', error); }
};

const validarTaller = (body) => {
    const nombre = typeof body?.nombre === 'string' ? body.nombre.trim() : '';
    const descripcion = typeof body?.descripcion === 'string' ? body.descripcion.trim() : '';
    const direccion = typeof body?.direccion === 'string' ? body.direccion.trim() : '';
    const telefono = typeof body?.telefono === 'string' ? body.telefono.trim() : '';
    const ids = body?.categoria_ids;
    if (!nombre || nombre.length > 150 || descripcion.length > 10000 || direccion.length > 5000 || telefono.length > 20) return { error: 'Datos de taller no validos' };
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || ids.some((x) => !Number.isSafeInteger(Number(x)) || Number(x) <= 0)) return { error: 'categoria_ids debe ser una lista no vacia de ids validos' };
    const categoriaIds = [...new Set(ids.map(Number))];
    if (categoriaIds.length !== ids.length) return { error: 'No se permiten categorias duplicadas' };
    return { nombre, descripcion: descripcion || null, direccion: direccion || null, telefono: telefono || null, categoriaIds };
};

exports.actualizarTaller = async (req, res) => {
    const id = validarId(req.params.id);
    const datos = validarTaller(req.body);
    if (!id) return res.status(400).json({ mensaje: 'Id de taller no valido' });
    if (datos.error) return res.status(400).json({ mensaje: datos.error });
    let connection;
    try {
        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        const [[taller]] = await connection.query('SELECT id FROM talleres WHERE id = ? FOR UPDATE', [id]);
        if (!taller) { await connection.rollback(); return res.status(404).json({ mensaje: 'Taller no encontrado' }); }
        const [categorias] = await connection.query('SELECT id, slug FROM categorias WHERE id IN (?) ORDER BY FIELD(id, ?)', [datos.categoriaIds, datos.categoriaIds]);
        if (categorias.length !== datos.categoriaIds.length) { await connection.rollback(); return res.status(400).json({ mensaje: 'Una o mas categorias no existen' }); }
        await connection.query(
            'UPDATE talleres SET nombre=?, categoria=?, descripcion=?, direccion=?, telefono=? WHERE id=?',
            [datos.nombre, categorias[0].slug, datos.descripcion, datos.direccion, datos.telefono, id]
        );
        await connection.query('DELETE FROM taller_categoria WHERE taller_id = ?', [id]);
        await connection.query('INSERT INTO taller_categoria (taller_id, categoria_id) VALUES ?', [datos.categoriaIds.map((categoryId) => [id, categoryId])]);
        await connection.commit();
        return res.json({ mensaje: 'Taller actualizado correctamente' });
    } catch (error) {
        if (connection) await connection.rollback().catch(() => {});
        return responderError(res, 'Error al actualizar taller admin', error);
    } finally { if (connection) connection.release(); }
};

exports.actualizarEstadoTaller = async (req, res) => {
    const id = validarId(req.params.id);
    const activo = req.body?.activo;
    if (!id) return res.status(400).json({ mensaje: 'Id de taller no valido' });
    if (typeof activo !== 'boolean') return res.status(400).json({ mensaje: 'activo debe ser booleano' });
    try {
        const [result] = await db.promise().query('UPDATE talleres SET activo=? WHERE id=? AND activo<>?', [activo ? 1 : 0, id, activo ? 1 : 0]);
        if (!result.affectedRows) {
            const [[exists]] = await db.promise().query('SELECT id FROM talleres WHERE id=?', [id]);
            if (!exists) return res.status(404).json({ mensaje: 'Taller no encontrado' });
        }
        return res.json({ mensaje: `Taller ${activo ? 'activado' : 'desactivado'} correctamente. Sus relaciones y citas se conservaron.` });
    } catch (error) { return responderError(res, 'Error al cambiar estado de taller', error); }
};

exports.listarMecanicos = async (req, res) => {
    const estado = queryEstado(req.query.estado);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (estado === undefined) return res.status(400).json({ mensaje: 'Filtro de estado no valido' });
    const filters = ['u.rol = \'mecanico\''], params = [];
    if (estado !== null) { filters.push('u.activo=?'); params.push(estado); }
    if (q) { filters.push('(u.nombre LIKE ? OR u.correo LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
    try {
        const [users] = await db.promise().query(
            `SELECT u.id,u.nombre,u.correo,u.telefono,u.rol,u.activo,u.created_at
             FROM usuarios u WHERE ${filters.join(' AND ')} ORDER BY u.nombre,u.id`, params
        );
        const ids = users.map((u) => u.id);
        const [affiliations] = ids.length ? await db.promise().query(
            `SELECT mt.mecanico_id AS usuario_id,t.id AS taller_id,t.nombre AS taller_nombre,t.activo AS taller_activo
             FROM mecanicos_taller mt INNER JOIN talleres t ON t.id=mt.taller_id
             WHERE mt.mecanico_id IN (?) ORDER BY t.nombre`, [ids]
        ) : [[]];
        const byUser = new Map();
        for (const a of affiliations) byUser.set(a.usuario_id, [...(byUser.get(a.usuario_id)||[]), { id:a.taller_id,nombre:a.taller_nombre,activo:Boolean(a.taller_activo) }]);
        return res.json(users.map((u) => ({ ...u, activo:Boolean(u.activo), talleres:byUser.get(u.id)||[] })));
    } catch (error) { return responderError(res, 'Error al listar mecanicos admin', error); }
};
