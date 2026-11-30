/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // The manifest lives in public/manifest.json so Capacitor and other tools can reuse it.
      manifest: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'manifest.json'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,json}'],
        // Keep the first visit light on mobile data: the catalogue and the PDF libraries
        // are cached the first time they are used instead of on install.
        globIgnores: ['data/medicines-catalog.json', '**/jspdf*.js', '**/html2canvas*.js', '**/purify*.js', '**/index.es-*.js'],
        navigateFallback: '/index.html',
        // Never cache medicine search or Supabase API traffic: prices must come from the network.
        navigateFallbackDenylist: [/^\/functions\//, /^\/rest\//, /^\/auth\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname === '/data/medicines-catalog.json',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'medicine-catalog', expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url }) => /\/assets\/(jspdf|html2canvas|purify|index\.es)/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'pdf-libs', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'supabase/**/*.test.ts'],
  },
})
