import type { DestinationReview, ReviewTrip, ReviewTripDay, ReviewTripOption } from '~/shared/types/models/destination-review'
import { computed, onMounted, ref, shallowReactive, shallowRef } from 'vue'
import { useRequest } from '~/plugins/request'

function linksFor(trips: ReviewTrip[]) {
  return trips.map(({ tripId, dates }) => ({ tripId, dates: [...dates].sort() }))
    .sort((a, b) => a.tripId.localeCompare(b.tripId))
}

export function useCityTripLinks(cityId: () => string | undefined, review: DestinationReview | null) {
  const drafts = shallowReactive(new Map<string, ReviewTrip[]>())

  if (review?.geoPlaceId)
    drafts.set(review.geoPlaceId, review.trips ?? [])

  const trips = computed({
    get: () => drafts.get(cityId() ?? '') ?? [],
    set: (links: ReviewTrip[]) => drafts.set(cityId() ?? '', links),
  })
  const initial = JSON.stringify(linksFor(trips.value))
  // A text-only edit must not overwrite a newer selection from another device.
  const changedLinks = computed(() => {
    const links = linksFor(trips.value)
    const samePlace = !review || cityId() === (review.geoPlaceId ?? undefined)

    return samePlace && JSON.stringify(links) === initial ? undefined : links
  })

  return { trips, changedLinks }
}

export function useReviewTrips(cityId: string, saved: ReviewTrip[]) {
  // A private draft lets Back dismiss the picker without changing the editor.
  const selected = ref(new Map(saved.map(trip => [trip.tripId, [...trip.dates]])))
  const options = shallowRef<ReviewTripOption[]>([])
  const days = ref(new Map<string, ReviewTripDay[] | null>())
  const loading = ref(true)
  const failed = ref(false)
  const query = ref('')
  const expanded = ref<string | null>(null)

  const filtered = computed(() => {
    const search = query.value.trim().toLocaleLowerCase()

    return options.value.filter(trip => trip.title.toLocaleLowerCase().includes(search))
  })

  async function loadTrips() {
    loading.value = true
    const result = await useRequest({
      key: `destination-reviews:trips:${cityId}`,
      fn: db => db.destinationReviews.getTripOptions(cityId),
      onError: () => { failed.value = true },
    })

    failed.value = !result
    loading.value = false

    if (!result)
      return

    const available = new Set(result.map(trip => trip.tripId))

    for (const id of selected.value.keys()) {
      if (!available.has(id))
        selected.value.delete(id)
    }

    // Freeze ordering for this session so rows never jump when checked.
    options.value = [...result].sort((a, b) => Number(selected.value.has(b.tripId)) - Number(selected.value.has(a.tripId)))
  }

  async function loadDays(tripId: string) {
    days.value.delete(tripId)
    const result = await useRequest({
      key: `destination-reviews:days:${tripId}`,
      fn: db => db.destinationReviews.getTripDays(tripId),
      onError: () => { days.value.set(tripId, null) },
    })

    if (!result) {
      days.value.set(tripId, null)

      return
    }

    // Leave previously selected dates removable after the last photo or plan entry is deleted.
    const existing = new Set(result.map(day => day.date))
    const missing = (selected.value.get(tripId) ?? []).filter(date => !existing.has(date))
    days.value.set(tripId, [...result, ...missing.map(date => ({ date, title: 'Нет в плане и галерее', mediaCount: 0 }))]
      .sort((a, b) => a.date.localeCompare(b.date)))
  }

  function toggleDays(tripId: string) {
    expanded.value = expanded.value === tripId ? null : tripId

    if (expanded.value && !days.value.has(tripId))
      void loadDays(tripId)
  }

  function toggleTrip(tripId: string, checked: boolean) {
    if (checked)
      selected.value.set(tripId, [])
    else
      selected.value.delete(tripId)
  }

  function toggleDay(tripId: string, date: string, checked: boolean) {
    const dates = new Set(selected.value.get(tripId))

    if (checked)
      dates.add(date)
    else
      dates.delete(date)

    selected.value.set(tripId, [...dates].sort())
  }

  function selection(): ReviewTrip[] {
    return options.value.flatMap(({ matchesCity: _, ...trip }) => {
      const dates = selected.value.get(trip.tripId)

      return dates ? [{ ...trip, dates: trip.hasGallery ? dates : [] }] : []
    })
  }

  onMounted(loadTrips)

  return {
    options,
    filtered,
    loading,
    failed,
    expanded,
    selected,
    days,
    query,
    toggleDays,
    toggleTrip,
    toggleDay,
    loadDays,
    loadTrips,
    selection,
  }
}
