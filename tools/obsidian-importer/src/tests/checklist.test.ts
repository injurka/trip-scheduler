import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { parseObsidianChecklists } from '../parsers/checklist'

function parseChecklistFile(content: string) {
  const dir = mkdtempSync(join(tmpdir(), 'checklist-test-'))
  const file = join(dir, 'Что попробовать и купить.md')
  writeFileSync(file, content, 'utf-8')
  try {
    return parseObsidianChecklists(file)
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('checklist tab groups', () => {
  it('groups tasks that sit directly under a tab header', () => {
    const parsed = parseChecklistFile([
      '# 🎯 Что попробовать и купить',
      '',
      '## 🌿 Must-Do · Впечатления',
      '',
      '- [ ] **Набережные Marina Bay** — посмотреть.',
      '- [ ] **Ботанический сад** — пройти.',
      '',
      '## 🛍️ Must-Buy · Чай и сувениры',
      '',
      '- [ ] **Копи** — купить.',
    ].join('\n'))

    const mustDoGroups = (parsed.groups ?? []).filter(group => group.type === 'must-do')
    const mustBuyGroups = (parsed.groups ?? []).filter(group => group.type === 'must-buy')
    expect(mustDoGroups.map(group => group.name)).toEqual(['Впечатления'])
    expect(mustBuyGroups.map(group => group.name)).toEqual(['Шопинг'])
    expect((parsed.items ?? []).every(item => item.groupId)).toBe(true)
    expect((parsed.items ?? []).filter(item => item.type === 'must-do')).toHaveLength(2)
  })

  it('keeps H3 subgroups for Must-Try without adding an empty tab group', () => {
    const parsed = parseChecklistFile([
      '# 🎯 Что попробовать и купить',
      '',
      '## 🍜 Must-Try · Гастрономия',
      '',
      '### Сингапур · Little India',
      '',
      '- [ ] **Кая-тосты** — завтрак.',
    ].join('\n'))

    const groups = (parsed.groups ?? []).filter(group => group.type === 'must-try')
    expect(groups.map(group => group.name)).toEqual(['Сингапур · Little India'])
    expect((parsed.items ?? [])[0]?.groupId).toBe(groups[0]?.id)
  })
})
