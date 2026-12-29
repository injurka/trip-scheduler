import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: clientAliases },
  css: { preprocessorOptions: { scss: { additionalData: '@use "~/assets/scss/_setup.scss" as *;' } } },
  test: { environment: 'happy-dom', include: ['test/kit-image.spec.ts', 'test/post-video-thumbnail.spec.ts'], maxWorkers: 1 },
})
