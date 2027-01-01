import type { ReviewTrip, ReviewTripOption } from '~/shared/types/models/destination-review'

const range = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const plural = new Intl.PluralRules('ru')

export function tripPeriod(trip: ReviewTrip | ReviewTripOption) {
  const start = new Date(trip.startDate)
  const end = new Date(trip.endDate)

  if (range.formatRange && end >= start)
    return range.formatRange(start, end)

  return `${range.format(start)} – ${range.format(end)}`
}

export function tripDay(date: string, trip: ReviewTrip | ReviewTripOption) {
  const sameYear = trip.startDate.slice(0, 4) === date.slice(0, 4) && trip.endDate.slice(0, 4) === date.slice(0, 4)

  return (sameYear ? shortDate : range).format(new Date(date))
}

export function tripSelectionLabel(count: number, days: number, name?: string) {
  const quantity = plural.select(count)
  const title = count === 1 && name ? name : `${count} ${quantity === 'one' ? 'поездка' : quantity === 'few' ? 'поездки' : 'поездок'}`

  if (!days)
    return title

  const unit = plural.select(days)

  return `${title} · ${days} ${unit === 'one' ? 'день' : unit === 'few' ? 'дня' : 'дней'}`
}
