import type { Activity, Day } from '~/shared/types/models/activity'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import { parseDate, Time, toCalendarDateTime } from '@internationalized/date'
import tzLookup from 'tz-lookup'
import { minutesToTime, timeRangeDurationMinutes, timeToMinutes } from '~/shared/lib/date-time'

function validZone(zone?: string | null) {
  if (!zone)
    return undefined

  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone
  }
  catch {
    return undefined
  }
}

function pointTimeZone(activity: Activity) {
  for (const section of activity.sections ?? []) {
    if (section.type !== 'geolocation')
      continue

    for (const point of [...section.points, ...section.routes.flatMap(route => route.points)]) {
      const [lon, lat] = point.coordinates ?? []

      if (!Number.isFinite(lat) || !Number.isFinite(lon))
        continue

      try {
        const zone = validZone(tzLookup(lat, lon))

        if (zone)
          return zone
      }
      catch {
        continue
      }
    }
  }
}

export function activityZone(activity: Activity, cities: TripCityRef[] = []) {
  const city = cities.find(c => c.id === activity.cityId)

  return validZone(activity.timeZone) ?? pointTimeZone(activity) ?? validZone(city?.timezone)
}

export function dayTimeZone(day: Day | null, cities: TripCityRef[] = [], tripZone?: string | null) {
  for (const activity of day?.activities ?? []) {
    const zone = activityZone(activity, cities)

    if (zone)
      return zone
  }

  const zones = new Set(cities.map(city => validZone(city.timezone)).filter(Boolean))

  return (zones.size === 1 ? [...zones][0] : undefined) ?? validZone(tripZone)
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

export function scheduleSlots(
  date: string | null,
  activities: Activity[],
  cities: TripCityRef[],
  fallback?: string,
) {
  const day = date ? parseDate(date.slice(0, 10)) : null

  return activities.map((activity) => {
    const zone = activityZone(activity, cities) ?? fallback ?? new Intl.DateTimeFormat().resolvedOptions().timeZone
    const minutes = timeToMinutes(activity.startTime)
    const start = day && Number.isFinite(minutes) ? toCalendarDateTime(day, new Time()).add({ minutes }) : null
    const end = start?.add({ minutes: duration(activity) })

    return {
      activity,
      zone,
      start: start?.toDate(zone).getTime() ?? Number.NaN,
      end: end?.toDate(zone).getTime() ?? Number.NaN,
    }
  }).sort((a, b) => a.start - b.start)
}

type Slot = ReturnType<typeof scheduleSlots>[number]

function focusedClock(now: Date, focus?: Slot, fallback?: string) {
  return localClock(now, focus?.zone ?? fallback)
}

export function daySchedule(
  date: string | null,
  slots: ReturnType<typeof scheduleSlots>,
  now: Date,
  fallback?: string,
) {
  const time = Math.floor(now.getTime() / 60000) * 60000
  const pending = slots.filter(slot => isPending(slot.activity))
  const current = pending.find(slot => slot.start <= time && time < slot.end)
  const next = pending.find(slot => slot.start > time)
  const day = date?.slice(0, 10)
  const focus = current ?? next ?? slots.at(-1)
  const clock = focusedClock(now, focus, fallback)
  const today = clock.date === day
  const upcoming = today ? next : undefined

  return {
    today,
    clock,
    current: current?.activity,
    next: upcoming?.activity,
    remaining: current ? (current.end - time) / 60000 : 0,
    wait: upcoming ? (upcoming.start - time) / 60000 : 0,
    first: pending[0]?.activity,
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
