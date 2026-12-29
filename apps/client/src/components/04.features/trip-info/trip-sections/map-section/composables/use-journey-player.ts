import type { Map as LibreMap } from 'maplibre-gl'
import type { Ref } from 'vue'
import type { Row } from '../lib/journey'
import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { TripCityRef } from '~/shared/types/models/geo-place'
import { useRafFn } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { dayTimeZone } from '~/components/03.domain/trip-info/lib/schedule'
import { useAppStore } from '~/shared/composables/use-store'
import { trackingService } from '~/shared/services/database/tracking.service'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { line, metres } from '../lib/journey'
import { ordered } from '../lib/segments'

export function useTracks(
  days: Ref<Row['day'][]>,
  enabled: Ref<boolean>,
  share: Ref<string>,
  zone: Ref<string | undefined>,
  cities: Ref<TripCityRef[]>,
) {
  const { auth } = useAppStore(['auth'])
  const tracks = shallowRef<MapRoute[]>([])
  const loading = ref(false)
  const errors = ref(0)
  const refresh = ref(0)
  const requests = computed(() => days.value.flatMap(day => day.date ? [{ id: day.id, date: day.date.slice(0, 10), trip: day.tripId, zone: dayTimeZone(day, cities.value, zone.value) }] : []))
  watch([enabled, share, () => auth.user?.id, () => JSON.stringify(requests.value), refresh], async (_, __, cleanup) => {
    let cancelled = false
    cleanup(() => {
      cancelled = true
    })
    tracks.value = []
    errors.value = 0
    loading.value = enabled.value

    if (!enabled.value)
      return

    const queue = requests.value
    const results: MapRoute[][] = queue.map(() => [])
    let cursor = 0
    async function worker() {
      while (cursor < queue.length) {
        const index = cursor++
        const day = queue[index]
        const result = results[index]

        try {
          const data = await trackingService.getTripDay(
            day.trip,
            day.date,
            share.value,
            day.zone,
          )

          if (cancelled)
            return

          for (const s of data.segments) {
            if (s.geometry.length < 2 || !s.geometry.every(isValidCoordinate))
              continue

            result.push({
              id: `gps:${day.id}:${s.id}`,
              dayId: day.id,
              overlay: 'gps',
              title: `GPS · ${day.date} · ${new Date(s.startedAt).toLocaleTimeString('ru', { timeZone: day.zone, hour: '2-digit', minute: '2-digit' })}`,
              points: [],
              geometry: s.geometry,
              distance: s.distanceM,
              duration: (s.endedAt - s.startedAt) / 1000,
              displayColor: '#c02679',
              isVisible: true,
              timestamps: s.simplifiedPoints?.map(p => p.tsUtc),
            })
          }
        }
        catch {
          if (cancelled)
            return

          errors.value++
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker))

    if (cancelled)
      return

    tracks.value = results.flat()
    loading.value = false
  }, { immediate: true })

  return { tracks, loading, errors, refresh }
}

interface Leg {
  path: Coordinate[]
  title: string
  weights: number[]
  lengths: number[]
  dayId: string
  id: string
}
function leg(
  path: Coordinate[],
  title: string,
  dayId: string,
  id: string,
  times?: number[],
): Leg {
  const weights = [0]
  const lengths = [0]

  for (let i = 1; i < path.length; i++) {
    lengths.push(lengths[i - 1] + metres(path[i - 1], path[i]))
    weights.push(times?.length === path.length ? times[i] - times[0] : lengths[i])
  }

  return {
    path,
    title,
    weights,
    lengths,
    dayId,
    id,
  }
}
export function useJourneyPlayer(rows: Ref<Row[]>, tracks: Ref<MapRoute[]>, map: Ref<LibreMap | null | undefined>) {
  const gps = ref(false)
  const speed = ref(1)
  const position = ref(0)
  const open = ref(false)
  const legs = computed(() => gps.value
    ? tracks.value.map(t => leg(
        line(t),
        t.title,
        t.dayId!,
        t.id,
        t.timestamps,
      ))
    : rows.value.flatMap((r) => {
        const title = `День ${r.number} · ${r.activity.startTime} · ${r.activity.title}`

        return ordered(r).map(item => leg(
          'coordinates' in item ? [item.coordinates] : line(item),
          title,
          r.day.id,
          item.id,
        ))
      }).filter(l => l.path.length))
  const index = computed(() => Math.min(Math.floor(position.value), legs.value.length - 1))
  const current = computed(() => legs.value[index.value])
  const marker = computed(() => {
    const item = current.value

    if (!open.value || !item)
      return

    const { path, weights, lengths } = item
    const target = (position.value - index.value) * weights[weights.length - 1]
    let low = 1
    let high = path.length - 1

    while (low < high) {
      const mid = (low + high) >> 1

      if (weights[mid] < target)
        low = mid + 1
      else high = mid
    }

    const a = path[low - 1]
    const b = path[low] ?? a
    const ratio = (target - weights[low - 1]) / (weights[low] - weights[low - 1] || 1)

    const along = lengths[low - 1] + ratio * ((lengths[low] ?? 0) - lengths[low - 1])
    const fraction = along / (lengths[lengths.length - 1] || 1)

    return { fraction, point: [((a[0] + ((b[0] - a[0] + 540) % 360 - 180) * ratio + 540) % 360) - 180, a[1] + (b[1] - a[1]) * ratio] as Coordinate, low }
  })
  const { pause, resume, isActive } = useRafFn(({ delta }) => {
    position.value = Math.min(legs.value.length, position.value + Math.min(delta, 100) * speed.value / (current.value?.path.length === 1 ? 1700 : 5500))

    if (position.value >= legs.value.length)
      pause()
  }, { immediate: false, fpsLimit: 25 })
  function toggle() {
    if (isActive.value)
      return pause()

    if (position.value >= legs.value.length)
      position.value = 0

    resume()
  }
  watch([gps, open], () => {
    pause()
    position.value = 0
  })
  watch([map, open, current], ([m, enabled, item], _, cleanup) => {
    if (!m || !enabled || !item || item.path.length < 2)
      return

    const id = 'journey-progress'
    function install(target: LibreMap, path: Coordinate[]) {
      if (target.getSource(id))
        return

      target.addSource(id, { type: 'geojson', lineMetrics: true, data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } } })
      target.addLayer({ id, source: id, type: 'line', paint: { 'line-width': 5, 'line-opacity': 0.9 } })
    }
    const restore = () => install(m, item.path)
    restore()
    m.on('style.load', restore)
    cleanup(() => {
      m.off('style.load', restore)

      if (m.getLayer(id))
        m.removeLayer(id)

      if (m.getSource(id))
        m.removeSource(id)
    })
  })
  watch(marker, (m) => {
    const target = map.value

    if (!m || !target)
      return

    const distance = current.value?.lengths.at(-1) ?? 0
    const localZoom = 15 - Math.min(1, Math.max(0, (distance - 3000) / 3000))
    const zoom = distance > 30000 ? Math.max(3, Math.log2(40075000 / distance) + 1) : localZoom
    target.jumpTo({ center: m.point, zoom })

    if (target.getLayer('journey-progress')) {
      target.setPaintProperty('journey-progress', 'line-gradient', ['step', ['line-progress'], '#e64913', m.fraction, 'rgba(0,0,0,0)'])
    }
  })
  const played = computed(() => new Set(legs.value.slice(0, index.value).map(l => l.id)))

  return {
    open,
    gps,
    speed,
    position,
    legs,
    current,
    marker,
    toggle,
    pause,
    isActive,
    played,
  }
}
