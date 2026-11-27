const multer = require('multer');
const { tipos, maxBytes, validarImagen } = require('../services/perfiles');

const recibir = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 2, parts: 3, fieldSize: 1024, fieldNameSize: 30 },
    fileFilter: (_req, file, callback) => callback(
        tipos[file.mimetype]
            ? null
            : Object.assign(new Error('Solo se permiten imagenes JPEG, PNG y WebP'), { status: 400 }),
        true
    )
}).single('foto');

module.exports = (req, res, next) => {
    if (!req.is('multipart/form-data')) {
        return res.status(400).json({ mensaje: 'La foto debe enviarse como multipart/form-data' });
    }
    recibir(req, res, (error) => {
        if (error) {
            const grande = error.code === 'LIMIT_FILE_SIZE';
            return res.status(grande ? 413 : 400).json({
                mensaje: grande ? 'La imagen debe pesar como maximo 5 MiB' : error.status === 400 ? error.message : 'Formulario de foto invalido'
            });
        }
        if (!req.file) return res.status(400).json({ mensaje: 'La foto es obligatoria' });
        try {
            validarImagen(req.file);
            if (req.aborted) return res.status(400).json({ mensaje: 'Subida interrumpida' });
            return next();
        } catch (validacion) {
            return res.status(validacion.status || 400).json({ mensaje: validacion.message || 'Imagen invalida' });
        }
    });
};
