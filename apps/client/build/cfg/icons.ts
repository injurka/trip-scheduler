import type Icons from 'unplugin-icons/vite'
import { resolve } from 'node:path'
import { FileSystemIconLoader } from 'unplugin-icons/loaders'
import { srcDir } from '../paths.ts'

export const iconsCfg: Parameters<typeof Icons>[0] = {
  compiler: 'vue3',
  autoInstall: true,
  customCollections: {
    custom: FileSystemIconLoader(resolve(srcDir, 'assets/svg'), svg => svg.replace(/\.svg$/, '')),
  },
}
