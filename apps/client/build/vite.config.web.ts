import { createRequire } from 'node:module'
import path, { resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import React from '@vitejs/plugin-react'
import Vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Icons from 'unplugin-icons/vite'
import { defineConfig } from 'vite'
import { compression as Compression } from 'vite-plugin-compression2'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from '../package.json' with { type: 'json' }
import { autoImportOptionsCfg } from './cfg/auto-import.ts'
import { iconsCfg } from './cfg/icons.ts'
import { pwaCfg } from './cfg/pwa.ts'
import { resolveAppVersion, visualizerPlugin } from './lib/helpers.ts'
import { postcssHoverMedia } from './lib/postcss-hover-media.ts'
import { buildStaticPages } from './lib/static-pages.ts'
import { travelSkills } from './lib/travel-skills.ts'

const require = createRequire(import.meta.url)
const appVersion = resolveAppVersion(packageJson.version)
const mockApi: Record<string, string> = process.env.MOCK_API === 'true'
  ? { 'import.meta.env.VITE_MOCK_API': JSON.stringify('true') }
  : {}

export default defineConfig({
  base: '/',
  root: resolve(import.meta.dirname, '../src/renderer'),
  publicDir: resolve(import.meta.dirname, '../public'),
  envDir: '../..',
  define: {
    ...mockApi,
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  optimizeDeps: {
    include: ['vue', 'vue-router', 'pinia', '@vueuse/core', '@vueuse/head'],
  },
  plugins: [
    travelSkills(),
    buildStaticPages(() => ({
      envDir: '../..',
      define: mockApi,
      // Static page rendering uses a separate Vite server without SPA or PWA plugins.
      optimizeDeps: { noDiscovery: true, include: [] },
      root: resolve(import.meta.dirname, '../src/renderer'),
      plugins: [Vue(), AutoImport({ ...autoImportOptionsCfg, dts: false, eslintrc: { enabled: false } })],
      resolve: { alias: { '~': resolve(import.meta.dirname, '../src/renderer') } },
      css: {
        postcss: {
          plugins: [postcssHoverMedia()],
        },
        preprocessorOptions: { scss: { additionalData: `@use '~/assets/scss/_setup.scss' as *;` } },
      },
    })),
    Vue(),
    React(),
    AutoImport(autoImportOptionsCfg),
    Compression({
      algorithms: ['gzip'],
      exclude: [/\.(br)$/, /\.(gz)$/],
    }),
    Compression({
      algorithms: ['brotliCompress'],
      exclude: [/\.(br)$/, /\.(gz)$/],
    }),
    Icons(iconsCfg),
    VitePWA(pwaCfg),
    ...visualizerPlugin('renderer'),
  ],
  css: {
    postcss: {
      plugins: [postcssHoverMedia()],
    },
    preprocessorOptions: {
      scss: {
        additionalData: `@use '~/assets/scss/_setup.scss' as *;`,
      },
    },
  },
  server: {
    host: true,
    port: 1420,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '^/static(?:/|$)': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  resolve: {
    dedupe: ['vue', 'vue-router', 'pinia', 'react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    alias: {
      '~': fileURLToPath(new URL('../src/renderer', import.meta.url)),
      '@limiteddissolve/kit-image-viewer': resolve(import.meta.dirname, '../../../packages/kit-image-viewer/src/index.ts'),
      'react': path.dirname(require.resolve('react/package.json')),
      'react-dom': path.dirname(require.resolve('react-dom/package.json')),
    },
  },
  build: {
    cssCodeSplit: true,
    outDir: resolve(import.meta.dirname, '../dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, '../src/renderer/index.html'),
      },
    },
  },
})
