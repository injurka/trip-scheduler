import type { Day } from '~/shared/types/models/activity'
import { computed } from 'vue'
import { daySchedule, dayTimeZone, localClock, scheduleSlots } from '~/components/03.domain/trip-info/lib/schedule'
import { useCurrentTime } from '~/shared/composables/use-current-time'
import { useTripPlanStore } from '../trip-plan/store'

export function useTripClock() {
  const plan = useTripPlanStore()
  const now = useCurrentTime()
  const cities = computed(() => plan.trip?.cityRefs ?? [])
  const tripZone = computed(() => dayTimeZone(null, cities.value, plan.trip?.timeZone))
  const tripClock = computed(() => localClock(now.value, tripZone.value))
  function timetable(day: Day | null, activities = day?.activities ?? []) {
    const zone = dayTimeZone(day, cities.value, tripZone.value)
    const date = day?.date ?? null
    const slots = scheduleSlots(
      date,
      activities,
      cities.value,
      zone,
    )

    return {
      day,
      slots,
      read: (instant: Date) => daySchedule(
        date,
        slots,
        instant,
        zone,
      ),
    }
  }
  const selected = computed(() => timetable(plan.getSelectedDay, plan.getActivitiesForSelectedDay))
  const schedule = computed(() => selected.value.read(now.value))
  const utcDay = computed(() => now.value.toISOString().slice(0, 10))
  const nearby = computed(() => plan.calendarDays
    .filter(day => Math.abs(Date.parse(day.date!.slice(0, 10)) - Date.parse(utcDay.value)) <= 2 * 86400000)
    .map(day => timetable(day)))
  const live = computed(() => {
    const days = nearby.value.map(item => ({ day: item.day, schedule: item.read(now.value) }))

    return days.find(item => item.schedule.current)
      ?? days.find(item => item.schedule.today && item.schedule.next)
      ?? days.find(item => item.schedule.today)
  })
  const today = computed(() => live.value?.day ?? undefined)

  function localTimeLabel(id: string) {
    const slot = selected.value.slots.find(entry => entry.activity.id === id)

    if (!slot)
      return ''

    const { zone, activity } = slot
    const matches = cities.value.filter(city => city.timezone === zone)
    const city = matches.find(c => c.id === activity.cityId) ?? (matches.length === 1 ? matches[0] : undefined)
    const formatter = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' })
    const time = formatter.format(now.value).replace('GMT', 'UTC')

    return `${time} · ${city?.name ?? zone}`
  }

  return {
    today,
    schedule,
    tripClock,
    live,
    localTimeLabel,
  }
}
