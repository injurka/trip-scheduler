import { resolve } from 'node:path'
import process from 'node:process'
import { defineConfig, mergeConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { clientDir } from './paths.ts'
import { getVendorChunkName } from './vendor-chunks.ts'
import { sharedConfig } from './vite.shared.ts'

const host = process.env.TAURI_DEV_HOST

export default mergeConfig(sharedConfig, defineConfig({
  base: './',
  clearScreen: false,
  plugins: [
    // The WebView loads its assets from the native bundle.
    VitePWA({ disable: true }),
  ],
  server: {
    host: host || true,
    strictPort: true,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    outDir: resolve(clientDir, 'dist-tauri'),
    rollupOptions: {
      output: { manualChunks: getVendorChunkName },
    },
  },
}))
