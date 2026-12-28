import type { KeyEvent } from '@opentui/core'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'

const palettes = {
  dark: {
    background: '#0c1423',
    panel: '#182940',
    highlight: '#163740',
    journal: '#242538',
    text: '#edf4ff',
    muted: '#97aac5',
    accent: '#64e6c1',
    info: '#91baff',
    warning: '#ffcb79',
  },
  light: {
    background: '#faf9f5',
    panel: '#e5edf5',
    highlight: '#d3eee7',
    journal: '#f9ebd2',
    text: '#1b293c',
    muted: '#47586a',
    accent: '#006354',
    info: '#24538c',
    warning: '#834600',
  },
}

export function resolveTheme(mode: 'light' | 'dark' | null, override?: string) {
  return override === 'light' || override === 'dark' ? override : mode ?? 'dark'
}

export type Row = [string, ('text' | 'muted' | 'accent' | 'info' | 'warning')?, ('background' | 'panel' | 'highlight' | 'journal')?]
export type View = (width: number, height: number) => Row[]
let enabled = false

export function configureTui(plain: boolean) {
  enabled = !plain && !!process.stdin.isTTY && !!process.stdout.isTTY && process.env.TERM !== 'dumb'
}

export function clean(text: string) {
  // eslint-disable-next-line no-control-regex
  return stripVTControlCharacters(text).replace(/[\x00-\x1F\x7F-\x9F]/g, ' ').trim()
}

const segmenter = new Intl.Segmenter()

export function wrap(text: string, width: number) {
  const lines: string[] = []
  let line = ''
  let size = 0
  for (const { segment } of segmenter.segment(clean(text))) {
    const next = Bun.stringWidth(segment)
    if (size + next > width && line) {
      lines.push(line)
      line = ''
      size = 0
    }
    line += segment
    size += next
  }
  return [...lines, line]
}

export async function screen() {
  if (!enabled || process.stdout.columns < 48 || process.stdout.rows < 14)
    return
  try {
    const { createCliRenderer, TextRenderable, StyledText, fg, bg } = await import('@opentui/core')
    const renderer = await createCliRenderer({
      screenMode: 'alternate-screen',
      consoleMode: 'disabled',
      useMouse: false,
      exitOnCtrlC: false,
    })
    const override = process.env.OBSIDIAN_IMPORTER_THEME
    if (override !== 'light' && override !== 'dark')
      await renderer.waitForThemeMode(100)
    let palette = palettes[resolveTheme(renderer.themeMode, override)]
    renderer.setBackgroundColor(palette.background)
    const body = new TextRenderable(renderer, { wrapMode: 'none', width: '100%', height: '100%' })
    renderer.root.add(body)
    let view: View = () => []
    function draw() {
      const width = Math.max(8, renderer.width - 6)
      const rows = view(width, Math.max(1, renderer.height - 4))
      const frame: Row[] = [
        ['  ◈   TRIP SCHEDULER    /    OBSIDIAN IMPORTER', 'accent', 'panel'],
        [''],
        ...rows,
      ]
      body.content = new StyledText(frame.map(([line, color = 'text', fill = 'background'], i) => {
        let value = `   ${line}`
        if (Bun.stringWidth(value) > width + 3)
          value = `${wrap(value, width + 2)[0]}…`
        return bg(palette[fill])(fg(palette[color])(value + ' '.repeat(Math.max(0, renderer.width - Bun.stringWidth(value) - 1)) + (i === frame.length - 1 ? '' : '\n')))
      }))
    }
    renderer.on('theme_mode', () => {
      const next = palettes[resolveTheme(renderer.themeMode, override)]
      if (next === palette)
        return
      palette = next
      renderer.setBackgroundColor(palette.background)
      draw()
    })
    renderer.on('resize', draw)
    return {
      show(next: View) {
        view = next
        draw()
      },
      draw,
      listen(handle: (key: KeyEvent) => void) {
        renderer.keyInput.on('keypress', handle)
      },
      async close() {
        renderer.destroy()
        await renderer.closed
      },
    }
  }
  catch (error) {
    enabled = false
    console.warn('OpenTUI недоступен, включён обычный CLI.', error)
  }
}
