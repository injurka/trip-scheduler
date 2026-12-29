import { resolve } from 'node:path'
import { expect, it } from 'bun:test'
import tauri from '../build/vite.config.tauri.ts'
import web from '../build/vite.config.web.ts'

it('builds the same client for the web and Tauri without clearing the other output', async () => {
  const clientDir = resolve(import.meta.dirname, '..')
  const shellDir = resolve(clientDir, '../native/src-tauri')
  const config = await Bun.file(resolve(shellDir, 'tauri.conf.json')).json()

  expect(web.root).toBe(resolve(clientDir, 'src'))
  expect(tauri.root).toBe(web.root)
  expect(web.build?.outDir).toBe(resolve(clientDir, 'dist'))
  expect(tauri.build?.outDir).toBe(resolve(clientDir, 'dist-tauri'))
  expect(resolve(shellDir, config.build.frontendDist)).toBe(tauri.build?.outDir)
  expect(tauri.base).toBe('./')
})
