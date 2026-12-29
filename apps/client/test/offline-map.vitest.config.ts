import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/offline-map-settings.spec.ts'], maxWorkers: 1 },
})
