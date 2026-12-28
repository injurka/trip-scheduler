import type { DayProgress } from '../lib/import-plan'
import type { Row } from './screen'
import process from 'node:process'
import { getGeocodeStats } from '../lib/geocode'
import { clean, screen, wrap } from './screen'

export function meter(done: number, total: number, width: number) {
  const ratio = total ? Math.min(1, done / total) : 0
  const n = Math.round(ratio * width)
  return `${'━'.repeat(n) + '┄'.repeat(width - n)}  ${Math.floor(ratio * 100)}%`
}

export async function withProgress<T>(
  title: string,
  total: number,
  preparing: boolean,
  run: (hooks: { onLog: (message: string) => void, onDay?: (day: DayProgress) => void, activity: (title: string, failed: boolean) => void }) => Promise<T>,
) {
  const ui = await screen()
  if (!ui)
    return run({ onLog: message => console.log(message), activity() {} })

  const started = Date.now()
  const journal: string[] = []
  const warnings: string[] = []
  let offset = 0
  let filtered = false
  let done = 0
  let failed = 0
  let day: DayProgress | undefined
  let current = ''
  const clock = () => {
    const sec = Math.floor((Date.now() - started) / 1000)
    return [Math.floor(sec / 60), sec % 60].map(n => String(n).padStart(2, '0')).join(':')
  }
  function log(message: string) {
    const line = clean(message)
    if (!line)
      return
    const warning = /⚠|❌/.test(line)
    const entry = `${clock()}  ${line}`
    if (warning)
      warnings.push(entry)
    if (offset && (!filtered || warning))
      offset++
    journal.push(entry)
    if (!message.startsWith(' ') && !warning)
      current = line
  }
  ui.listen((key) => {
    if (key.ctrl && key.name === 'c') {
      void ui.close().then(() => process.exit(130))
      return
    }
    if (key.name === 'w' || key.name === 'tab') {
      filtered = !filtered
      offset = 0
    }
    if (key.name === 'up')
      offset++
    if (key.name === 'down')
      offset = Math.max(0, offset - 1)
    if (key.name === 'end')
      offset = 0
    ui.draw()
  })
  ui.show((w, h) => {
    const geo = getGeocodeStats()
    const rows: Row[] = [
      [clock() + (preparing ? '   /   ПОДГОТОВКА ПЛАНА' : '   /   ЗАГРУЗКА В TRIP SCHEDULER'), 'info'],
      [clean(title)],
      [''],
      [clean(day?.title || current) || 'Обработка…', 'accent'],
    ]
    if (total)
      rows.push([`${meter(done, total, Math.max(1, Math.min(52, w - 24)))}   ${done}/${total}${preparing ? ' дн.' : ' акт.'}`, 'accent'])
    if (day) {
      if (w >= 70 && h >= 18) {
        const half = Math.floor(w / 2)
        const pair = (left: string, right: string) => `  ${left.padEnd(half - 2)}│  ${right}`
        rows.push([''], [pair('РАЗБОР ДНЕЙ', 'ГЕОКОДИРОВАНИЕ'), 'accent', 'highlight'], [pair(`Из кеша       ${day.llm.fromCache}`, `Из кеша        ${geo.cacheHits}`), 'info', 'panel'], [pair(`Через LLM     ${day.llm.generated}`, `Запросы        ${geo.networkRequests}`), 'info', 'panel'], [pair(`Парсер        ${day.llm.fallback}`, `Отклонено      ${geo.resultsRejected + geo.cacheRejected}`), 'info', 'panel'], [''])
      }
      else {
        rows.push([`ИИ    кеш ${day.llm.fromCache}   LLM ${day.llm.generated}   парсер ${day.llm.fallback}`, 'info'], [`Гео   кеш ${geo.cacheHits}   сеть ${geo.networkRequests}   ошибки ${geo.networkErrors}`, 'info'])
      }
    }
    else if (!preparing) {
      rows.push([`Активности   успешно ${done - failed}   ошибки ${failed}`, failed ? 'warning' : 'info'])
    }
    const list = filtered ? warnings : journal
    const count = Math.max(1, h - rows.length - 3)
    offset = Math.min(offset, Math.max(0, list.length - 1))
    rows.push([`${filtered ? 'Предупреждения' : 'Журнал'}  ·  ${list.length}     ⚠ ${warnings.length}${offset ? `   ↑ ${offset}` : ''}`, 'warning', 'journal'])
    const lines: Row[] = []
    for (let i = list.length - offset - 1; i >= 0 && lines.length < count; i--) {
      const entry = list[i]
      const color = /⚠|❌/.test(entry) ? 'warning' : 'muted'
      lines.unshift(...wrap(entry, w).map((s): Row => [s, color]))
    }
    rows.push(...lines.slice(-count))
    while (rows.length < h - 1) rows.push([''])
    rows.push(['↑↓ журнал  End вниз  Tab фильтр  Ctrl+C стоп', 'accent'])
    return rows
  })
  const timer = setInterval(ui.draw, 180)
  try {
    return await run({
      onLog: log,
      onDay(progress) {
        day = progress
        done = progress.done
      },
      activity(label, error) {
        current = label
        done++
        if (error)
          failed++
      },
    })
  }
  finally {
    clearInterval(timer)
    await ui.close()
    for (const warning of warnings) console.warn(warning)
  }
}
