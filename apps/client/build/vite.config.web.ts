import { resolve } from 'node:path'
import process from 'node:process'
import Vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import { defineConfig, mergeConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { autoImportOptionsCfg } from './cfg/auto-import.ts'
import { pwaCfg } from './cfg/pwa.ts'
import { buildStaticPages } from './lib/static-pages.ts'
import { clientAliases, clientDir, srcDir } from './paths.ts'
import { sharedConfig } from './vite.shared.ts'

const mockApi: Record<string, string> = process.env.MOCK_API === 'true'
  ? { 'import.meta.env.VITE_MOCK_API': JSON.stringify('true') }
  : {}

export default mergeConfig(sharedConfig, defineConfig({
  base: '/',
  define: mockApi,
  plugins: [
    // Render public pages on a separate Vite server without SPA or PWA plugins.
    buildStaticPages(() => ({
      root: srcDir,
      envDir: clientDir,
      define: { ...sharedConfig.define, ...mockApi },
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [Vue(), AutoImport({ ...autoImportOptionsCfg, dts: false, eslintrc: { enabled: false } })],
      resolve: { alias: clientAliases },
      css: sharedConfig.css,
    })),
    VitePWA(pwaCfg),
  ],
  build: {
    outDir: resolve(clientDir, 'dist'),
  },
}))
