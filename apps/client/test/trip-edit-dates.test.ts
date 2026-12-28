import { parseDate } from '@internationalized/date'
import { describe, expect, test } from 'bun:test'
import { ref } from 'vue'
import { useTripDates } from '../src/renderer/components/04.features/trip-info/trip-edit-info-dialog/model/use-trip-dates'

function setup() {
  const trip = ref({ startDate: '2027-06-10', endDate: '2027-06-20' })

  return { trip, ...useTripDates(trip) }
}

describe('trip edit dates', () => {
  test('counts both endpoints and keeps the duration when moving the trip', () => {
    const dates = setup()
    expect(dates.duration.value).toBe(11)
    dates.setDuration(3)
    expect(dates.endDate.value.toString()).toBe('2027-06-12')
    dates.setStartDate(parseDate('2028-02-28'))
    expect(dates.trip.value.endDate).toBe('2028-03-01T00:00:00.000Z')
    dates.setStartDate(parseDate('2028-12-31'))
    expect(dates.endDate.value.toString()).toBe('2029-01-02')
  })

  test('manual end updates duration and allows a single day', () => {
    const dates = setup()
    dates.setEndDate(parseDate('2027-06-13'))
    expect(dates.duration.value).toBe(4)
    dates.setEndDate(dates.startDate.value)
    expect(dates.duration.value).toBe(1)
    dates.setEndDate(parseDate('2027-06-09'))
    expect(dates.endDate.value.toString()).toBe('2027-06-10')
  })

  test('invalid input preserves the last end date and resets on reopen', () => {
    const dates = setup()

    for (const value of ['', null, 0, -1, 1.5, 99999999]) {
      dates.setDuration(value)
      expect(dates.durationError.value).toBeTruthy()
      expect(dates.trip.value.endDate).toBe('2027-06-20')
    }

    dates.trip.value = { startDate: '2027-07-01', endDate: '2027-07-02' }
    expect(dates.duration.value).toBe(2)
    expect(dates.durationError.value).toBeNull()
  })
})
