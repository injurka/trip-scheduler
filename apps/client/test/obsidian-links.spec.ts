import { Schema } from '@milkdown/kit/prose/model'
import { EditorState } from '@milkdown/kit/prose/state'
import { EditorView } from '@milkdown/kit/prose/view'
import { Marked } from 'marked'
import { describe, expect, it, vi } from 'vitest'
import { noteDecorations } from '../src/renderer/components/01.kit/kit-inline-md-editor/lib/obsidian-decorations'
import { displayObsidianLabels, followNoteLink } from '../src/renderer/components/01.kit/kit-markdown-viewer/ui/obsidian-links'
import { tripDayQuery } from '../src/renderer/components/05.modules/trip-info/composables/trip-day-link'

function render(markdown: string, resolve?: Parameters<typeof displayObsidianLabels>[1]) {
  const html = new Marked().parse(markdown, { async: false })
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  displayObsidianLabels(body, resolve)

  return body
}

describe('obsidian note labels in trip descriptions', () => {
  it('displays the alias and keeps surrounding punctuation', () => {
    const body = render('Дальше — [[03 Чэнду (пт) ✈️ Пересадка в Чэнду|день 03]].')
    expect(body.textContent?.trim()).toBe('Дальше — день 03.')
  })

  it('supports multiple notes, paths and headings', () => {
    expect(render('[[План/Отель.md#Заезд]], [[#Билеты]] и [[Парк| сад ]]').textContent?.trim()).toBe('Отель, Билеты и сад')
  })

  it('preserves embeds, code, Markdown links and incomplete syntax', () => {
    const body = render('![[photo.jpg|300]] `[[Код|код]]` [Карта](https://example.org) [[текст')
    expect(body.textContent?.trim()).toBe('![[photo.jpg|300]] [[Код|код]] Карта [[текст')
    expect(body.querySelector('a')?.getAttribute('href')).toBe('https://example.org')
  })
})

describe('trip day navigation', () => {
  const days = [{ id: 'one' }, { id: 'two' }, { id: 'three' }]

  it('navigates by the target filename even with an unrelated alias', () => {
    const navigate = vi.fn()
    function resolve(title: string) {
      const query = tripDayQuery(title, days)

      if (query)
        return { href: `?day=${query.day}&view=${query.view}`, navigate: () => navigate(query) }
    }
    const body = render('См. [[План/03 Чэнду (пт) ✈️ Пересадка в Чэнду.md#Рейс|завтра]], [[День 02]] и [[Отели|день 03]].', resolve)
    const links = body.querySelectorAll('a')
    expect(links).toHaveLength(2)
    expect(links[0]?.getAttribute('href')).toBe('?day=three&view=plan')
    expect(links[0]?.textContent).toBe('завтра')
    expect(links[1]?.getAttribute('href')).toBe('?day=two&view=plan')
    body.addEventListener('click', event => followNoteLink(event, resolve))
    links[0]!.click()
    expect(navigate).toHaveBeenCalledWith({ day: 'three', view: 'plan' })
  })

  it('ignores absent days and unrelated numbered notes', () => {
    for (const title of ['День 0', '04 Город (сб)', '03 Документы', 'Отели'])
      expect(tripDayQuery(title, days)).toBeUndefined()
  })
})

it('renders note aliases without changing editable Markdown or code', () => {
  const schema = new Schema({
    nodes: { doc: { content: 'text*' }, text: {} },
    marks: { inlineCode: { toDOM: () => ['code', 0] } },
  })
  const text = '[[04 Сингапур (сб) 🛬 Прилёт и Marina Bay|Кая и кофе у The Pod]], [[Путь/Финансы.md]]'
  const doc = schema.node('doc', null, [schema.text(text), schema.text('[[Код]]', [schema.mark('inlineCode')])])
  const view = new EditorView(null, {
    state: EditorState.create({ doc }),
    editable: () => false,
    decorations: state => noteDecorations(state.doc, title => title === 'Финансы' ? { href: '#note-1', navigate: vi.fn() } : undefined),
  })

  try {
    expect(view.dom.querySelector('a')?.getAttribute('href')).toBe('#note-1')
    expect(view.dom.querySelector('a')?.textContent).toBe('Финансы')
    expect(view.dom.querySelector('.ProseMirror-widget')?.textContent).toBe('Кая и кофе у The Pod')
    expect(view.dom.querySelectorAll('.obsidian-source')).toHaveLength(2)
    expect(view.dom.querySelector('code')?.textContent).toBe('[[Код]]')
    expect(view.state.doc.textContent).toBe(`${text}[[Код]]`)
  }
  finally {
    view.destroy()
  }
})
