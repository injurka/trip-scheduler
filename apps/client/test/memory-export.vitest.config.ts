import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  resolve: { alias: clientAliases },
  test: {
    environment: 'happy-dom',
    include: ['test/memory-export.spec.ts', 'test/memory-export-handler.spec.ts'],
    maxWorkers: 1,
  },
})
