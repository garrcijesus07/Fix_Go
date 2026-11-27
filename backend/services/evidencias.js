const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const directorio = path.resolve(process.env.EVIDENCIAS_DIR || path.join(__dirname, '../uploads/evidencias'));
const tipos = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const nombreValido = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(jpg|png|webp)$/;
const maxBytes = 5 * 1024 * 1024;
const maxImagenes = 5;
const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });

function validarImagen(file) {
    const b = file.buffer;
    if (!tipos[file.mimetype]) throw errorHttp(400, 'Sólo se permiten imágenes JPEG, PNG y WebP');
    if (!b || !b.length) throw errorHttp(400, 'La imagen está vacía');
    if (b.length > maxBytes) throw errorHttp(413, 'Cada imagen debe pesar como máximo 5 MiB');
    const valida = file.mimetype === 'image/jpeg'
        ? b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b.subarray(-2).equals(Buffer.from([0xff, 0xd9]))
        : file.mimetype === 'image/png'
            ? b.length >= 45 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.toString('ascii', 12, 16) === 'IHDR' && b.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'))
            : b.length >= 20 && b.toString('ascii', 0, 4) === 'RIFF' && b.readUInt32LE(4) === b.length - 8 && b.toString('ascii', 8, 12) === 'WEBP' && ['VP8 ', 'VP8L', 'VP8X'].includes(b.toString('ascii', 12, 16));
    if (!valida) throw errorHttp(400, 'El contenido de la imagen no corresponde al formato indicado');
}

const representar = (citaId, historialId, id) => ({
    id, imagen: `/citas/${citaId}/historial/${historialId}/evidencias/${id}`
});

async function guardar(connection, citaId, historialId, files, creados) {
    const evidencias = [];
    if (files.length) await fs.mkdir(directorio, { recursive: true });
    for (const file of files) {
        const nombre = `${randomUUID()}.${tipos[file.mimetype]}`;
        const handle = await fs.open(path.join(directorio, nombre), 'wx', 0o600);
        creados.push(nombre); // Incluso un fallo de escritura debe retirar este archivo.
        try { await handle.writeFile(file.buffer); } finally { await handle.close(); }
        const [resultado] = await connection.query('INSERT INTO evidencias (historial_id, imagen) VALUES (?, ?)', [historialId, nombre]);
        evidencias.push(representar(citaId, historialId, resultado.insertId));
    }
    return evidencias;
}

async function limpiar(creados) {
    const errores = [];
    for (const nombre of creados) {
        if (!nombreValido.test(nombre)) throw new Error('Nombre de evidencia no válido para limpieza');
        try { await fs.unlink(path.join(directorio, nombre)); }
        catch (error) { if (error.code !== 'ENOENT') errores.push(error); }
    }
    if (errores.length) throw new AggregateError(errores, 'No se pudieron retirar todas las evidencias de la solicitud');
}

module.exports = { directorio, tipos, nombreValido, maxBytes, maxImagenes, validarImagen, representar, guardar, limpiar };
