import { expect, test } from 'bun:test'
import { parseCliArgs } from '../cli/args'
import { meter } from '../tui/progress'
import { clean, resolveTheme, wrap } from '../tui/screen'

test('обычный вывод сохраняет интерактивный режим', () => {
  const options = parseCliArgs(['--plain'])
  expect(options.plain).toBe(true)
  expect(options.nonInteractive).toBeFalsy()
})

test('отрисовка учитывает ширину символов и удаляет управляющие коды', () => {
  expect(wrap('日a🇸🇬б', 3)).toEqual(['日a', '🇸🇬б'])
  expect(clean('\x1B[31mтекст\x1B[0m\nещё')).toBe('текст ещё')
  expect(meter(0, 0, 2)).toBe('┄┄  0%')
  expect(meter(3, 6, 2)).toBe('━┄  50%')
})

test('тема следует за терминалом, если не задана вручную', () => {
  expect(resolveTheme('light')).toBe('light')
  expect(resolveTheme('dark')).toBe('dark')
  expect(resolveTheme(null)).toBe('dark')
  expect(resolveTheme('light', 'dark')).toBe('dark')
  expect(resolveTheme('dark', 'light')).toBe('light')
  expect(resolveTheme('light', 'unknown')).toBe('light')
})
