import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Android push only works when the Firebase config file is in the native project; see registerPush().
    __ANDROID_PUSH__: JSON.stringify(existsSync(new URL('./android/app/google-services.json', import.meta.url))),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Rentee', short_name: 'Rentee', description: 'Car rental marketplace', theme_color: '#1d4ed8', background_color: '#ffffff',
        display: 'standalone', start_url: '/',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
      },
      workbox: { navigateFallbackDenylist: [/^\/api/], globPatterns: ['**/*.{js,css,html,svg,webp}'] },
    }),
  ],
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true, ws: true }, '/socket.io': { target: 'http://localhost:3000', ws: true } } },
});
