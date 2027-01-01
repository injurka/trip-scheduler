import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import { defineConfig } from 'vitest/config'
import { clientAliases } from '../build/paths.ts'

export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      imports: [
        'vue',
        'vue-router',
        'pinia',
        {
          '~/shared/composables/use-display': ['useDisplay'],
          '~/shared/composables/use-toast': ['useToast'],
          '~/shared/composables/use-store': ['useAppStore'],
        },
      ],
      dts: false,
    }),
  ],
  resolve: {
    alias: clientAliases,
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: '@use "~/assets/scss/_setup.scss" as *;',
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['test/profile-drawer.spec.ts', 'test/profile-view.spec.ts'],
    maxWorkers: 1,
  },
})
