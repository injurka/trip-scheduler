import type { Row } from './screen'
import prompts from 'prompts'
import { amber, clean, mint, muted, screen, sky, white, wrap } from './screen'

interface Choice { compact?: string, title: string, description?: string, value: string, selected?: boolean }
interface Question {
  type: 'select' | 'multiselect' | 'autocomplete'
  name: string
  message: string
  choices: Choice[]
  initial?: number
  hint?: string
  instructions?: boolean
}

export async function choose(question: Question) {
  const ui = await screen()
  if (!ui)
    return prompts(question)
  const multi = question.type === 'multiselect'
  const search = question.type === 'autocomplete'
  const selected = new Set(question.choices.filter(c => c.selected))
  let query = ''
  let index = question.initial ?? 0
  let choices = question.choices
  try {
    return await new Promise<Record<string, string | string[] | undefined>>((resolve) => {
      ui.show((w, h) => {
        const current = choices[index]
        const header: Row[] = wrap(question.message, w).slice(0, 3).map(s => [s, white])
        header.push([search ? `⌕  ${query || 'Поиск…'}` : multi ? `Выбрано  ${selected.size} / ${choices.length}` : `Пункт  ${index + 1} / ${choices.length}`, sky], [''])
        const detail: Row[] = wrap(current?.description || (current && (current.compact || Bun.stringWidth(current.title) > w - 6) ? current.title : ''), w).slice(0, Math.max(1, h - header.length - 4)).map(s => [s, muted])
        const count = Math.max(1, h - header.length - detail.length - 3)
        const start = Math.max(0, Math.min(index - Math.floor(count / 2), choices.length - count))
        const rows: Row[] = choices.slice(start, start + count).map(c => [
          (current === c ? '› ' : '  ') + (multi ? selected.has(c) ? '◉  ' : '○  ' : ' ') + clean(c.compact ?? c.title),
          current === c ? mint : white,
          current === c ? '#163740' : undefined,
        ])
        if (!choices.length)
          rows.push(['Нет совпадений', amber])
        return [...header, ...rows, [''], ...detail, [''], [multi ? '↑↓  Пробел выбор   Enter далее   Esc отмена' : '↑↓ выбор    Enter далее    Esc отмена', mint]]
      })
      ui.listen((key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          resolve({})
          return
        }
        const current = choices[index]
        if (key.name === 'return' && current) {
          resolve({ [question.name]: multi ? choices.filter(c => selected.has(c)).map(c => c.value) : current.value })
          return
        }
        if (key.name === 'up' || key.name === 'down') {
          index = (index + (key.name === 'up' ? -1 : 1) + choices.length) % (choices.length || 1)
        }
        else if (multi && key.name === 'space') {
          if (selected.has(current))
            selected.delete(current)
          else selected.add(current)
        }
        else if (search) {
          if (key.name === 'backspace')
            query = query.slice(0, -1)
          else if (!key.ctrl && !key.meta && key.sequence.length === 1)
            query += key.sequence
          choices = question.choices.filter(c => c.title.toLowerCase().includes(query.toLowerCase()))
          index = 0
        }
        ui.draw()
      })
    })
  }
  finally {
    await ui.close()
  }
}
