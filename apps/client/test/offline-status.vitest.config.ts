import { defineConfig } from 'vitest/config'
import base from './upload-manager.vitest.config.ts'

export default defineConfig({
  ...base,
  test: { ...base.test, include: ['test/offline-status.spec.ts', 'test/offline-trip.spec.ts', 'test/offline-session.spec.ts', 'test/offline-mobile.spec.ts', 'test/offline-viewer.spec.ts', 'test/offline-sections.spec.ts'] },
})
