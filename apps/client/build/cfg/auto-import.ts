import type { Options as AutoImportOptions } from 'unplugin-auto-import/types'
import { resolve } from 'node:path'
import IconsResolver from 'unplugin-icons/resolver'
import { clientDir, srcDir } from '../paths.ts'

export const autoImportOptionsCfg: AutoImportOptions = {
  imports: [
    'vue',
    'vue-router',
    'pinia',
    '@vueuse/core',
  ],
  dirs: [
    resolve(srcDir, 'shared/lib'),
    resolve(srcDir, 'shared/types'),
    resolve(srcDir, 'shared/composables'),
    resolve(srcDir, 'shared/constants'),
  ],
  exclude: [
    '**/node_modules/**',
    '**/dist/**',
    '**/dist-tauri/**',
  ],
  resolvers: [
    IconsResolver({
      prefix: 'Icon',
      customCollections: ['custom'],
      enabledCollections: ['mdi'],
    }),
  ],
  dts: resolve(srcDir, 'shared/types/dts/auto-imports.d.ts'),
  vueTemplate: true,
  eslintrc: {
    enabled: true,
    filepath: resolve(clientDir, '.eslintrc-auto-import.json'),
  },
}
