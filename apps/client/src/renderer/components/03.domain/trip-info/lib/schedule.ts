import type { Activity, Day } from '~/shared/types/models/activity'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import tzLookup from 'tz-lookup'
import { minutesToTime, timeRangeDurationMinutes, timeToMinutes } from '~/shared/lib/date-time'

function pointTimeZone(day: Day | null) {
  if (!day)
    return undefined

  for (const activity of day.activities) {
    const geo = activity.sections?.find(section => section.type === 'geolocation')
    const point = geo?.points[0] ?? geo?.routes[0]?.points[0]

    if (point) {
      const [lon, lat] = point.coordinates

      try {
        return tzLookup(lat, lon)
      }
      catch {
        continue
      }
    }
  }

  return undefined
}

export function dayTimeZone(day: Day | null, cities: TripCityRef[] = []) {
  const local = pointTimeZone(day)

  if (local)
    return local

  const zones = new Set(cities.map(city => city.timezone).filter(Boolean))

  return zones.size === 1 ? [...zones][0] ?? undefined : undefined
}

export function localClock(now: Date, timeZone?: string) {
  let formatter: Intl.DateTimeFormat

  try {
    formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })
  }
  catch {
    return localClock(now)
  }

  const parts = Object.fromEntries(formatter.formatToParts(now).map(part => [part.type, part.value]))
  const date = `${parts.year}-${parts.month}-${parts.day}`

  return { date, minutes: Number(parts.hour) * 60 + Number(parts.minute), zone: formatter.resolvedOptions().timeZone }
}

export function duration(a: Activity) {
  return timeRangeDurationMinutes(a.startTime, a.endTime)
}

function isFixed(a: Activity) {
  return !!a.sections?.some(section => section.type === 'booking' && section.bookingId)
}

function isPending(a: Activity) {
  return a.status !== 'skipped' && a.status !== 'completed'
}

export function daySchedule(date: string | null, activities: Activity[], clock: ReturnType<typeof localClock>) {
  const offset = date ? (Date.parse(clock.date) - Date.parse(date.slice(0, 10))) / 60000 : Number.NaN
  const minutes = offset + clock.minutes
  const pending = activities.filter(isPending).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
  const current = pending.find((a) => {
    const start = timeToMinutes(a.startTime)

    return start <= minutes && minutes < start + duration(a)
  })
  const next = offset === 0 ? pending.find(a => timeToMinutes(a.startTime) > minutes) : undefined

  return {
    today: offset === 0,
    current,
    next,
    minutes,
    first: pending[0],
  }
}

export function conflicts(activities: Activity[]) {
  const result = new Map<string, Activity>()
  let latest: Activity | undefined
  let end = -1

  for (const a of [...activities].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))) {
    if (a.status === 'skipped')
      continue

    const start = timeToMinutes(a.startTime)

    if (latest && start < end) {
      result.set(a.id, latest)

      if (!result.has(latest.id))
        result.set(latest.id, a)
    }

    if (start + duration(a) > end) {
      latest = a
      end = start + duration(a)
    }
  }

  return result
}

function slot({ startTime, endTime, status }: Activity) {
  return { startTime, endTime, status }
}

function moved(a: Activity, start: number) {
  if (start >= 1440)
    throw new Error('Начало активности выходит за пределы дня. Измените порядок активностей.')

  return { ...a, startTime: minutesToTime(start), endTime: minutesToTime(start + duration(a)) }
}

export function reorder(order: Activity[]) {
  const starts = order.map(a => timeToMinutes(a.startTime))
  let earliest = Number.POSITIVE_INFINITY
  const laterStarts = starts.slice()

  for (let i = starts.length - 1; i >= 0; i--) {
    laterStarts[i] = earliest
    earliest = Math.min(earliest, starts[i])
  }

  return order.map((activity, i) => {
    const start = starts[i] >= earliest && laterStarts[i] >= starts[i] + duration(activity) ? starts[i] : earliest

    if (isFixed(activity) && start !== starts[i])
      throw new Error('Перестановка сдвигает бронь. Измените время вручную.')

    earliest = start + duration(activity) + 15

    return moved(activity, start)
  })
}

export function scheduleChanges(originals: Activity[], proposed: Activity[]) {
  const byId = new Map(originals.map(a => [a.id, a]))
  const changes = []

  for (const activity of proposed) {
    const original = byId.get(activity.id)

    if (!original || activity.id.startsWith('temp-'))
      return null

    const before = slot(original)
    const after = slot(activity)

    if (before.startTime !== after.startTime || before.endTime !== after.endTime || before.status !== after.status)
      changes.push({ id: activity.id, before, after })
  }

  return changes
}

export function applySchedule(activities: Activity[], changes: NonNullable<ReturnType<typeof scheduleChanges>>) {
  const targets = new Map(activities.map(a => [a.id, a]))

  for (const change of changes) {
    const target = targets.get(change.id)

    if (target)
      Object.assign(target, change.after)
  }
}
