import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/route-icons.spec.ts', 'test/metro-map.spec.ts', 'test/overview-map.spec.ts', 'test/today-panel.spec.ts'], maxWorkers: 1 },
})
