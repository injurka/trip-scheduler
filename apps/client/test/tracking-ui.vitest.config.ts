import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: clientAliases },
  test: { environment: 'happy-dom', include: ['test/tracking-control-card.spec.ts', 'test/track-completed-recording.spec.ts', 'test/track-quality.spec.ts', 'test/track-preview-worker.spec.ts', 'test/track-playback-timeline.spec.ts', 'test/track-activity-editor.spec.ts', 'test/track-stop-map.spec.ts', 'test/track-point-popup.spec.ts', 'test/track-route-geometry.spec.ts', 'test/track-correction-drafts.spec.ts', 'test/track-correction-player.spec.ts'], maxWorkers: 1 },
})
