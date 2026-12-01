const multer = require('multer');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const storage = require('../services/tutorialStorage');

const directorio = path.resolve(storage.esR2() ? path.join(require('node:os').tmpdir(), 'fixgo-tutoriales')
  : process.env.TUTORIALES_DIR || path.join(__dirname, '..', 'uploads', 'tutoriales'));
const tipos = { 'video/mp4': '.mp4', 'video/webm': '.webm' };
const subir = multer({
  storage: multer.diskStorage({
    destination(_req, _file, cb) { fs.mkdirSync(directorio, { recursive: true }); cb(null, directorio); },
    filename(_req, file, cb) { cb(null, `${crypto.randomUUID()}${tipos[file.mimetype]}`); }
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 8, parts: 9, fieldSize: 4096 },
  fileFilter(_req, file, cb) {
    cb(tipos[file.mimetype] ? null : new Error('Solo se aceptan videos MP4 o WebM'), Boolean(tipos[file.mimetype]));
  }
}).single('video');

module.exports = (req, res, next) => {
  if (!storage.configurado()) return res.status(503).json({ mensaje: 'Almacenamiento de videos no configurado' });
  if (!req.is('multipart/form-data')) return res.status(415).json({ mensaje: 'Se requiere un formulario con video' });
  subir(req, res, async (error) => {
    if (error) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ mensaje: error.code === 'LIMIT_FILE_SIZE' ? 'El video supera 100 MiB' : error.message });
    if (!req.file) return res.status(400).json({ mensaje: 'Selecciona un video MP4 o WebM' });
    try {
      const file = await fs.promises.open(req.file.path, 'r');
      const cabecera = Buffer.alloc(12);
      await file.read(cabecera, 0, 12, 0);
      await file.close();
      const valido = req.file.mimetype === 'video/mp4'
        ? cabecera.toString('ascii', 4, 8) === 'ftyp'
        : cabecera.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
      if (!valido) throw new Error('El archivo no corresponde al formato de video indicado');
      next();
    } catch (err) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      res.status(400).json({ mensaje: err.message });
    }
  });
};
module.exports.directorio = directorio;
