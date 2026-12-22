import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '~': fileURLToPath(new URL('../src/renderer', import.meta.url)) } },
  test: { environment: 'happy-dom', include: ['test/trip-ui.spec.ts', 'test/obsidian-links.spec.ts', 'test/trip-schedule.spec.ts'], maxWorkers: 1 },
})
