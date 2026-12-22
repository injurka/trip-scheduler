import type { ActivityPayload, ImportPlan } from '../types'
import type { Row } from './screen'
import { clean, mint, muted, screen, sky, white, wrap } from './screen'

export async function browsePlan(plan: ImportPlan, badges: (activity: ActivityPayload) => string) {
  if (!plan.days.length)
    return false
  const ui = await screen()
  if (!ui)
    return false
  let index = 0
  let scroll = 0
  try {
    await new Promise<void>((resolve) => {
      ui.show((w, h) => {
        const day = plan.days[index]
        const rows: Row[] = [
          [`МАРШРУТ    /    ${clean(plan.trip.title)}`, sky],
          [`${index + 1} / ${plan.days.length}    ${day.date}    ·    ${day.activities.length} акт.    ·    ${day.meta.length} инфо`, muted],
          [clean(day.title), mint, '#163740'],
          [''],
        ]
        const lines: Row[] = []
        for (const act of day.activities) {
          lines.push([`${act.startTime} — ${act.endTime}    ${act.tag}`, sky])
          for (const line of wrap(act.title + badges(act), w - 3))
            lines.push([`   ${line}`, white])
          lines.push([''])
        }
        if (!lines.length)
          lines.push(['На этот день нет активностей', muted])
        const count = Math.max(1, h - rows.length - 1)
        scroll = Math.min(scroll, Math.max(0, lines.length - count))
        rows.push(...lines.slice(scroll, scroll + count))
        while (rows.length < h - 1) rows.push([''])
        rows.push(['← → день    ↑ ↓ прокрутка    Enter далее', mint])
        return rows
      })
      ui.listen((key) => {
        if (key.name === 'return' || key.name === 'escape' || (key.ctrl && key.name === 'c'))
          return resolve()
        if (key.name === 'left' || key.name === 'right') {
          index = Math.max(0, Math.min(plan.days.length - 1, index + (key.name === 'left' ? -1 : 1)))
          scroll = 0
        }
        if (key.name === 'up')
          scroll = Math.max(0, scroll - 1)
        if (key.name === 'down')
          scroll++
        ui.draw()
      })
    })
    return true
  }
  finally {
    await ui.close()
  }
}
