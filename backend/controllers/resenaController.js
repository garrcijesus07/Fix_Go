const db = require('../config/db');

const normalizarId = (valor) => {
    const id = Number(valor);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
};

exports.crearResenaCita = async (req, res) => {
    const citaId = normalizarId(req.params.id);
    const clienteId = req.usuario.id;
    const { calificacion, comentario } = req.body || {};

    if (!citaId) return res.status(400).json({ mensaje: 'Cita no válida' });
    if (!Number.isInteger(calificacion) || calificacion < 1 || calificacion > 5) {
        return res.status(400).json({ mensaje: 'La calificación debe ser un entero entre 1 y 5' });
    }
    if (comentario !== undefined && comentario !== null
        && (typeof comentario !== 'string' || comentario.length > 1000)) {
        return res.status(400).json({ mensaje: 'El comentario debe ser texto de hasta 1000 caracteres' });
    }

    let connection;
    try {
        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        const [citas] = await connection.query(
            `SELECT c.id, c.taller_id, c.estado
             FROM citas c INNER JOIN talleres t ON t.id = c.taller_id
             WHERE c.id = ? AND c.cliente_id = ? FOR UPDATE`,
            [citaId, clienteId]
        );
        if (!citas.length) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'Cita no encontrada' });
        }
        if (citas[0].estado !== 'finalizada') {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'Solo puedes reseñar una cita finalizada' });
        }

        const comentarioNormalizado = typeof comentario === 'string' ? comentario.trim() || null : null;
        const [resultado] = await connection.query(
            `INSERT INTO resenas (cita_id, cliente_id, taller_id, calificacion, comentario)
             VALUES (?, ?, ?, ?, ?)`,
            [citaId, clienteId, citas[0].taller_id, calificacion, comentarioNormalizado]
        );
        const [[resena]] = await connection.query(
            'SELECT id, cita_id, calificacion, comentario, fecha FROM resenas WHERE id = ?',
            [resultado.insertId]
        );
        await connection.commit();
        return res.status(201).json({ mensaje: 'Reseña registrada correctamente', resena });
    } catch (error) {
        if (connection) {
            try { await connection.rollback(); } catch (rollbackError) {
                console.error('Error al revertir la reseña:', rollbackError);
            }
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ mensaje: 'Esta cita ya tiene una reseña' });
        }
        console.error('Error al registrar reseña:', error);
        return res.status(500).json({ mensaje: 'Error al registrar la reseña' });
    } finally {
        if (connection) connection.release();
    }
};

exports.obtenerResenasTaller = async (req, res) => {
    const tallerId = normalizarId(req.params.id);
    if (!tallerId) return res.status(404).json({ mensaje: 'Taller no encontrado' });

    try {
        const [[taller]] = await db.promise().query('SELECT id FROM talleres WHERE id = ?', [tallerId]);
        if (!taller) return res.status(404).json({ mensaje: 'Taller no encontrado' });
        const [[resumen]] = await db.promise().query(
            'SELECT AVG(calificacion) AS promedio, COUNT(*) AS total FROM resenas WHERE taller_id = ?',
            [tallerId]
        );
        const [resenas] = await db.promise().query(
            `SELECT r.id, u.nombre AS cliente_nombre, r.calificacion, r.comentario, r.fecha
             FROM resenas r INNER JOIN usuarios u ON u.id = r.cliente_id
             WHERE r.taller_id = ? ORDER BY r.fecha DESC, r.id DESC LIMIT 100`,
            [tallerId]
        );
        return res.json({
            promedio: resumen.promedio === null ? null : Number(Number(resumen.promedio).toFixed(2)),
            total: Number(resumen.total),
            resenas
        });
    } catch (error) {
        console.error('Error al consultar reseñas del taller:', error);
        return res.status(500).json({ mensaje: 'Error al consultar las reseñas del taller' });
    }
};
