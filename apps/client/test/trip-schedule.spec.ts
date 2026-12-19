import type { Activity } from '../src/renderer/shared/types/models/activity'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applySchedule, conflicts, daySchedule, localClock, reorder, scheduleChanges } from '../src/renderer/components/03.domain/trip-info/lib/schedule'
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
    expect(daySchedule('2026-12-17', [flight], clock).current).toBe(flight)
    expect(daySchedule('2026-12-17', [flight], { ...clock, minutes: 60 }).current).toBeUndefined()
    expect(daySchedule(clock.date, [lunch, walk, { ...rest, status: 'completed' }], { ...clock, minutes: 540 })).toMatchObject({ current: walk, next: lunch })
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
