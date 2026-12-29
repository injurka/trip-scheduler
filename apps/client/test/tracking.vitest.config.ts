import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/tracking-*.spec.ts'], maxWorkers: 1 },
})
