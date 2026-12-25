import type { Booking, FlightSegment, FlightSegmentRange } from '../models/types'
import { BOOKING_TYPES_CONFIG } from '../constants/booking-types'
import { resolveBookingKind } from '../models/booking-kinds'

const labels = {
  flight: 'Перелёт',
  hotel: 'Проживание',
  train: 'Поезд',
  car: 'Авто',
  attraction: 'Место / событие',
  other: 'Перемещение',
} as const

const DEFAULT_HOTEL_CHECK_IN_MINUTES = 15 * 60
const UNTITLED_TIME_SORT_MINUTES = 24 * 60
const LONG_LAYOVER_THRESHOLD_MS = 6 * 60 * 60 * 1000
const SHORT_LAYOVER_THRESHOLD_MS = 50 * 60 * 1000
const NON_TRANSIT_OTHER_KINDS = new Set(['cablecar', 'bike', 'pedestrian', 'luggage'])
const CHECK_IN_ACTIVITY_RE = /засел|чек[\s-]?ин|check[\s-]?in|заезд/i

export type TimelineConflictType = 'short-layover' | 'negative-layover' | 'airport-change' | 'overlap'
export type TimelineConflictSeverity = 'warning' | 'error'

export interface TimelineConflictWarning {
  type: TimelineConflictType
  severity: TimelineConflictSeverity
  message: string
}

export interface TimelineDayActivitySection {
  type: string
  bookingId?: string
}

export interface TimelineDayActivity {
  title: string
  startTime: string
  endTime?: string
  sections?: TimelineDayActivitySection[]
}

export interface TimelineDayContext {
  date: string | null
  activities: TimelineDayActivity[]
}

export interface TimelineOptions {
  days?: TimelineDayContext[]
}

export interface TimelineEntry {
  id: string
  booking: Booking
  segmentRange?: FlightSegmentRange
  date?: string
  time?: string
  sublabel?: string
  label: string
  icon: string
  sortMinutes: number
  sortPriority: number
  originalIndex: number
  warnings?: TimelineConflictWarning[]
}

export interface TimelineDayGroup {
  key: string
  date?: string
  label: string
  weekday: string
  entries: TimelineEntry[]
}

interface EventPoint {
  bookingId: string
  date: string
  minutes: number
}

interface DateTimeEndpoints {
  startDateTime?: string
  startTimeZone?: string
  endDateTime?: string
  endTimeZone?: string
}

function getValidTimelineDate(value?: string): string | undefined {
  const date = value?.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0]

  if (!date)
    return undefined

  const parsed = new Date(`${date}T00:00:00Z`)

  if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(date))
    return undefined

  return date
}

function parseStandaloneTime(value?: string): string | undefined {
  if (!value)
    return undefined

  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/)

  return match ? `${match[1]}:${match[2]}` : undefined
}

function getTimelineTime(start: string | undefined, date: string | undefined): string | undefined {
  if (!date)
    return undefined

  return start?.match(/T((?:[01]\d|2[0-3]):[0-5]\d)/)?.[1]
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)

  return hours * 60 + minutes
}

function compareDateAndMinutes(
  dateA: string,
  minA: number,
  dateB: string,
  minB: number,
): number {
  return dateA !== dateB ? dateA.localeCompare(dateB) : minA - minB
}

const TIMESTAMP_OFFSET_RE = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/
const LOCAL_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?$/

function normalizeOffset(value: string): string | null {
  if (value === 'Z')
    return value

  const match = value.match(/^([+-])([01]\d|2[0-3])(?::?([0-5]\d))?$/)

  return match ? `${match[1]}${match[2]}:${match[3] ?? '00'}` : null
}

function parseTimestampWithTimezone(dateTime?: string, timeZone?: string): number | null {
  if (!dateTime?.includes('T') || (!TIMESTAMP_OFFSET_RE.test(dateTime) && !timeZone?.trim()))
    return null

  return parseFlexibleTimestampMs(dateTime, timeZone)
}

function parseWallClockMs(dateTime?: string): number | null {
  const date = getValidTimelineDate(dateTime)
  const time = getTimelineTime(dateTime, date)

  if (!date || !time)
    return null

  const ms = new Date(`${date}T${time}:00Z`).getTime()

  return Number.isNaN(ms) ? null : ms
}

function splitTimestamp(value: string): { wallTime: string, offset?: string } | null {
  if (!getValidTimelineDate(value))
    return null

  // Дата без времени означает местную полночь, а не полночь UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return { wallTime: `${value}T00:00:00` }

  const offset = value.match(TIMESTAMP_OFFSET_RE)?.[0]
  const wallTime = value.slice(0, offset ? -offset.length : undefined)

  return LOCAL_TIMESTAMP_RE.test(wallTime) ? { wallTime, offset } : null
}

function parseFlexibleTimestampMs(dateTime?: string, timeZone?: string): number | null {
  if (!dateTime)
    return null

  const parts = splitTimestamp(dateTime.trim())

  if (!parts)
    return null

  const offsetValue = parts.offset || timeZone?.trim()
  const offset = offsetValue ? normalizeOffset(offsetValue) : ''

  if (offset === null)
    return null

  const ms = new Date(`${parts.wallTime}${offset}`).getTime()

  return Number.isFinite(ms) ? ms : null
}

function nextCalendarDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)

  return date.toISOString().slice(0, 10)
}

function getLayoverDurationMs(prev: FlightSegment, next: FlightSegment): number | null {
  const arrivalWithTz = parseTimestampWithTimezone(prev.arrivalDateTime, prev.arrivalTimeZone)
  const departureWithTz = parseTimestampWithTimezone(next.departureDateTime, next.departureTimeZone)

  if (arrivalWithTz !== null && departureWithTz !== null)
    return departureWithTz - arrivalWithTz

  const arrivalWall = parseWallClockMs(prev.arrivalDateTime)
  const departureWall = parseWallClockMs(next.departureDateTime)

  return (arrivalWall !== null && departureWall !== null) ? departureWall - arrivalWall : null
}

function getBookingKind(booking: Booking) {
  if (booking.type === 'car' || booking.type === 'other')
    return resolveBookingKind(booking.type, booking.data.kind, booking.icon)

  return null
}

function getStart(booking: Booking): string | undefined {
  switch (booking.type) {
    case 'flight': return booking.data.segments?.[0]?.departureDateTime
    case 'hotel': return booking.data.checkInDate
    case 'train': return booking.data.departureDateTime
    case 'car': return booking.data.pickupDateTime
    case 'attraction': return booking.data.dateTime
    case 'other': return booking.data.startDateTime
  }
}

function getLinkedBookingActivities(bookingId: string, days: TimelineDayContext[]) {
  return days.flatMap((day) => {
    const date = getValidTimelineDate(day.date ?? undefined)

    if (!date)
      return []

    return day.activities.flatMap((activity) => {
      const time = parseStandaloneTime(activity.startTime)
      const linked = activity.sections?.some(section => section.type === 'booking' && section.bookingId === bookingId)

      return time && linked ? [{ date, time, title: activity.title || '' }] : []
    })
  }).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
}

function extractMinutesOnTargetDate(dateTime: string | undefined, targetDate: string): number | null {
  const date = getValidTimelineDate(dateTime)

  if (date !== targetDate)
    return null

  const time = getTimelineTime(dateTime, date)

  return time ? timeToMinutes(time) : null
}

function resolvePairCompletionMinutes(
  startDateTime: string | undefined,
  endDateTime: string | undefined,
  targetDate: string,
  allowStartWhenEndExists = false,
): number | null {
  const endMinutes = extractMinutesOnTargetDate(endDateTime, targetDate)

  if (endMinutes !== null)
    return endMinutes

  if (!endDateTime || allowStartWhenEndExists)
    return extractMinutesOnTargetDate(startDateTime, targetDate)

  return null
}

function toSingleMinutesList(minutes: number | null): number[] {
  return minutes !== null ? [minutes] : []
}

function getOtherTransitCompletionMinutes(booking: Extract<Booking, { type: 'other' }>, targetDate: string): number[] {
  const kind = resolveBookingKind('other', booking.data.kind, booking.icon)?.value

  if (kind && NON_TRANSIT_OTHER_KINDS.has(kind))
    return []

  return toSingleMinutesList(resolvePairCompletionMinutes(booking.data.startDateTime, booking.data.endDateTime, targetDate))
}

function getBookingTransitCompletionMinutes(booking: Booking, targetDate: string): number[] {
  switch (booking.type) {
    case 'flight':
      return (booking.data.segments || [])
        .map(seg => resolvePairCompletionMinutes(seg.departureDateTime, seg.arrivalDateTime, targetDate))
        .filter((m): m is number => m !== null)
    case 'train':
      return toSingleMinutesList(resolvePairCompletionMinutes(booking.data.departureDateTime, booking.data.arrivalDateTime, targetDate))
    case 'car':
      return toSingleMinutesList(resolvePairCompletionMinutes(
        booking.data.pickupDateTime,
        booking.data.dropoffDateTime,
        targetDate,
        true,
      ))
    case 'other':
      return getOtherTransitCompletionMinutes(booking, targetDate)
    case 'hotel':
    case 'attraction':
      return []
  }
}

function getInlineHotelCheckInTime(checkInDate: string | undefined, date: string | undefined): string | undefined {
  const time = getTimelineTime(checkInDate, date)

  return time === '00:00' ? undefined : time
}

function resolveHotelCheckIn(booking: Extract<Booking, { type: 'hotel' }>, days: TimelineDayContext[]) {
  const { checkInDate, checkOutDate, checkInTime, plannedCheckInDate } = booking.data
  const bookedDate = getValidTimelineDate(checkInDate)
  const plannedDate = getValidTimelineDate(plannedCheckInDate)
  const date = plannedDate ?? bookedDate
  const inlineTime = date === bookedDate ? getInlineHotelCheckInTime(checkInDate, bookedDate) : undefined
  const explicitTime = parseStandaloneTime(checkInTime) ?? inlineTime

  if (!date || explicitTime)
    return { date, time: explicitTime }

  const activities = getLinkedBookingActivities(booking.id, days)
  const checkout = getValidTimelineDate(checkOutDate)
  const linkedCheckIn = activities.find(activity => CHECK_IN_ACTIVITY_RE.test(activity.title)
    && (activity.date === date || (!plannedDate && checkout && activity.date > date && activity.date < checkout)))

  return {
    date: linkedCheckIn?.date ?? date,
    time: linkedCheckIn?.time,
    fallbackTime: activities.find(activity => activity.date === date)?.time,
  }
}

function getBookingAnchorPoints(booking: Booking, entry?: TimelineEntry): EventPoint[] {
  if (booking.type === 'flight') {
    return (booking.data.segments || []).flatMap((segment) => {
      const date = getValidTimelineDate(segment.departureDateTime)
      const time = getTimelineTime(segment.departureDateTime, date)

      return date ? [{ bookingId: booking.id, date, minutes: time ? timeToMinutes(time) : 0 }] : []
    })
  }

  if (!entry?.date)
    return []

  return [{
    bookingId: booking.id,
    date: entry.date,
    minutes: entry.sortMinutes < UNTITLED_TIME_SORT_MINUTES ? entry.sortMinutes : 0,
  }]
}

function hasInterveningBookingInWindow(
  flightId: string,
  prev: FlightSegment,
  next: FlightSegment,
  anchorPoints: EventPoint[],
): boolean {
  const startSource = prev.arrivalDateTime || prev.departureDateTime
  const startDate = getValidTimelineDate(startSource)
  const endDate = getValidTimelineDate(next.departureDateTime)

  if (!startDate || !endDate)
    return false

  const startTime = getTimelineTime(startSource, startDate)
  const endTime = getTimelineTime(next.departureDateTime, endDate)
  const startMinutes = startTime ? timeToMinutes(startTime) : 0
  const endMinutes = endTime ? timeToMinutes(endTime) : UNTITLED_TIME_SORT_MINUTES

  return anchorPoints.some(point =>
    point.bookingId !== flightId
    && compareDateAndMinutes(
      point.date,
      point.minutes,
      startDate,
      startMinutes,
    ) >= 0
    && compareDateAndMinutes(
      point.date,
      point.minutes,
      endDate,
      endMinutes,
    ) <= 0)
}

function shouldSplitFlightBoundary(
  flightId: string,
  prev: FlightSegment,
  next: FlightSegment,
  anchorPoints: EventPoint[],
): boolean {
  const layoverMs = getLayoverDurationMs(prev, next)

  if (layoverMs !== null && layoverMs >= LONG_LAYOVER_THRESHOLD_MS)
    return true

  const prevDepDate = getValidTimelineDate(prev.departureDateTime)
  const nextDepDate = getValidTimelineDate(next.departureDateTime)

  if (layoverMs === null && prevDepDate && nextDepDate && prevDepDate !== nextDepDate)
    return true

  return hasInterveningBookingInWindow(
    flightId,
    prev,
    next,
    anchorPoints,
  )
}

function getFlightSegmentRanges(booking: Extract<Booking, { type: 'flight' }>, anchorPoints: EventPoint[]): FlightSegmentRange[] {
  const segments = booking.data.segments || []

  if (segments.length <= 1)
    return [{ start: 0, end: Math.max(0, segments.length - 1) }]

  const ranges: FlightSegmentRange[] = []
  let rangeStart = 0

  for (let i = 0; i < segments.length - 1; i++) {
    if (shouldSplitFlightBoundary(
      booking.id,
      segments[i],
      segments[i + 1],
      anchorPoints,
    )) {
      ranges.push({ start: rangeStart, end: i })
      rangeStart = i + 1
    }
  }

  ranges.push({ start: rangeStart, end: segments.length - 1 })

  return ranges
}

function formatSegmentSublabel(bookingTitle: string, range: FlightSegmentRange, totalSegments: number): string {
  const indexPart = range.start === range.end
    ? `${range.start + 1}/${totalSegments}`
    : `${range.start + 1}–${range.end + 1}/${totalSegments}`

  return bookingTitle ? `${bookingTitle} · ${indexPart}` : `Рейс ${indexPart}`
}

function buildFlightTimelineEntries(booking: Extract<Booking, { type: 'flight' }>, originalIndex: number, anchorPoints: EventPoint[]): TimelineEntry[] {
  const segments = booking.data.segments || []
  const ranges = getFlightSegmentRanges(booking, anchorPoints)
  const isSplit = ranges.length > 1
  const icon = booking.icon || BOOKING_TYPES_CONFIG.flight.icon

  return ranges.map((range) => {
    const start = segments[range.start]?.departureDateTime
    const validDate = getValidTimelineDate(start)
    const time = getTimelineTime(start, validDate)

    return {
      id: isSplit ? `${booking.id}:seg-${range.start}-${range.end}` : booking.id,
      booking,
      segmentRange: isSplit ? range : undefined,
      date: validDate,
      time,
      sublabel: isSplit ? formatSegmentSublabel(booking.title, range, segments.length) : undefined,
      label: labels.flight,
      icon,
      sortMinutes: time ? timeToMinutes(time) : UNTITLED_TIME_SORT_MINUTES,
      sortPriority: time ? 0 : 2,
      originalIndex,
    }
  })
}

function buildHotelTimelineEntry(
  booking: Extract<Booking, { type: 'hotel' }>,
  originalIndex: number,
  bookings: Booking[],
  days: TimelineDayContext[],
): TimelineEntry {
  const { date, time, fallbackTime } = resolveHotelCheckIn(booking, days)
  const sortTime = time ?? fallbackTime
  const transitMinutes = date && !sortTime ? bookings.flatMap(item => getBookingTransitCompletionMinutes(item, date)) : []

  return {
    id: booking.id,
    booking,
    date,
    time,
    label: labels.hotel,
    icon: booking.icon || BOOKING_TYPES_CONFIG.hotel.icon,
    sortMinutes: sortTime ? timeToMinutes(sortTime) : Math.max(DEFAULT_HOTEL_CHECK_IN_MINUTES, ...transitMinutes),
    sortPriority: 1,
    originalIndex,
  }
}

function getPlannedTransportStart(booking: Booking, date: string | undefined, days: TimelineDayContext[]): string | undefined {
  if (!date || (booking.type !== 'car' && booking.type !== 'other'))
    return undefined

  const plannedClock = booking.data.plannedTiming?.trim().split(/[^\d:]/u, 1)[0]
  const plannedTime = parseStandaloneTime(plannedClock)

  if (plannedTime || booking.type !== 'car' || getBookingKind(booking)?.value !== 'transfer')
    return plannedTime

  return getLinkedBookingActivities(booking.id, days).find(activity => activity.date === date)?.time
}

function buildStandardTimelineEntry(booking: Booking, originalIndex: number, days: TimelineDayContext[] = []): TimelineEntry {
  const start = getStart(booking)
  const validDate = getValidTimelineDate(start)
  const rawTime = getTimelineTime(start, validDate)
  const kind = getBookingKind(booking)
  const sortTime = rawTime ?? getPlannedTransportStart(booking, validDate, days)

  return {
    id: booking.id,
    booking,
    date: validDate,
    time: rawTime,
    label: kind?.label || labels[booking.type],
    icon: kind?.icon || booking.icon || BOOKING_TYPES_CONFIG[booking.type].icon,
    sortMinutes: sortTime ? timeToMinutes(sortTime) : UNTITLED_TIME_SORT_MINUTES,
    sortPriority: sortTime ? 0 : 2,
    originalIndex,
  }
}

function compareTimelineEntries(a: TimelineEntry, b: TimelineEntry): number {
  if (a.date && b.date) {
    if (a.date !== b.date)
      return a.date.localeCompare(b.date)

    return (a.sortMinutes - b.sortMinutes)
      || (a.sortPriority - b.sortPriority)
      || (a.originalIndex - b.originalIndex)
  }

  if (a.date !== b.date)
    return a.date ? -1 : 1

  return a.originalIndex - b.originalIndex
}

export function getTimelineEntry(booking: Booking): TimelineEntry {
  return booking.type === 'hotel'
    ? buildHotelTimelineEntry(
        booking,
        0,
        [booking],
        [],
      )
    : buildStandardTimelineEntry(booking, 0)
}

export function buildTimelineEntries(bookings: Booking[], options?: TimelineOptions): TimelineEntry[] {
  const days = options?.days ?? []
  const standardEntries = bookings.map((booking, index) => {
    if (booking.type === 'flight')
      return undefined

    return booking.type === 'hotel'
      ? buildHotelTimelineEntry(
          booking,
          index,
          bookings,
          days,
        )
      : buildStandardTimelineEntry(booking, index, days)
  })
  const anchorPoints = bookings.flatMap((booking, index) => getBookingAnchorPoints(booking, standardEntries[index]))
  const entries = bookings.flatMap((booking, index) => booking.type === 'flight'
    ? buildFlightTimelineEntries(booking, index, anchorPoints)
    : standardEntries[index]!)

  const sorted = entries.sort(compareTimelineEntries)
  const conflictsMap = buildTimelineConflictsMap(sorted)

  for (const entry of sorted) {
    if (conflictsMap[entry.id]?.length) {
      entry.warnings = conflictsMap[entry.id]
    }
  }

  return sorted
}

export function groupTimelineBookings(bookings: Booking[], options?: TimelineOptions): TimelineDayGroup[] {
  const groups: TimelineDayGroup[] = []
  const sortedEntries = buildTimelineEntries(bookings, options)

  for (const entry of sortedEntries) {
    let group = groups.at(-1)

    if (!group || group.date !== entry.date) {
      const date = entry.date ? new Date(`${entry.date}T00:00:00Z`) : null
      group = {
        key: entry.date ?? 'undated',
        date: entry.date,
        label: date
          ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
          : 'Без даты',
        weekday: date ? new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'UTC' }).format(date) : '',
        entries: [],
      }
      groups.push(group)
    }

    group.entries.push(entry)
  }

  return groups
}

function getFlightEndpoints(booking: Extract<Booking, { type: 'flight' }>, range?: FlightSegmentRange): DateTimeEndpoints {
  const segments = booking.data.segments || []
  const firstSeg = segments[range?.start ?? 0]
  const lastSeg = segments[range?.end ?? Math.max(0, segments.length - 1)]

  return {
    startDateTime: firstSeg?.departureDateTime,
    startTimeZone: firstSeg?.departureTimeZone,
    endDateTime: lastSeg?.arrivalDateTime,
    endTimeZone: lastSeg?.arrivalTimeZone,
  }
}

type HotelTimelineEntry = TimelineEntry & { booking: Extract<Booking, { type: 'hotel' }> }

function getHotelStartDateTime(entry: HotelTimelineEntry): string | undefined {
  const checkIn = entry.booking.data.checkInDate
  const hasInlineTime = getTimelineTime(checkIn, entry.date) && !checkIn?.includes('T00:00')

  if (hasInlineTime && !parseStandaloneTime(entry.booking.data.checkInTime))
    return checkIn

  const minutes = entry.sortMinutes < 24 * 60 ? entry.sortMinutes : DEFAULT_HOTEL_CHECK_IN_MINUTES
  const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const offset = hasInlineTime ? checkIn?.match(TIMESTAMP_OFFSET_RE)?.[0] ?? '' : ''

  return `${entry.date}T${time}:00${offset}`
}

function getHotelEndDateTime(checkOut?: string): string | undefined {
  const date = getValidTimelineDate(checkOut)

  if (!date)
    return undefined

  if (getTimelineTime(checkOut, date) && !checkOut?.includes('T00:00'))
    return checkOut

  // В модели нет отдельного времени выезда: для даты без времени используем 12:00.
  return `${date}T12:00:00`
}

function getHotelEndpoints(entry: HotelTimelineEntry): DateTimeEndpoints | null {
  if (!entry.date)
    return null

  const { checkInDate, checkOutDate, checkInTime } = entry.booking.data

  if (checkInTime && !parseStandaloneTime(checkInTime))
    return null

  if (checkInDate && parseFlexibleTimestampMs(checkInDate) === null)
    return null

  if (checkOutDate && parseFlexibleTimestampMs(checkOutDate) === null)
    return null

  return { startDateTime: getHotelStartDateTime(entry), endDateTime: getHotelEndDateTime(checkOutDate) }
}

function getEntryEndpoints(entry: TimelineEntry): DateTimeEndpoints | null {
  const { booking } = entry

  switch (booking.type) {
    case 'flight':
      return getFlightEndpoints(booking, entry.segmentRange)
    case 'train':
      return {
        startDateTime: booking.data.departureDateTime,
        startTimeZone: booking.data.departureTimeZone,
        endDateTime: booking.data.arrivalDateTime,
        endTimeZone: booking.data.arrivalTimeZone,
      }
    case 'car':
      return {
        startDateTime: booking.data.pickupDateTime,
        startTimeZone: booking.data.pickupTimeZone,
        endDateTime: booking.data.dropoffDateTime,
        endTimeZone: booking.data.dropoffTimeZone,
      }
    case 'attraction':
      return { startDateTime: booking.data.dateTime }
    case 'other':
      return {
        startDateTime: booking.data.startDateTime,
        startTimeZone: booking.data.startTimeZone,
        endDateTime: booking.data.endDateTime,
        endTimeZone: booking.data.endTimeZone,
      }
    case 'hotel':
      return getHotelEndpoints({ ...entry, booking })
  }
}

export function getTimelineEntryRealTimeRange(entry: TimelineEntry): { start: number, end: number } | null {
  const endpoints = getEntryEndpoints(entry)

  if (!endpoints)
    return null

  const start = parseFlexibleTimestampMs(endpoints.startDateTime, endpoints.startTimeZone)

  if (start === null)
    return null

  const endSource = endpoints.endDateTime
  const startIsDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(endpoints.startDateTime ?? '')
  const endIsDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(endSource ?? '')
  // Без конца не придумываем длительность. Дата без часов охватывает календарный день.
  const endValue = endIsDateOnly ? nextCalendarDate(endSource!) : endSource
  const end = endValue
    ? parseFlexibleTimestampMs(endValue, endpoints.endTimeZone)
    : startIsDateOnly
      ? parseFlexibleTimestampMs(nextCalendarDate(endpoints.startDateTime!), endpoints.startTimeZone)
      : start

  if (end === null)
    return null

  return end >= start ? { start, end } : null
}

function addConflictWarning(map: Record<string, TimelineConflictWarning[]>, entryId: string, warning: TimelineConflictWarning) {
  if (!map[entryId])
    map[entryId] = []

  if (!map[entryId].some(existing => existing.type === warning.type && existing.message === warning.message)) {
    map[entryId].push(warning)
  }
}

function inspectSegmentTransition(
  map: Record<string, TimelineConflictWarning[]>,
  entryId: string,
  prev: FlightSegment,
  next: FlightSegment,
) {
  const layoverMs = getLayoverDurationMs(prev, next)

  if (layoverMs !== null && layoverMs < 0) {
    addConflictWarning(map, entryId, {
      type: 'negative-layover',
      severity: 'error',
      message: 'Вылет следующего сегмента раньше прилёта предыдущего',
    })
  }
  else if (layoverMs !== null && layoverMs < SHORT_LAYOVER_THRESHOLD_MS) {
    const mins = Math.max(0, Math.round(layoverMs / 60000))
    addConflictWarning(map, entryId, {
      type: 'short-layover',
      severity: 'warning',
      message: `Короткая пересадка (${mins} мин)`,
    })
  }

  const prevAirport = prev.arrivalAirport?.trim().toUpperCase()
  const nextAirport = next.departureAirport?.trim().toUpperCase()

  if (prevAirport && nextAirport && prevAirport !== nextAirport) {
    addConflictWarning(map, entryId, {
      type: 'airport-change',
      severity: 'warning',
      message: `Смена аэропорта (${prevAirport} → ${nextAirport})`,
    })
  }
}

// eslint-disable-next-line complexity
export function buildTimelineConflictsMap(entries: TimelineEntry[]): Record<string, TimelineConflictWarning[]> {
  const map: Record<string, TimelineConflictWarning[]> = {}

  for (const entry of entries) {
    if (entry.booking.type === 'flight') {
      const segments = entry.booking.data.segments || []
      const startIdx = entry.segmentRange?.start ?? 0
      const endIdx = entry.segmentRange?.end ?? Math.max(0, segments.length - 1)

      for (let i = startIdx; i <= endIdx; i++) {
        const seg = segments[i]

        if (!seg)
          continue

        const depMs = parseFlexibleTimestampMs(seg.departureDateTime, seg.departureTimeZone)
        const arrMs = parseFlexibleTimestampMs(seg.arrivalDateTime, seg.arrivalTimeZone)

        if (depMs !== null && arrMs !== null && arrMs < depMs) {
          addConflictWarning(map, entry.id, {
            type: 'negative-layover',
            severity: 'error',
            message: 'Прилёт раньше вылета',
          })
        }

        if (i < endIdx && segments[i + 1]) {
          inspectSegmentTransition(
            map,
            entry.id,
            seg,
            segments[i + 1],
          )
        }
      }

      if (startIdx > 0 && segments[startIdx - 1] && segments[startIdx]) {
        inspectSegmentTransition(
          map,
          entry.id,
          segments[startIdx - 1],
          segments[startIdx],
        )
      }
    }
    else {
      const endpoints = getEntryEndpoints(entry)

      if (endpoints?.startDateTime && endpoints?.endDateTime) {
        const startMs = parseFlexibleTimestampMs(endpoints.startDateTime, endpoints.startTimeZone)
        const endMs = parseFlexibleTimestampMs(endpoints.endDateTime, endpoints.endTimeZone)

        if (startMs !== null && endMs !== null && endMs < startMs) {
          addConflictWarning(map, entry.id, {
            type: 'negative-layover',
            severity: 'error',
            message: 'Время окончания раньше времени начала',
          })
        }
      }
    }
  }

  for (let i = 0; i < entries.length; i++) {
    const entryA = entries[i]
    const rangeA = getTimelineEntryRealTimeRange(entryA)

    if (!rangeA)
      continue

    for (let j = i + 1; j < entries.length; j++) {
      const entryB = entries[j]

      if (entryA.booking.id === entryB.booking.id)
        continue

      const rangeB = getTimelineEntryRealTimeRange(entryB)

      if (!rangeB)
        continue

      const bothHotels = entryA.booking.type === 'hotel' && entryB.booking.type === 'hotel'
      const neitherHotel = entryA.booking.type !== 'hotel' && entryB.booking.type !== 'hotel'

      if (bothHotels) {
        if (rangeA.start < rangeB.end && rangeB.start < rangeA.end) {
          addConflictWarning(map, entryA.id, {
            type: 'overlap',
            severity: 'warning',
            message: `Пересечение с «${entryB.booking.title || entryB.label}» (проживание)`,
          })
          addConflictWarning(map, entryB.id, {
            type: 'overlap',
            severity: 'warning',
            message: `Пересечение с «${entryA.booking.title || entryA.label}» (проживание)`,
          })
        }

        continue
      }

      if (!neitherHotel || !entryA.time || !entryB.time)
        continue

      const durationA = rangeA.end - rangeA.start
      const durationB = rangeB.end - rangeB.start
      const hasOverlap = (durationA > 0 && durationB > 0 && rangeA.start < rangeB.end && rangeB.start < rangeA.end)
        || (durationA === 0 && durationB > 0 && rangeB.start <= rangeA.start && rangeA.start < rangeB.end)
        || (durationB === 0 && durationA > 0 && rangeA.start <= rangeB.start && rangeB.start < rangeA.end)

      if (hasOverlap) {
        addConflictWarning(map, entryA.id, {
          type: 'overlap',
          severity: 'warning',
          message: `Пересечение с «${entryB.booking.title || entryB.label}»`,
        })
        addConflictWarning(map, entryB.id, {
          type: 'overlap',
          severity: 'warning',
          message: `Пересечение с «${entryA.booking.title || entryA.label}»`,
        })
      }

      const isTransitA = entryA.booking.type === 'flight' || entryA.booking.type === 'train'
      const isTransitB = entryB.booking.type === 'flight' || entryB.booking.type === 'train'

      if (isTransitA && isTransitB && durationA > 0 && durationB > 0) {
        const gapMs = rangeB.start - rangeA.end

        if (gapMs >= 0 && gapMs < SHORT_LAYOVER_THRESHOLD_MS) {
          const mins = Math.max(0, Math.round(gapMs / 60000))
          addConflictWarning(map, entryB.id, {
            type: 'short-layover',
            severity: 'warning',
            message: `Короткая пересадка (${mins} мин)`,
          })
        }

        if (entryA.booking.type === 'flight' && entryB.booking.type === 'flight' && gapMs >= 0 && gapMs <= LONG_LAYOVER_THRESHOLD_MS) {
          const segsA = entryA.booking.data.segments || []
          const segsB = entryB.booking.data.segments || []
          const lastSegA = segsA[entryA.segmentRange?.end ?? Math.max(0, segsA.length - 1)]
          const firstSegB = segsB[entryB.segmentRange?.start ?? 0]
          const prevAirport = lastSegA?.arrivalAirport?.trim().toUpperCase()
          const nextAirport = firstSegB?.departureAirport?.trim().toUpperCase()

          if (prevAirport && nextAirport && prevAirport !== nextAirport) {
            addConflictWarning(map, entryB.id, {
              type: 'airport-change',
              severity: 'warning',
              message: `Смена аэропорта (${prevAirport} → ${nextAirport})`,
            })
          }
        }
      }
    }
  }

  return map
}
