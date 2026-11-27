import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: {
        id: '/',
        name: 'FixGo',
        short_name: 'FixGo',
        description: 'Plataforma para conectar clientes con talleres y dar seguimiento a servicios automotrices.',
        lang: 'es-MX',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#1769AA',
        background_color: '#F3F5F5',
        categories: ['business', 'lifestyle', 'utilities'],
        icons: [
          { src: '/fixgo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/fixgo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/fixgo-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,ico,png,webp,woff2}'],
        globIgnores: ['**/fixgo-icon.svg', '**/fixgo-maskable.svg', '**/favicon.svg', '**/icons.svg'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
})
