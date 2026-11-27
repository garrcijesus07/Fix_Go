const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const directorio = path.resolve(process.env.PERFILES_DIR || path.join(__dirname, '../uploads/perfiles'));
const tipos = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const tiposPorExtension = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const nombreValido = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(jpg|png|webp)$/;
const maxBytes = 5 * 1024 * 1024;
const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });

function validarImagen(file) {
    const buffer = file?.buffer;
    if (!tipos[file?.mimetype]) throw errorHttp(400, 'Solo se permiten imagenes JPEG, PNG y WebP');
    if (!buffer?.length) throw errorHttp(400, 'La imagen esta vacia');
    if (buffer.length > maxBytes) throw errorHttp(413, 'La imagen debe pesar como maximo 5 MiB');
    const valida = file.mimetype === 'image/jpeg'
        ? buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff && buffer.subarray(-2).equals(Buffer.from([0xff, 0xd9]))
        : file.mimetype === 'image/png'
            ? buffer.length >= 45 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && buffer.toString('ascii', 12, 16) === 'IHDR' && buffer.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'))
            : buffer.length >= 20 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.readUInt32LE(4) === buffer.length - 8 && buffer.toString('ascii', 8, 12) === 'WEBP' && ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16));
    if (!valida) throw errorHttp(400, 'El contenido de la imagen no corresponde al formato indicado');
}

async function guardar(file) {
    validarImagen(file);
    await fs.mkdir(directorio, { recursive: true });
    const nombre = `${randomUUID()}.${tipos[file.mimetype]}`;
    const handle = await fs.open(path.join(directorio, nombre), 'wx', 0o600);
    try { await handle.writeFile(file.buffer); } finally { await handle.close(); }
    return nombre;
}

async function eliminar(nombre) {
    if (!nombreValido.test(nombre)) throw new Error('Nombre de foto de perfil no valido');
    try { await fs.unlink(path.join(directorio, nombre)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function leer(nombre) {
    if (!nombreValido.test(nombre)) throw errorHttp(404, 'Foto de perfil no encontrada');
    const extension = path.extname(nombre).slice(1);
    try {
        return { buffer: await fs.readFile(path.join(directorio, nombre)), tipo: tiposPorExtension[extension] };
    } catch (error) {
        if (error.code === 'ENOENT') throw errorHttp(404, 'Foto de perfil no encontrada');
        throw error;
    }
}

module.exports = { directorio, tipos, nombreValido, maxBytes, validarImagen, guardar, eliminar, leer };
