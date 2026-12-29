import type { TripPopularity } from '@injurka/trip-contract/admin'
import { num } from '~/01.shared/lib/format'
import { visitors } from '~/03.domain/author'
import { label } from '~/03.domain/telemetry'

export function ranks(items: TripPopularity['sections'] | TripPopularity['days'], by: 'views' | 'visitors') {
  return items.map((item) => {
    const day = 'number' in item
    const title = day ? [`День ${item.number}`, item.title].filter(Boolean).join(' · ') : label(item.screen)
    const detail = day ? [item.date?.split('-').reverse().join('.'), `Активностей · ${num(item.activities)}`].filter(Boolean).join(' · ') : ''
    return {
      ...(day && item.tripViewers !== undefined && { tripViewers: item.tripViewers }),
      key: day ? item.id : item.screen,
      title,
      detail,
      value: by === 'views' ? item.views : visitors(item),
      views: item.views,
      visitors: visitors(item),
    }
  }).sort((a, b) => b.value - a.value || b.views - a.views || b.visitors - a.visitors)
}
