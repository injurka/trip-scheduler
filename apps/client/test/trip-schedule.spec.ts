import type { Activity } from '../src/renderer/shared/types/models/activity'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activityZone, applySchedule, conflicts, daySchedule, dayTimeZone, localClock, reorder, scheduleChanges, scheduleSlots } from '../src/renderer/components/03.domain/trip-info/lib/schedule'
import { useDayNotesStore } from '../src/renderer/components/04.features/trip-info/trip-plan/store/day-notes.store'

function event(
  id: string,
  startTime: string,
  endTime: string,
  extra: Partial<Activity> = {},
): Activity {
  return {
    id,
    dayId: 'd1',
    title: id,
    startTime,
    endTime,
    status: 'none',
    ...extra,
  }
}

describe('day schedule', () => {
  const walk = event('walk', '09:00', '10:00')
  const rest = event(
    'rest',
    '10:00',
    '10:40',
    { tag: 'relax' },
  )
  const train = event(
    'train',
    '11:00',
    '12:00',
    { sections: [{ id: 's', type: 'booking', bookingId: 'b' }] },
  )
  const lunch = event('lunch', '13:00', '14:00')

  it('uses the destination date across midnight and excludes the ending minute', () => {
    const flight = event('night', '23:00', '01:00')
    const clock = localClock(new Date('2026-12-17T16:30:00Z'), 'Asia/Singapore')
    expect(clock).toMatchObject({ date: '2026-12-18', minutes: 30 })
    expect(daySchedule(
      '2026-12-17',
      scheduleSlots(
        '2026-12-17',
        [flight],
        [],
        clock.zone,
      ),
      new Date('2026-12-17T16:30Z'),
      clock.zone,
    ).current).toBe(flight)
    expect(daySchedule(
      '2026-12-17',
      scheduleSlots(
        '2026-12-17',
        [flight],
        [],
        clock.zone,
      ),
      new Date('2026-12-17T17:00Z'),
      clock.zone,
    ).current).toBeUndefined()
    expect(daySchedule(
      clock.date,
      scheduleSlots(
        clock.date,
        [lunch, walk, { ...rest, status: 'completed' }],
        [],
        clock.zone,
      ),
      new Date('2026-12-18T01:00Z'),
      clock.zone,
    )).toMatchObject({ current: walk, next: lunch })
  })

  it('flags every nested overlap while ignoring skipped slots and exact boundaries', () => {
    const nested = [walk, event('a', '09:10', '09:15'), event('b', '09:30', '09:40'), rest, event(
      'c',
      '09:40',
      '09:55',
      { status: 'skipped' },
    )]
    expect([...conflicts(nested).keys()].sort()).toEqual(['a', 'b', 'walk'])
  })

  it('rejects starts beyond midnight and moving a booked slot', () => {
    const late = event('late', '23:50', '00:10')
    const earlier = event('earlier', '23:40', '23:50')
    expect(() => reorder([late, earlier])).toThrow()
    expect(() => reorder([train, walk])).toThrow()
  })

  it('only publishes changed slots and preserves edits outside the schedule', () => {
    const original = [walk, rest, lunch].map(a => ({ ...a }))
    const changes = scheduleChanges(original, reorder([rest, walk, lunch]))!
    expect(changes.map(c => c.id)).toEqual(['rest', 'walk'])
    expect(original[0].startTime).toBe('09:00')
    original[0].title = 'New title'
    applySchedule(original, changes)
    expect(original[0]).toMatchObject({ startTime: '09:55', title: 'New title' })
    expect(scheduleChanges(original, [event('temp-a', '08:00', '09:00')])).toBeNull()
  })
})

const update = vi.hoisted(() => vi.fn())
vi.mock('~/plugins/request', () => ({
  useRequest: ({ fn }: { fn: (db: unknown) => Promise<unknown> }) => fn({ days: { updateDayDetails: update } }),
}))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: () => ({ error: vi.fn() }) }))

describe('day note queue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    update.mockReset().mockResolvedValue({})
  })

  it('serializes writes per day and allows independent days to save', async () => {
    let finish!: (value: object) => void
    update.mockReturnValueOnce(new Promise((resolve) => {
      finish = resolve
    }))
    const store = useDayNotesStore()
    store.stage('a', 'first')
    const first = store.save('a')
    store.stage('a', 'second')
    const second = store.save('a')
    store.stage('b', 'another')
    await store.save('b')
    expect(update.mock.calls).toEqual([['a', { note: 'first' }], ['b', { note: 'another' }]])
    finish({})
    await Promise.all([first, second])
    expect(update).toHaveBeenLastCalledWith('a', { note: 'second' })
    expect(store.status.size).toBe(0)
  })

  it('retains unsaved text for retry', async () => {
    const store = useDayNotesStore()
    update.mockResolvedValueOnce(null)
    store.stage('a', 'unsaved')
    await store.save('a')
    expect(store.status.get('a')).toBe('failed')
    await store.save('a')
    expect(update).toHaveBeenLastCalledWith('a', { note: 'unsaved' })
    expect(store.status.size).toBe(0)
  })
})

const baliRide = event(
  'ride',
  '18:05',
  '19:15',
  {
    sections: [{ type: 'geolocation', id: 'geo', points: [{ id: 'p', type: 'poi', coordinates: [115.44817, -8.73335] }], routes: [] }],
  },
)
const baliDay = {
  id: 'd1',
  title: '',
  description: '',
  tripId: 'trip',
  date: '2026-12-22',
  activities: [baliRide, event('hotel', '19:15', '20:00')],
}

it('matches Broken Beach at 13:06 Moscow time', () => {
  const clock = localClock(new Date('2026-12-22T13:06:00+03:00'), dayTimeZone(baliDay))
  expect(clock).toMatchObject({ zone: 'Asia/Makassar', minutes: 1086 })
  expect(daySchedule(
    baliDay.date,
    scheduleSlots(
      baliDay.date,
      baliDay.activities,
      [],
      clock.zone,
    ),
    new Date('2026-12-22T10:06Z'),
    clock.zone,
  )).toMatchObject({ current: baliRide, next: { id: 'hotel' }, remaining: 69, wait: 69 })
})

it('orders different local hours by instant and respects explicit overrides', () => {
  const moscow = {
    ...baliRide,
    id: 'late',
    startTime: '14:00',
    endTime: '15:00',
    timeZone: 'Europe/Moscow',
  }
  const slots = scheduleSlots(
    baliDay.date,
    [moscow, baliRide],
    [],
    'Europe/Moscow',
  )
  expect(daySchedule(
    baliDay.date,
    slots,
    new Date('2026-12-22T10:06Z'),
    'Europe/Moscow',
  )).toMatchObject({
    current: baliRide,
    next: moscow,
    wait: 54,
    remaining: 69,
  })
})

it('counts elapsed minutes through a daylight saving transition', () => {
  const date = '2026-03-29'
  const slots = scheduleSlots(
    date,
    [event('walk', '01:30', '03:30')],
    [],
    'Europe/Berlin',
  )
  expect(daySchedule(
    date,
    slots,
    new Date('2026-03-29T00:45Z'),
    'Europe/Berlin',
  ).remaining).toBe(45)
})

it('uses city, day and trip fallbacks without overriding coordinates', () => {
  const cities = [{
    id: 'm',
    name: 'Москва',
    timezone: 'Europe/Moscow',
    latitude: 55.75,
    longitude: 37.61,
    countryCode: 'RU',
    countryId: null,
    countryName: 'Россия',
    regionName: null,
    retired: false,
    kind: 'settlement' as const,
    position: 0,
  }]
  expect(activityZone({ ...baliRide, cityId: 'm' }, cities)).toBe('Asia/Makassar')
  expect(activityZone({ ...baliDay.activities[1], cityId: 'm', timeZone: 'Bad/Zone' }, cities)).toBe('Europe/Moscow')
  expect(dayTimeZone(baliDay, cities)).toBe('Asia/Makassar')
  expect(dayTimeZone(null, [], 'Europe/Berlin')).toBe('Europe/Berlin')
  expect(dayTimeZone(null, [], 'Bad/Zone')).toBeUndefined()
})

it('finds the destination day before device midnight', () => {
  const slots = scheduleSlots(
    baliDay.date,
    [baliRide],
    [],
    'Europe/Moscow',
  )
  const result = daySchedule(
    baliDay.date,
    slots,
    new Date('2026-12-21T16:01Z'),
    'Europe/Moscow',
  )
  expect(result).toMatchObject({ today: true, next: baliRide, wait: 1084 })
})
