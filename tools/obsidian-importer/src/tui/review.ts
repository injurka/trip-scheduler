import type { ParsedTripData } from '../types'
import type { Row } from './screen'
import process from 'node:process'
import { computeDayLlmHash, loadLlmCache } from '../lib/cache'
import { clean, screen, wrap } from './screen'

export function previewDays(days: ParsedTripData['days'], model: string) {
  const cache = loadLlmCache()
  return days.map(day => ({
    number: day.dayNumber,
    title: clean(day.title),
    cached: cache.has(computeDayLlmHash(day.rawContent, model)),
  }))
}

export async function review(trip: ParsedTripData, modules: string[], model: string | undefined, prepare: boolean) {
  const ui = await screen()
  if (!ui)
    return
  const force = new Set<number>()
  const hasKey = !!(process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY)
  let cacheOnly = !hasKey
  let index = 0
  try {
    const days = model ? previewDays(trip.days, model) : []
    const confirmed = await new Promise<boolean>((resolve) => {
      ui.show((w, h) => {
        const cached = days.filter(d => d.cached && !force.has(d.number)).length
        const rows: Row[] = [
          [prepare ? 'ПРОВЕРКА   /   ПОДГОТОВКА ПЛАНА' : 'ПРОВЕРКА   /   ПОЛНЫЙ ИМПОРТ', 'info'],
          [`${clean(trip.title)}   ·   ${trip.days.length} дн.`],
          ...wrap(modules.join(' · '), w).map((line): Row => [line, 'muted']),
        ]
        if (model) {
          rows.push([clean(model) + (hasKey ? '' : '   ·   нет ключа AI'), hasKey ? 'info' : 'warning'], [`Кеш  ${cached}    ${cacheOnly ? 'Парсер' : 'Дней для ИИ'}  ${days.length - cached}`, 'accent'])
          const count = Math.max(1, h - rows.length - 4)
          const start = Math.max(0, Math.min(index - Math.floor(count / 2), days.length - count))
          for (const d of days.slice(start, start + count)) {
            const active = days[index] === d
            const hit = d.cached && !force.has(d.number)
            const label = hit ? 'кеш' : cacheOnly ? 'парсер' : force.has(d.number) ? 'заново' : 'LLM'
            rows.push([`${(active ? '› ' : '  ') + label.padEnd(8) + String(d.number).padStart(2, '0')}   ${d.title}`, hit ? 'muted' : 'warning', active ? 'highlight' : undefined])
          }
          if (hasKey)
            rows.push(['↑↓ дни   Пробел заново   A все   C кеш ИИ*', 'info'], ['* Без кеша — парсер. Геокодинг отдельно.', 'muted'])
        }
        else if (modules.includes('Активности')) {
          rows.push(['Встроенный парсер', 'text'])
        }
        rows.push([prepare ? 'Enter  Подготовить план    Esc  Отмена' : 'Enter  Начать импорт    Esc  Отмена', 'accent', 'highlight'])
        return rows
      })
      ui.listen((key) => {
        const day = days[index]
        if (key.name === 'return')
          return resolve(true)
        if (key.name === 'escape' || (key.ctrl && key.name === 'c'))
          return resolve(false)
        if (key.name === 'up')
          index = Math.max(0, index - 1)
        if (key.name === 'down')
          index = Math.min(days.length - 1, index + 1)
        if (hasKey && key.name === 'c') {
          force.clear()
          cacheOnly = !cacheOnly
        }
        if (hasKey && key.name === 'a') {
          cacheOnly = false
          if (force.size === days.length)
            force.clear()
          else days.forEach(d => force.add(d.number))
        }
        if (hasKey && day?.cached && key.name === 'space') {
          cacheOnly = false
          if (force.has(day.number))
            force.delete(day.number)
          else force.add(day.number)
        }
        ui.draw()
      })
    })
    return { confirmed, cacheOnly, force }
  }
  finally {
    await ui.close()
  }
}
