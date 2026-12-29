import { resolve } from 'node:path'

export const clientDir = resolve(import.meta.dirname, '..')
export const srcDir = resolve(clientDir, 'src')
export const clientAliases = {
  '~': srcDir,
  '@limiteddissolve/kit-image-viewer': resolve(clientDir, '../../packages/kit-image-viewer/src/index.ts'),
}
