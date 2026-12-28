import type { CalendarDate } from '@internationalized/date'
import type { Ref } from 'vue'
import { parseDate } from '@internationalized/date'
import { computed, ref, watch } from 'vue'

interface TripDates {
  startDate?: string | Date
  endDate?: string | Date
}

function calendarDate(value?: string | Date) {
  return parseDate(new Date(value ?? Date.now()).toISOString().slice(0, 10))
}

export function useTripDates(trip: Ref<TripDates>) {
  const startDate = computed(() => calendarDate(trip.value.startDate))
  const endDate = computed(() => calendarDate(trip.value.endDate))
  const duration = ref<number | string | null>(null)
  const lastDate = parseDate('9999-12-31')
  const maxDays = computed(() => lastDate.compare(startDate.value) + 1)
  const durationError = computed(() => {
    const days = Number(duration.value)

    if (!Number.isInteger(days) || days < 1)
      return 'Укажите целое число дней от 1'

    if (days > maxDays.value)
      return 'Окончание выходит за пределы календаря'

    return null
  })

  function syncDuration() {
    duration.value = endDate.value.compare(startDate.value) + 1
  }

  watch(trip, syncDuration, { immediate: true, flush: 'sync' })

  function setEndDate(date: CalendarDate | null) {
    if (!date || date.compare(startDate.value) < 0)
      return

    trip.value.endDate = date.toDate('UTC').toISOString()
    syncDuration()
  }

  function setDuration(value: typeof duration.value = null) {
    duration.value = value

    if (!durationError.value)
      setEndDate(startDate.value.add({ days: Number(value) - 1 }))
  }

  function setStartDate(date: CalendarDate | null) {
    if (!date)
      return

    trip.value.startDate = date.toDate('UTC').toISOString()
    setDuration(duration.value)
  }

  return {
    startDate,
    endDate,
    duration,
    durationError,
    maxDays,
    setStartDate,
    setEndDate,
    setDuration,
  }
}
