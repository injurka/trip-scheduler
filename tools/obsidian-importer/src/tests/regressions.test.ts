import type { Transport } from '../lib/transport'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'
import { parseCliArgs } from '../cli/args'
import { buildImageIndex } from '../lib/image-indexer'
import { importTripFolderCore } from '../lib/import-trip'
import { parseTransportMarkdown } from '../parsers/booking'
import { detectPriorityFromText, parseObsidianChecklists } from '../parsers/checklist'
import { parseDayMetaFromMarkdown } from '../parsers/day-meta'
import { parseObsidianFinances } from '../parsers/finances'
import { resolveValidationScopeContext, validateObsidianVault } from '../validator'

const temporaryDirectories: string[] = []

function temporaryDirectory(prefix: string): string {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0))
    rmSync(directory, { recursive: true, force: true })
})

describe('importer regressions', () => {
  it('keeps location metadata out of descriptions and resource links', () => {
    const directory = temporaryDirectory('obsidian-map-metadata-')
    const file = join(directory, 'Чек-лист.md')
    writeFileSync(file, [
      '## Кофе',
      '- [ ] **Кофейня:** попробовать фильтр',
      '  - *Локация:* [Кофейня](https://www.google.com/maps?q=24.155,120.657)',
      '  - *Совет:* [Кофейня](https://www.google.com/maps?q=24.155,120.657) — заказать у стойки',
      '  - *Сайт:* [Меню](https://example.com/menu)',
      '- [ ] Пирожные',
      '  - *Где покупать:* [Пекарня](https://www.google.com/maps?q=24.1,120.6)',
      '- [ ] **Ещё место:** [Первый вариант](https://www.google.com/maps?q=25,121)',
      '  - *Локация:* [Выбранное место](https://www.google.com/maps?q=24,120)',
      '- [ ] **Без выбора:** [Первый вариант](https://www.google.com/maps?q=25,121)',
      '  - *Локация:* Заведение пока не выбрано',
    ].join('\n'))
    const { items = [] } = parseObsidianChecklists([file])
    expect(items[0].locationCoords).toEqual({ lat: 24.155, lon: 120.657 })
    expect(items[0].link).toBe('https://example.com/menu')
    expect(items[0].description).not.toContain('Локация:')
    expect(items[0].description).not.toContain('google.com/maps')
    expect(items[0].description).toContain('заказать у стойки')
    expect(items[1].location).toBe('Пекарня')
    expect(items[1].link).toBeUndefined()
    expect(items[2].locationCoords).toEqual({ lat: 24, lon: 120 })
    expect(items[3].locationCoords).toBeUndefined()
  })

  it('imports checklist map coordinates from location links and keeps plain locations', () => {
    const directory = temporaryDirectory('obsidian-location-')
    const file = join(directory, 'Чек-лист.md')
    writeFileSync(file, [
      '## Еда',
      '- [ ] Бэнто',
      '  - *Где пробовать:* [Fenqihu Hotel (奮起湖大飯店)](https://www.google.com/maps?q=23.504,120.695); заказать на месте',
      '- [ ] Чай',
      '  - *Локация:* *Чайный магазин*',
      '- [ ] Кофе — **Место:** [Кафе](https://www.google.com/maps?q=0,0)',
    ].join('\n'))
    const { items = [] } = parseObsidianChecklists([file])
    expect(items[0].location).toBe('Fenqihu Hotel (奮起湖大飯店)')
    expect(items[0].locationCoords).toEqual({ lat: 23.504, lon: 120.695 })
    expect(items[1].location).toBe('Чайный магазин')
    expect(items[1].locationCoords).toBeUndefined()
    expect(items[2].locationCoords).toEqual({ lat: 0, lon: 0 })
  })

  it('uses explicit checklist priority before keyword heuristics', () => {
    for (const priority of [1, 2, 3, 4, 5] as const) {
      expect(detectPriorityFromText(`[P${priority}] Критически важно, строго обязательно!`)).toBe(priority)
    }
    expect(detectPriorityFromText('❌ Запрещено')).toBe(5)
    expect(detectPriorityFromText('Важно')).toBe(4)
  })

  it('shortens readiness deadlines without changing source-based group identities', () => {
    const directory = temporaryDirectory('obsidian-timeline-')
    const file = join(directory, 'Контрольный таймлайн готовности.md')
    const titles = [
      'За 45–30 дней до вылета (T-45d / T-30d) — eVisa и Отели',
      'За 28 дней до поездки (T-28d) — Критический день поездов THSR и TRA!',
      'За 14 дней до вылета (T-14d)',
      'За 7 дней до вылета (T-7d)',
      'За 3 дня до вылета (T-3d)',
      'За 24 часа до вылета (T-24h)',
      'В день вылета (День 01)',
      'Документы (оригиналы) — проверить',
    ]
    writeFileSync(file, titles.map(title => `### ${title}\n- [ ] Проверить`).join('\n'))
    const parsed = parseObsidianChecklists([file])
    expect(parsed.groups!.map(group => group.name)).toEqual([
      'За 45–30 дней до вылета',
      'За 28 дней до поездки',
      'За 14 дней до вылета',
      'За 7 дней до вылета',
      'За 3 дня до вылета',
      'За 24 часа до вылета',
      'В день вылета',
      titles[7],
    ])
    writeFileSync(file, `## ${titles[0]}\n- [x] Проверить`)
    const h2 = parseObsidianChecklists([file])
    expect(h2.groups![0].name).toBe('За 45–30 дней до вылета')
    expect(h2.groups![0].id).toBe(parsed.groups![0].id)
    expect(h2.items![0].id).toBe(parsed.items![0].id)
    const regularFile = join(directory, 'Подготовка.md')
    writeFileSync(regularFile, `## ${titles[0]}\n- [ ] Проверить`)
    expect(parseObsidianChecklists([regularFile]).groups![0].name).toBe(titles[0])
  })

  it('rejects unknown CLI options and missing values', () => {
    expect(() => parseCliArgs(['--non-interactive'])).toThrow('Неизвестная опция')
    expect(() => parseCliArgs(['--dir'])).toThrow('требуется значение')
  })

  it('parses calendar transport dates and does not discard data containing the word маршрут', () => {
    const markdown = `
| Дата...День | Сегмент | Транспорт | Время в пути | Оплата |
| :---: | :--- | :--- | :---: | :--- |
| **30 окт (Пт)** | Аэропорт TPE ➔ Тайбэй | 🚇 Taoyuan Express MRT | 35 мин | EasyCard |
| **06 ноя (Пт)** | THSR Taichung ➔ Sun Moon Lake | 🚌 Шаттл Taiwan Tourist Shuttle 6670 | 1 ч 20 мин | [Официальный маршрут](https://example.com/route) |
`
    const first = parseTransportMarkdown(markdown, '2026-10-29')
    const second = parseTransportMarkdown(markdown, '2026-10-29')

    expect(first).toHaveLength(2)
    expect(first.map(booking => booking.id)).toEqual(second.map(booking => booking.id))
    expect(first[0]).toMatchObject({
      type: 'train',
      data: { departureDateTime: '2026-10-30', departureTimeZone: '+08:00' },
    })
    expect(first[1]).toMatchObject({
      type: 'car',
      data: { pickupDateTime: '2026-11-06', kind: 'bus', pickupTimeZone: '+08:00' },
    })
  })

  it('uses one authoritative summary budget without counting detail tables twice', () => {
    const directory = temporaryDirectory('obsidian-finances-')
    const file = join(directory, 'Финансы.md')
    writeFileSync(file, `
> [!summary]+ Общий бюджет: **195 624 ₽**
> - ✈️ **Международный авиаперелет:** \`62 793 ₽\`
> - 🛂 **Визовый сбор:** \`4 800 ₽\`
> - 🏨 **Проживание:** \`68 511 ₽\`
> - 🚄 **Внутренний транспорт:** \`32 020 ₽\`
> - 🍜 **Ежедневное питание:** \`18 500 ₽\`
> - 🎟️ **Билеты и активности:** \`4 000 ₽\`
> - 🎁 **Сувениры и подарки:** \`5 000 ₽\`

| Статья | Стоимость |
| :--- | :---: |
| Дублирующая авиастрока | 62 793 ₽ |
`)

    const finances = parseObsidianFinances(file)
    expect(finances.transactions).toHaveLength(7)
    expect(finances.transactions.reduce((sum, item) => sum + item.amount, 0)).toBe(195624)
    expect(finances.transactions.find(item => item.amount === 18500)?.categoryId).toBe('cat-food')
    expect(finances.transactions.map(item => item.id)).toEqual(parseObsidianFinances(file).transactions.map(item => item.id))
    expect(finances.settings.totalBudget).toBe(195624)
  })

  it('correctly sets totalBudget, category budget limits, and paid vs planned transaction statuses', () => {
    const directory = temporaryDirectory('obsidian-plan-fact-')
    mkdirSync(join(directory, '03 - Бронирования'), { recursive: true })
    mkdirSync(join(directory, '04 - Финансы'), { recursive: true })

    writeFileSync(join(directory, '03 - Бронирования', 'Отели.md'), `
# Отели
* 🏙️ Отель 1: 5 000 ₽ *(оплачено)*
* 🏨 Отель 2: 10 000 ₽ *(к оплате при заселении)*
`)

    const financesFile = join(directory, '04 - Финансы', 'Финансы.md')
    writeFileSync(financesFile, `
> [!summary]+ Общий бюджет: **30 000 ₽**
> - ✈️ **Международный авиаперелет:** \`15 000 ₽\` *(оплачено)*
> - 🏨 **Проживание:** \`15 000 ₽\`

### ✈️ 1. Международный авиаперелет
* Авиабилеты Москва-Тайбэй: 15 000 ₽ *(оплачено)*
`)

    const finances = parseObsidianFinances(financesFile, directory)
    expect(finances.settings.totalBudget).toBe(30000)
    expect(finances.categories.find(c => c.id === 'cat-flights')?.budgetLimit).toBe(15000)
    expect(finances.categories.find(c => c.id === 'cat-housing')?.budgetLimit).toBe(15000)

    const paidTx = finances.transactions.filter(t => t.status === 'paid')
    const plannedTx = finances.transactions.filter(t => t.status === 'planned')

    expect(paidTx.map(t => t.amount)).toContain(15000)
    expect(paidTx.map(t => t.amount)).toContain(5000)
    expect(plannedTx.map(t => t.amount)).toContain(10000)
  })

  it('marks duplicate image basenames as ambiguous while retaining relative paths', () => {
    const directory = temporaryDirectory('obsidian-images-')
    mkdirSync(join(directory, '_', '01'), { recursive: true })
    mkdirSync(join(directory, '_', '02'), { recursive: true })
    writeFileSync(join(directory, '_', '01', 'same.jpg'), 'one')
    writeFileSync(join(directory, '_', '02', 'same.jpg'), 'two')

    const index = buildImageIndex(directory)
    expect(index.get('same.jpg')).toBe('')
    expect(index.get('_/01/same.jpg')).toBe(join(directory, '_', '01', 'same.jpg'))
    expect(index.get('_/02/same.jpg')).toBe(join(directory, '_', '02', 'same.jpg'))
  })

  it('indexes images under the canonical media root', () => {
    const directory = temporaryDirectory('obsidian-canonical-images-')
    const mediaRoot = '00 - Файлы и документы'
    mkdirSync(join(directory, mediaRoot, '01'), { recursive: true })
    writeFileSync(join(directory, mediaRoot, '01', 'cover.jpg'), 'cover')

    const index = buildImageIndex(directory)

    expect(index.get(`${mediaRoot}/01/cover.jpg`)).toBe(join(directory, mediaRoot, '01', 'cover.jpg'))
    expect(index.get('cover.jpg')).toBe(join(directory, mediaRoot, '01', 'cover.jpg'))
  })

  it('keeps day metadata and checklist identities stable across repeated parsing', () => {
    const day = '> [!TIP]\n> Купить EasyCard\n\n* **09:00 - 10:00** — **Прогулка**:'
    expect(parseDayMetaFromMarkdown(day)).toEqual(parseDayMetaFromMarkdown(day))

    const directory = temporaryDirectory('obsidian-checklist-')
    const file = join(directory, 'Чек-лист.md')
    writeFileSync(file, '## Документы\n- [ ] Паспорт\n  - [ ] Сделать копию')
    expect(parseObsidianChecklists([file])).toEqual(parseObsidianChecklists([file]))
  })

  it('rolls back a programmatic trip when a required import stage fails', async () => {
    const directory = temporaryDirectory('obsidian-core-')
    mkdirSync(join(directory, '02 - Маршрутный план'))
    writeFileSync(join(directory, 'Trip.md'), '# Trip\n\n## 📝 Краткое описание\n\nTest trip description.')
    writeFileSync(join(directory, '02 - Маршрутный план', '01 Day.md'), '* **09:00 - 10:00** — **Walk**:\n  * Description')

    const deletedTrips: string[] = []
    const transport: Transport = {
      createTrip: async payload => ({ id: 'trip-1', title: payload.title }),
      updateTrip: async () => undefined,
      deleteTrip: async (id) => { deletedTrips.push(id) },
      getTripDetails: async () => ({ sections: [] }),
      getDaysByTripId: async () => [],
      createDay: async payload => ({ id: 'day-1', title: payload.title }),
      updateDay: async () => undefined,
      deleteDay: async () => undefined,
      createActivity: async () => { throw new Error('activity write failed') },
      createTripSection: async () => undefined,
      updateTripSection: async () => undefined,
      createNote: async payload => ({ id: 'note-1', title: payload.title }),
      updateNote: async () => undefined,
    }

    const previousCacheDir = process.env.OBSIDIAN_IMPORTER_CACHE_DIR
    process.env.OBSIDIAN_IMPORTER_CACHE_DIR = temporaryDirectory('obsidian-core-cache-')
    try {
      await expect(importTripFolderCore(directory, transport, {
        useLlm: false,
        uploadImages: false,
        geocode: false,
        importNotes: false,
        importSections: false,
      })).rejects.toThrow('activity write failed')
      expect(deletedTrips).toEqual(['trip-1'])
    }
    finally {
      if (previousCacheDir === undefined)
        delete process.env.OBSIDIAN_IMPORTER_CACHE_DIR
      else
        process.env.OBSIDIAN_IMPORTER_CACHE_DIR = previousCacheDir
    }
  })

  it('checks local attachments without treating external Markdown images as missing files', () => {
    const directory = temporaryDirectory('-- Image-links-')
    mkdirSync(join(directory, '02 - Маршрутный план'))
    writeFileSync(join(directory, 'Trip.md'), '# Trip\n')
    writeFileSync(join(directory, '02 - Маршрутный план', '01 City.md'), [
      '* **09:00 - 10:00** — Walk:',
      '    * Description',
      '![Night market](https://thumb.wikimedia.org/example/960px-Photo_%28night%29.jpg)',
      '![Remote](http://example.org/photo.png)',
      '![Remote](//example.org/photo.webp)',
      '![Local](images/missing.jpg)',
      '![[local.png]]',
    ].join('\n'))

    const report = validateObsidianVault(resolveValidationScopeContext(directory), '2026-10-29')
    expect(report.days[0]!.imagesReferenced.sort()).toEqual(['local.png', 'missing.jpg'])
    expect(report.days[0]!.missingImages.sort()).toEqual(['local.png', 'missing.jpg'])
    expect(report.totalImagesMissing).toBe(2)
  })

  it('blocks import when semantic booking dates or budget totals are invalid', () => {
    const directory = temporaryDirectory('-- Invalid-trip-')
    mkdirSync(join(directory, '02 - Маршрутный план'))
    mkdirSync(join(directory, '03 - Бронирования'))
    mkdirSync(join(directory, '04 - Финансы'))
    writeFileSync(join(directory, 'Invalid trip.md'), '# Invalid trip\n\n## 📝 Краткое описание\n\nОписание тестовой поездки.\n')
    writeFileSync(join(directory, '02 - Маршрутный план', '01 City.md'), '* **09:00 - 10:00** — **Walk**:\n  * Description')
    writeFileSync(join(directory, '03 - Бронирования', 'Транспорт.md'), `
| Дата | Сегмент | Транспорт | Время | Оплата |
| :---: | :--- | :--- | :---: | :--- |
| **30 дек** | City A ➔ City B | 🚆 Поезд | 1 час | касса |
`)
    writeFileSync(join(directory, '04 - Финансы', 'Финансы.md'), `
> [!summary]+ Общий бюджет: **2 000 ₽**
> - 🚄 **Транспорт:** \`1 000 ₽\`
`)

    const report = validateObsidianVault(resolveValidationScopeContext(directory), '2026-10-29')
    expect(report.readinessSummary.canImport).toBeFalse()
    expect(report.issues.some(issue => issue.severity === 'error' && issue.category === 'bookings')).toBeTrue()
    expect(report.issues.some(issue => issue.severity === 'error' && issue.category === 'finances')).toBeTrue()
  })

  it('extracts Operational HUD block into day metadata with lightning icon', () => {
    const day = `* **09:00 - 10:00** — Утренняя прогулка:
  * Описание прогулки

---

> [!SUMMARY] ⚡ Оперативный фокус дня (HUD)
> * 🚌 **Посадка:** Остановка First Parking Lot
> * 🧳 **Багаж:** Чемодан в камере хранения

---

## 💰 Финансовые затраты на день
* Итого: ~1 000 ₽
`
    const meta = parseDayMetaFromMarkdown(day)
    const hudBadge = meta.find(m => m.id.includes('hud') || m.title.includes('Оперативный фокус'))
    expect(hudBadge).toBeDefined()
    expect(hudBadge?.title).toBe('Оперативный фокус дня (HUD)')
    expect(hudBadge?.icon).toBe('mdi:lightning-bolt')
    expect(hudBadge?.subtitle).toBe('Режим «Оператора»')
    expect(hudBadge?.content).toContain('First Parking Lot')
  })

  it('accepts activity headlines longer than 80 characters', () => {
    const directory = temporaryDirectory('-- Long-activity-')
    mkdirSync(join(directory, '02 - Маршрутный план'))
    writeFileSync(join(directory, 'Trip.md'), '# Trip\n\n## 📝 Краткое описание\n\nТест длины строки активности.')
    const longLine = '* **10:00 - 12:00** — Очень длинный заголовок активности, превышающий лимит восемьдесят знаков:'
    writeFileSync(join(directory, '02 - Маршрутный план', '01 Day.md'), `${longLine}\n  * Описание`)
    const report = validateObsidianVault(resolveValidationScopeContext(directory), '2026-10-29')
    expect(report.issues.some(i => i.severity === 'warning' && i.category === 'timeline' && i.message.includes('превышает 80 символов'))).toBeFalse()
  })
})
