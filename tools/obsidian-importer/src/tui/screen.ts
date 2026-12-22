import type { KeyEvent } from '@opentui/core'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'

export const mint = '#64e6c1'
export const sky = '#91baff'
export const amber = '#ffcb79'
export const muted = '#97aac5'
export const white = '#edf4ff'
export type Row = [string, string?, string?]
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
      backgroundColor: '#0c1423',
    })
    const body = new TextRenderable(renderer, { wrapMode: 'none', width: '100%', height: '100%' })
    renderer.root.add(body)
    let view: View = () => []
    function draw() {
      const width = Math.max(8, renderer.width - 6)
      const rows = view(width, Math.max(1, renderer.height - 4))
      const frame: Row[] = [
        ['  ◈   TRIP SCHEDULER    /    OBSIDIAN IMPORTER', mint, '#182940'],
        [''],
        ...rows,
      ]
      body.content = new StyledText(frame.map(([line, color = white, fill = '#0c1423'], i) => {
        let value = `   ${line}`
        if (Bun.stringWidth(value) > width + 3)
          value = `${wrap(value, width + 2)[0]}…`
        return bg(fill)(fg(color)(value + ' '.repeat(Math.max(0, renderer.width - Bun.stringWidth(value) - 1)) + (i === frame.length - 1 ? '' : '\n')))
      }))
    }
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
