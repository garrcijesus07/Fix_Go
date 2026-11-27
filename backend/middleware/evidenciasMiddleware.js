const multer = require('multer');
const db = require('../config/db');
const { tipos, maxBytes, maxImagenes, validarImagen } = require('../services/evidencias');

const recibir = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxImagenes, fields: 8, parts: 13, fieldSize: 4096,
        fieldNameSize: 60, fieldNestingDepth: 1, fieldArrayIndexLimit: 0 },
    fileFilter: (_req, file, callback) => callback(tipos[file.mimetype]
        ? null : Object.assign(new Error('Sólo se permiten imágenes JPEG, PNG y WebP'), { status: 400 }), true)
}).array('imagenes', maxImagenes);

module.exports = async (req, res, next) => {
    if (!req.is('multipart/form-data')) return next(); // Contrato JSON anterior intacto.
    const citaId = Number(req.params.id);
    if (!Number.isSafeInteger(citaId) || citaId <= 0) return res.status(400).json({ mensaje: 'Cita no válida' });
    try {
        // Rechazar antes de recibir archivos; el controlador revalida bajo bloqueo al guardar.
        const [citas] = await db.promise().query(
            `SELECT c.estado, c.confirmada_mecanico FROM citas c
             INNER JOIN mecanicos_taller mt ON mt.taller_id = c.taller_id AND mt.mecanico_id = c.mecanico_id
             INNER JOIN usuarios u ON u.id = mt.mecanico_id AND u.activo = 1 AND u.rol = 'mecanico'
             WHERE c.id = ? AND c.mecanico_id = ?`, [citaId, req.usuario.id]
        );
        if (!citas.length) return res.status(404).json({ mensaje: 'Cita no encontrada' });
        if (citas[0].estado !== 'aceptada' || !citas[0].confirmada_mecanico) {
            return res.status(409).json({ mensaje: 'La cita debe estar aceptada y confirmada por el mecánico para registrar avances' });
        }
    } catch (error) {
        console.error('Error al autorizar evidencias:', error);
        return res.status(500).json({ mensaje: 'No fue posible autorizar las evidencias' });
    }
    recibir(req, res, (error) => {
        if (error) {
            const grande = error.code === 'LIMIT_FILE_SIZE';
            return res.status(grande ? 413 : 400).json({ mensaje: grande
                ? 'Cada imagen debe pesar como máximo 5 MiB'
                : error.status === 400 ? error.message : 'Formulario inválido: máximo 5 imágenes JPEG, PNG o WebP en el campo imagenes' });
        }
        try {
            for (const file of req.files || []) validarImagen(file);
            // Multipart transmite texto; JSON sigue exigiendo un número entero.
            if (typeof req.body.estado_id === 'string' && /^[1-9]\d*$/.test(req.body.estado_id)) {
                req.body.estado_id = Number(req.body.estado_id);
            }
            if (req.aborted) return res.status(400).json({ mensaje: 'Subida interrumpida' });
            next();
        } catch (validacion) {
            return res.status(validacion.status || 400).json({ mensaje: validacion.status ? validacion.message : 'Imagen inválida' });
        }
    });
};
