import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const outputDirectory = resolve('dist');
const manifestPath = join(outputDirectory, 'manifest.webmanifest');
const workerPath = join(outputDirectory, 'sw.js');
const htmlPath = join(outputDirectory, 'index.html');

assert(existsSync(manifestPath), 'No se generó el Web App Manifest.');
assert(existsSync(workerPath), 'No se generó el Service Worker.');
assert(existsSync(htmlPath), 'No se generó el shell de la aplicación.');

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
assert.equal(manifest.name, 'FixGo');
assert.equal(manifest.short_name, 'FixGo');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.theme_color, '#1769AA');
assert.equal(manifest.background_color, '#F3F5F5');

for (const icon of manifest.icons) {
  const iconPath = join(outputDirectory, icon.src.replace(/^\//, ''));
  assert(existsSync(iconPath), `Falta el icono ${icon.src}.`);
  const metadata = await sharp(iconPath).metadata();
  const [width, height] = icon.sizes.split('x').map(Number);
  assert.equal(metadata.width, width, `Ancho incorrecto: ${icon.src}`);
  assert.equal(metadata.height, height, `Alto incorrecto: ${icon.src}`);
}

assert(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any'));
assert(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'));
assert(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));

const serviceWorker = readFileSync(workerPath, 'utf8');
assert(serviceWorker.includes('precacheAndRoute'), 'El Service Worker no contiene el precache estático.');
assert(serviceWorker.includes('NavigationRoute'), 'No se configuró fallback de navegación SPA.');
const precachedUrls = [...serviceWorker.matchAll(/url:"([^"]+)"/g)].map((match) => match[1]);
assert(precachedUrls.length > 0, 'El precache está vacío.');
assert(precachedUrls.every((url) => !url.startsWith('api/')), 'Se encontró una API en el precache.');
assert.equal((serviceWorker.match(/registerRoute\(/g) || []).length, 1, 'Hay rutas de caché dinámicas inesperadas.');
assert(serviceWorker.includes('denylist:[/^\\/api\\//]'), 'El fallback de navegación no excluye /api/.');

const html = readFileSync(htmlPath, 'utf8');
assert(html.includes('manifest.webmanifest'), 'El HTML no enlaza el manifest.');
assert(html.includes('apple-touch-icon.png'), 'Falta el icono de iOS.');
assert(html.includes('fixgo-favicon.png'), 'Falta el favicon de FixGo.');

console.log(`PWA verificada: manifest, ${manifest.icons.length} iconos, shell estático y ${precachedUrls.length} recursos en precache; sin caché dinámica de API.`);
