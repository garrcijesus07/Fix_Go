import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const publicDirectory = resolve(scriptDirectory, '../public');
const brandLogo = resolve(scriptDirectory, '../src/assets/fixgo-logo-master.png');
const maskableLogo = await sharp(brandLogo).resize(430, 430, { fit: 'contain' }).png().toBuffer();

await Promise.all([
  sharp(brandLogo).resize(192, 192).png().toFile(resolve(publicDirectory, 'fixgo-192.png')),
  sharp(brandLogo).resize(512, 512).png().toFile(resolve(publicDirectory, 'fixgo-512.png')),
  sharp({ create: { width: 512, height: 512, channels: 4, background: '#1769AA' } })
    .composite([{ input: maskableLogo, gravity: 'centre' }])
    .png().toFile(resolve(publicDirectory, 'fixgo-maskable-512.png')),
  sharp({ create: { width: 180, height: 180, channels: 4, background: '#1769AA' } })
    .composite([{ input: await sharp(brandLogo).resize(154, 154, { fit: 'contain' }).png().toBuffer(), gravity: 'centre' }])
    .png().toFile(resolve(publicDirectory, 'apple-touch-icon.png')),
  sharp(brandLogo).resize(48, 48).png().toFile(resolve(publicDirectory, 'fixgo-favicon.png')),
]);

console.log('Iconos PWA FixGo generados en frontend/public.');
