const fs = require('node:fs');
const path = require('node:path');
const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const esR2 = () => process.env.TUTORIAL_STORAGE === 'r2';
const configurado = () => (process.env.NODE_ENV !== 'production' && !esR2()) || (esR2() && Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_BUCKET
  && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY));
const clave = archivo => {
  if (!/^[a-f0-9-]{36}\.(?:mp4|webm)$/.test(String(archivo || ''))) throw new Error('Nombre de video inválido');
  return `tutoriales/${archivo}`;
};
let cliente;
function r2() {
  if (!configurado()) throw Object.assign(new Error('Almacenamiento de videos no configurado'), { status: 503 });
  if (!cliente) cliente = new S3Client({ region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
  return cliente;
}

async function guardar(archivo) {
  if (!esR2()) return;
  try {
    await r2().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: clave(archivo.filename),
      Body: fs.createReadStream(archivo.path), ContentType: archivo.mimetype, ContentLength: archivo.size }));
  } finally { await fs.promises.unlink(archivo.path).catch(() => {}); }
}

async function eliminar(archivo, directorio) {
  if (esR2()) await r2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: clave(archivo) }));
  else await fs.promises.unlink(path.join(directorio, archivo));
}

async function urlTemporal(archivo) {
  if (!esR2()) return null;
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: clave(archivo) }), { expiresIn: 1800 });
}

module.exports = { esR2, configurado, guardar, eliminar, urlTemporal };
