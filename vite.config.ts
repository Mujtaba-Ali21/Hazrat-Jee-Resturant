/// <reference types="vitest/config" />
/**
 * Build settings (Vite).
 *
 *   npm run dev    – runs the app in the browser at http://localhost:5173
 *                    (and on a plugged-in Android phone, see scripts/dev.mjs)
 *   npm run build  – makes the finished app in the "dist" folder. That folder is
 *                    the website (Firebase Hosting) and is also what Capacitor
 *                    copies into the Android and iPhone apps.
 *
 * Firebase settings come from the file `.env` (see README).
 */
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // Relative paths so the same build works in the phone apps and on any website folder.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: true, // also reachable from a phone on the same WiFi (for testing)
    // The native projects get a copy of the website on every `cap sync`; that's not a code change.
    watch: { ignored: ['**/android/**', '**/ios/**'] },
  },
  // Firebase is loaded only when the online backup is switched on. Without this,
  // `npm run dev` finds it late, rebuilds its cache and the app fails with
  // "Failed to fetch dynamically imported module …firebase_app.js".
  optimizeDeps: {
    include: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
  plugins: [
    react(),
    // Website "install to home screen" + offline support. Ignored inside the phone apps.
    VitePWA({
      injectRegister: null, // registered by hand in main.tsx (website only)
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Hazrat Jee POS',
        short_name: 'Hazrat Jee',
        description: 'Orders, kitchen slips and bills for Hazrat Jee Restaurant',
        theme_color: '#0f5b45',
        background_color: '#f0f4f1',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
