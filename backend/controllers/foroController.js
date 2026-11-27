const db = require('../config/db');

const crearErrorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const maxTitulo = 255;
const maxPublicacion = 10000;
const maxComentario = 5000;

const textoValido = (valor, maximo, nombre) => {
    if (typeof valor !== 'string') throw crearErrorHttp(400, `${nombre} es obligatorio`);
    const normalizado = valor.trim();
    const longitud = Array.from(normalizado).length;
    if (!longitud) throw crearErrorHttp(400, `${nombre} no puede estar vacio`);
    if (longitud > maximo) throw crearErrorHttp(400, `${nombre} no puede superar ${maximo} caracteres`);
    return normalizado;
};

const idValido = (valor) => {
    const id = Number(valor);
    if (!Number.isSafeInteger(id) || id <= 0) throw crearErrorHttp(400, 'Identificador no valido');
    return id;
};

const manejarError = (res, error, accion) => {
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(404).json({ mensaje: 'Publicacion no encontrada' });
    console.error(`Error al ${accion} en el foro:`, error.code || error.name || 'Error');
    return res.status(500).json({ mensaje: `No fue posible ${accion} en el foro` });
};

exports.listarPublicaciones = async (req, res) => {
    const pagina = req.query.pagina === undefined ? 1 : Number(req.query.pagina);
    const limite = req.query.limite === undefined ? 20 : Number(req.query.limite);
    if (!Number.isInteger(pagina) || pagina < 1 || pagina > 100000
        || !Number.isInteger(limite) || limite < 1 || limite > 50) {
        return res.status(400).json({ mensaje: 'pagina debe ser positiva y limite debe estar entre 1 y 50' });
    }
    try {
        const [[conteo]] = await db.promise().query('SELECT COUNT(*) AS total FROM foro_publicaciones');
        const total = Number(conteo.total);
        const [publicaciones] = await db.promise().query(
            `SELECT p.id, p.usuario_id, p.titulo, p.contenido, p.fecha,
                    u.nombre AS autor,
                    (SELECT COUNT(*) FROM foro_comentarios c WHERE c.publicacion_id = p.id) AS cantidad_comentarios
             FROM foro_publicaciones p
             INNER JOIN usuarios u ON u.id = p.usuario_id
             ORDER BY p.fecha DESC, p.id DESC
             LIMIT ? OFFSET ?`,
            [limite, (pagina - 1) * limite]
        );
        return res.json({ publicaciones, pagina, limite, total, paginas: Math.ceil(total / limite) });
    } catch (error) {
        return manejarError(res, error, 'consultar publicaciones');
    }
};

exports.obtenerPublicacion = async (req, res) => {
    let publicacionId;
    try {
        publicacionId = idValido(req.params.id);
        const [publicaciones] = await db.promise().query(
            `SELECT p.id, p.usuario_id, p.titulo, p.contenido, p.fecha, u.nombre AS autor
             FROM foro_publicaciones p INNER JOIN usuarios u ON u.id = p.usuario_id
             WHERE p.id = ?`, [publicacionId]
        );
        if (!publicaciones.length) return res.status(404).json({ mensaje: 'Publicacion no encontrada' });
        const [comentarios] = await db.promise().query(
            `SELECT c.id, c.publicacion_id, c.usuario_id, c.comentario, c.fecha, u.nombre AS autor
             FROM foro_comentarios c INNER JOIN usuarios u ON u.id = c.usuario_id
             WHERE c.publicacion_id = ? ORDER BY c.fecha ASC, c.id ASC`, [publicacionId]
        );
        return res.json({ publicacion: publicaciones[0], comentarios });
    } catch (error) {
        return manejarError(res, error, 'consultar publicacion');
    }
};

exports.crearPublicacion = async (req, res) => {
    try {
        const titulo = textoValido(req.body?.titulo, maxTitulo, 'El titulo');
        const contenido = textoValido(req.body?.contenido, maxPublicacion, 'El contenido');
        const [resultado] = await db.promise().query(
            'INSERT INTO foro_publicaciones (usuario_id, titulo, contenido) VALUES (?, ?, ?)',
            [req.usuario.id, titulo, contenido]
        );
        return res.status(201).json({ mensaje: 'Publicacion creada', id: resultado.insertId });
    } catch (error) {
        return manejarError(res, error, 'crear publicacion');
    }
};

exports.editarPublicacion = async (req, res) => {
    try {
        const publicacionId = idValido(req.params.id);
        const titulo = textoValido(req.body?.titulo, maxTitulo, 'El titulo');
        const contenido = textoValido(req.body?.contenido, maxPublicacion, 'El contenido');
        const [resultado] = await db.promise().query(
            'UPDATE foro_publicaciones SET titulo = ?, contenido = ? WHERE id = ? AND usuario_id = ?',
            [titulo, contenido, publicacionId, req.usuario.id]
        );
        if (!resultado.affectedRows) {
            const [propias] = await db.promise().query(
                'SELECT id FROM foro_publicaciones WHERE id = ? AND usuario_id = ?', [publicacionId, req.usuario.id]
            );
            if (!propias.length) return res.status(404).json({ mensaje: 'Publicacion no encontrada o sin permiso para editarla' });
        }
        return res.json({ mensaje: 'Publicacion actualizada' });
    } catch (error) {
        return manejarError(res, error, 'editar publicacion');
    }
};

exports.eliminarPublicacion = async (req, res) => {
    let connection;
    let transaccion = false;
    try {
        const publicacionId = idValido(req.params.id);
        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        transaccion = true;
        const [publicaciones] = await connection.query(
            'SELECT id, usuario_id FROM foro_publicaciones WHERE id = ? FOR UPDATE', [publicacionId]
        );
        if (!publicaciones.length) throw crearErrorHttp(404, 'Publicacion no encontrada');
        if (Number(publicaciones[0].usuario_id) !== Number(req.usuario.id) && req.usuario.rol !== 'administrador') {
            throw crearErrorHttp(404, 'Publicacion no encontrada');
        }
        await connection.query('DELETE FROM foro_comentarios WHERE publicacion_id = ?', [publicacionId]);
        await connection.query('DELETE FROM foro_publicaciones WHERE id = ?', [publicacionId]);
        await connection.commit();
        transaccion = false;
        return res.json({ mensaje: 'Publicacion y sus comentarios eliminados' });
    } catch (error) {
        if (connection && transaccion) {
            try { await connection.rollback(); } catch (rollbackError) { console.error('Error al revertir eliminacion de publicacion:', rollbackError.code || rollbackError.name); }
        }
        return manejarError(res, error, 'eliminar publicacion');
    } finally {
        if (connection) connection.release();
    }
};

exports.agregarComentario = async (req, res) => {
    let connection;
    let transaccion = false;
    try {
        const publicacionId = idValido(req.params.id);
        const comentario = textoValido(req.body?.comentario, maxComentario, 'El comentario');
        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        transaccion = true;
        const [publicaciones] = await connection.query(
            'SELECT id FROM foro_publicaciones WHERE id = ? FOR UPDATE', [publicacionId]
        );
        if (!publicaciones.length) throw crearErrorHttp(404, 'Publicacion no encontrada');
        const [resultado] = await connection.query(
            'INSERT INTO foro_comentarios (publicacion_id, usuario_id, comentario) VALUES (?, ?, ?)',
            [publicacionId, req.usuario.id, comentario]
        );
        await connection.commit();
        transaccion = false;
        return res.status(201).json({ mensaje: 'Comentario agregado', id: resultado.insertId });
    } catch (error) {
        if (connection && transaccion) {
            try { await connection.rollback(); } catch (rollbackError) { console.error('Error al revertir comentario:', rollbackError.code || rollbackError.name); }
        }
        return manejarError(res, error, 'agregar comentario');
    } finally {
        if (connection) connection.release();
    }
};

exports.editarComentario = async (req, res) => {
    try {
        const comentarioId = idValido(req.params.id);
        const comentario = textoValido(req.body?.comentario, maxComentario, 'El comentario');
        const [resultado] = await db.promise().query(
            'UPDATE foro_comentarios SET comentario = ? WHERE id = ? AND usuario_id = ?',
            [comentario, comentarioId, req.usuario.id]
        );
        if (!resultado.affectedRows) {
            const [propios] = await db.promise().query(
                'SELECT id FROM foro_comentarios WHERE id = ? AND usuario_id = ?', [comentarioId, req.usuario.id]
            );
            if (!propios.length) return res.status(404).json({ mensaje: 'Comentario no encontrado o sin permiso para editarlo' });
        }
        return res.json({ mensaje: 'Comentario actualizado' });
    } catch (error) {
        return manejarError(res, error, 'editar comentario');
    }
};

exports.eliminarComentario = async (req, res) => {
    try {
        const comentarioId = idValido(req.params.id);
        const [resultado] = await db.promise().query(
            req.usuario.rol === 'administrador'
                ? 'DELETE FROM foro_comentarios WHERE id = ?'
                : 'DELETE FROM foro_comentarios WHERE id = ? AND usuario_id = ?',
            req.usuario.rol === 'administrador' ? [comentarioId] : [comentarioId, req.usuario.id]
        );
        if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'Comentario no encontrado' });
        return res.json({ mensaje: 'Comentario eliminado' });
    } catch (error) {
        return manejarError(res, error, 'eliminar comentario');
    }
};
