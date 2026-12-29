import type { UserConfig } from 'vite'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import React from '@vitejs/plugin-react'
import Vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Icons from 'unplugin-icons/vite'
import { compression as Compression } from 'vite-plugin-compression2'
import packageJson from '../package.json' with { type: 'json' }
import { autoImportOptionsCfg } from './cfg/auto-import.ts'
import { iconsCfg } from './cfg/icons.ts'
import { resolveAppVersion, visualizerPlugin } from './lib/helpers.ts'
import { postcssHoverMedia } from './lib/postcss-hover-media.ts'
import { travelSkills } from './lib/travel-skills.ts'
import { clientAliases, clientDir, srcDir } from './paths.ts'

const require = createRequire(import.meta.url)

export const sharedConfig = {
  root: srcDir,
  publicDir: resolve(clientDir, 'public'),
  envDir: clientDir,
  cacheDir: resolve(clientDir, 'node_modules/.vite'),
  define: {
    __APP_VERSION__: JSON.stringify(resolveAppVersion(packageJson.version)),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  optimizeDeps: {
    include: ['vue', 'vue-router', 'pinia', '@vueuse/core', '@vueuse/head'],
  },
  plugins: [
    travelSkills(),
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
      ...clientAliases,
      'react': dirname(require.resolve('react/package.json')),
      'react-dom': dirname(require.resolve('react-dom/package.json')),
    },
  },
  build: {
    cssCodeSplit: true,
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: { main: resolve(srcDir, 'index.html') },
    },
  },
} satisfies UserConfig
