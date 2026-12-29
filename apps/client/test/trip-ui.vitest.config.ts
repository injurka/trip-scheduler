import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/trip-ui.spec.ts', 'test/obsidian-links.spec.ts', 'test/trip-schedule.spec.ts'], maxWorkers: 1 },
})
