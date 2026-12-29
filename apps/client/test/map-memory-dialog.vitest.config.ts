import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/map-memory-dialog.spec.ts', 'test/memory-export.spec.ts', 'test/track-stop-map.spec.ts'], maxWorkers: 1 },
})
