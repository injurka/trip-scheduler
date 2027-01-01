import type { Day } from '../src/shared/types/models/activity'
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { buildRows } from '../src/components/04.features/trip-info/trip-sections/map-section/lib/journey'
import { todayPlan } from '../src/components/04.features/trip-info/trip-sections/map-section/lib/views'
import TodayPanel from '../src/components/04.features/trip-info/trip-sections/map-section/ui/today-panel.vue'
import { openExternalUrl } from '../src/shared/lib/opener'

vi.mock('~/components/01.kit/kit-btn', () => ({ KitBtn: { template: '<button><slot /></button>' } }))
vi.mock('~/shared/lib/opener', () => ({ openExternalUrl: vi.fn() }))

const day: Day = {
  id: 'day',
  date: '2026-01-21',
  tripId: 'trip',
  title: 'Чэнду',
  description: '',
  activities: [
    {
      id: 'transfer',
      dayId: 'day',
      status: 'none',
      title: 'Пересадка',
      timeZone: 'Asia/Shanghai',
      startTime: '17:00',
      endTime: '19:05',
      sections: [{
        type: 'geolocation',
        id: 'airport',
        routes: [],
        points: [{ id: 'terminal', type: 'poi', coordinates: [104.44, 30.32] }],
      }],
    },
    {
      id: 'flight',
      dayId: 'day',
      status: 'none',
      title: 'Перелёт',
      timeZone: 'Asia/Shanghai',
      startTime: '19:05',
      endTime: '23:59',
      sections: [],
    },
  ],
}
const rows = buildRows([day], [])

function renderAt(instant: string) {
  const now = new Date(instant)

  return mount(TodayPanel, { props: { now, schedule: todayPlan(rows, now), rows: rows.filter(r => r.points.length) } })
}

it('shows both activities, with map actions only for the one with coordinates', async () => {
  const panel = renderAt('2026-01-21T18:19:00+08:00')
  const [current, next] = panel.findAll('article')
  expect(current.text()).toContain('Сейчас')
  expect(current.text()).toContain('Осталось 46 мин')
  expect(next.text()).toContain('Далее')
  expect(next.text()).toContain('Перелёт')
  expect(next.text()).toContain('Через 46 мин')
  expect(panel.text()).not.toContain('Asia/Shanghai')
  expect(panel.findAll('button')).toHaveLength(2)
  expect(next.find('button').exists()).toBe(false)

  await current.get('[aria-label^="Показать на карте"]').trigger('click')
  expect(panel.emitted('focus')).toEqual([[rows[0]]])
  await current.get('[aria-label*="Google Maps"]').trigger('click')
  expect(openExternalUrl).toHaveBeenCalledWith('https://www.google.com/maps/dir/?api=1&destination=30.32,104.44', '_blank', 'noopener,noreferrer')
})

it('keeps the upcoming label before the first activity and offers the plan after the last', async () => {
  const early = renderAt('2026-01-21T16:50:00+08:00')
  expect(early.text()).toContain('Далее')
  expect(early.text()).toContain('Через 10 мин')

  const late = renderAt('2026-01-21T23:59:00+08:00')
  expect(late.get('button').text()).toBe('Открыть план')
  await late.get('button').trigger('click')
  expect(late.emitted('plan')).toHaveLength(1)
})
