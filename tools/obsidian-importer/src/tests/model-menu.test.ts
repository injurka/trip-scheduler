import { expect, test } from 'bun:test'
import { getBuiltinDefaultConfig } from '../config/loader'

test('конфигурация и встроенное меню предлагают Flash Lite первой и одинаковый набор моделей', async () => {
  const config = await Bun.file(new URL('../../importer.config.json', import.meta.url)).json()
  const builtin = getBuiltinDefaultConfig()
  expect(config.defaultModel).toBe('gemini-3.1-flash-lite')
  expect(builtin.defaultModel).toBe(config.defaultModel)
  expect(config.models).toEqual(builtin.models)
  expect(builtin.models.map(m => m.value)).toEqual([
    builtin.defaultModel,
    'gemini-3.8-flash',
    'claude-haiku-5-5',
    'deepseek-v4.1-flash-1214',
    'qwen3.8-flash',
    'custom',
  ])
})
