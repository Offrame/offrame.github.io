/// <reference types="vitest/config" />
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { rooms } from './scripts/room.ts'
import { APP_NAME } from './src/config.ts'

// GitHub Actions says which repository it is building, and Pages serves it at https://<owner>.github.io/<name>/
const sRepository = process.env.GITHUB_REPOSITORY ?? 'offrame/offrame.github.io'
const [sOwner, sName] = sRepository.split('/')

export default defineConfig({
  // A repository called <owner>.github.io is served at the root
  base: sName.toLowerCase() === `${sOwner.toLowerCase()}.github.io` ? '/' : `/${sName}/`,
  define: { __REPOSITORY__: JSON.stringify(sRepository) },
  plugins: [
    { name: 'app-name', transformIndexHtml: { order: 'pre', handler: (sPage) => sPage.replaceAll('%APP_NAME%', APP_NAME) } },
    rooms(),
    vue(),
    VitePWA({
      // The keeper is ours, in src/sw.ts: a new version does not come in until the person says so
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      // The models weigh too much to come with the app: they only come if they are asked for
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,txt}'], globIgnores: ['ai/**'], rollupFormat: 'iife' },
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Editor de fotos y vídeos que no envía nada a ningún sitio',
        lang: 'es',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#E6E6E6',
        theme_color: '#E6E6E6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: { target: 'es2022' },
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 20_000 },
})
