import { computed } from 'vue'
import { daySchedule, dayTimeZone, localClock } from '~/components/03.domain/trip-info/lib/schedule'
import { useCurrentTime } from '~/shared/composables/use-current-time'
import { useTripPlanStore } from '../trip-plan/store'

export function useTripClock() {
  const plan = useTripPlanStore()
  const now = useCurrentTime()
  const zones = computed(() => new Map(plan.calendarDays.map(day => [day.id, dayTimeZone(day, plan.trip?.cityRefs)])))
  const tripClock = computed(() => localClock(now.value, dayTimeZone(null, plan.trip?.cityRefs)))
  const today = computed(() => {
    const clocks = new Map<string, string>()

    return plan.calendarDays.find((day) => {
      const zone = zones.value.get(day.id)

      if (zone && !clocks.has(zone))
        clocks.set(zone, localClock(now.value, zone).date)

      return day.date?.slice(0, 10) === (zone ? clocks.get(zone) : tripClock.value.date)
    })
  })
  const clock = computed(() => localClock(now.value, zones.value.get(plan.currentDayId ?? '')))
  const schedule = computed(() => daySchedule(plan.getSelectedDay?.date ?? null, plan.getActivitiesForSelectedDay, clock.value))

  return {
    today,
    schedule,
    tripClock,
    now,
    zones,
  }
}
