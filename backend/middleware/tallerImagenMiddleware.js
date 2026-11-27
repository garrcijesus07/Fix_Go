const multer = require('multer');
const db = require('../config/db');
const { tipos, maxBytes, validarImagen } = require('../services/talleresImagen');

const recibir = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 2, parts: 3, fieldSize: 1024, fieldNameSize: 30 },
    fileFilter: (_req, file, callback) => callback(
        tipos[file.mimetype]
            ? null
            : Object.assign(new Error('Solo se permiten imagenes JPEG, PNG y WebP'), { status: 400 }),
        true
    )
}).single('imagen');

module.exports = async (req, res, next) => {
    const tallerId = Number(req.params.id);
    if (!Number.isSafeInteger(tallerId) || tallerId <= 0) {
        return res.status(404).json({ mensaje: 'Taller no encontrado' });
    }
    try {
        const [talleres] = await db.promise().query(
            'SELECT id FROM talleres WHERE id = ? AND usuario_id = ?',
            [tallerId, req.usuario.id]
        );
        if (!talleres.length) return res.status(404).json({ mensaje: 'Taller no encontrado' });
    } catch (error) {
        console.error('Error al autorizar imagen del taller:', error);
        return res.status(500).json({ mensaje: 'No fue posible autorizar la imagen del taller' });
    }
    if (!req.is('multipart/form-data')) {
        return res.status(400).json({ mensaje: 'La imagen debe enviarse como multipart/form-data' });
    }
    recibir(req, res, (error) => {
        if (error) {
            const grande = error.code === 'LIMIT_FILE_SIZE';
            return res.status(grande ? 413 : 400).json({
                mensaje: grande ? 'La imagen debe pesar como maximo 5 MiB' : error.status === 400 ? error.message : 'Formulario de imagen invalido'
            });
        }
        if (!req.file) return res.status(400).json({ mensaje: 'La imagen es obligatoria' });
        try {
            validarImagen(req.file);
            if (req.aborted) return res.status(400).json({ mensaje: 'Subida interrumpida' });
            return next();
        } catch (validacion) {
            return res.status(validacion.status || 400).json({ mensaje: validacion.message || 'Imagen invalida' });
        }
    });
};
