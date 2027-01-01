<script setup lang="ts">
import type { RouterOutput } from '~/shared/types/trpc'
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { trpc } from '~/shared/services/trpc/trpc.service'

interface Props {
  tripId: string
  shareSlug?: string | null
  canEdit: boolean
  startDate: string
  endDate: string
}
const props = defineProps<Props>()

const data = ref<RouterOutput['trip']['getStatistics']>(null)
const loading = ref(false)
const refreshing = ref(false)
const error = ref('')
let request = 0
const modes = [
  { key: 'walk', label: 'Пешком', icon: 'mdi:walk', color: '#40a77b' },
  { key: 'bike', label: 'Велосипед', icon: 'mdi:bike', color: '#3c9aaf' },
  { key: 'vehicle', label: 'Автотранспорт', icon: 'mdi:car-outline', color: '#df7449' },
  { key: 'rail', label: 'Поезд', icon: 'mdi:train', color: '#9275ba' },
  { key: 'metro', label: 'Метро', icon: 'mdi:subway-variant', color: '#7959d5' },
  { key: 'ship', label: 'Судно', icon: 'mdi:ferry', color: '#008f89' },
  { key: 'plane', label: 'Самолёт', icon: 'mdi:airplane', color: '#a7548d' },
  { key: 'cable_car', label: 'Канатная дорога', icon: 'mdi:gondola', color: '#9b631e' },
  { key: 'moto', label: 'Мото', icon: 'mdi:motorbike', color: '#d04a71' },
  { key: 'bus', label: 'Автобус', icon: 'mdi:bus', color: '#527bce' },
  { key: 'unknown', label: 'Не определено', icon: 'mdi:map-marker-question-outline', color: '#92918f' },
] as const

const visibleModes = computed(() => modes
  .map(mode => ({
    ...mode,
    distance: data.value?.distanceM[mode.key] ?? 0,
    speed: mode.key === 'unknown' ? undefined : data.value?.speedByActivity?.[mode.key],
  }))
  .filter(mode => mode.distance > 0)
  .sort((a, b) => b.distance - a.distance))
const hasSpeed = computed(() => visibleModes.value.some(mode => mode.speed))
const totalM = computed(() => Object.values(data.value?.distanceM ?? {}).reduce((a, b) => a + b, 0))
const details = computed(() => data.value
  ? [
      { label: 'Кадры с оценкой 4–5', value: data.value.favoritePhotos, icon: 'mdi:star-outline' },
      { label: 'Текстовые воспоминания', value: data.value.textMemories, icon: 'mdi:text-box-outline' },
      { label: 'Заметки', value: data.value.notes, icon: 'mdi:notebook-outline' },
      { label: 'Документы', value: data.value.documents, icon: 'mdi:file-document-outline' },
      { label: 'Активности в плане', value: data.value.plannedActivities, icon: 'mdi:calendar-check-outline' },
      { label: 'Места в маршруте', value: data.value.plannedPlaces, icon: 'mdi:map-marker-outline' },
    ]
  : [])
const staleRange = computed(() => data.value && (data.value.startDate !== props.startDate || data.value.endDate !== props.endDate))

watch(() => [props.tripId, props.shareSlug], async () => {
  const current = ++request
  data.value = null
  error.value = ''
  loading.value = true
  refreshing.value = false

  try {
    const result = await trpc.trip.getStatistics.query({ tripId: props.tripId, shareSlug: props.shareSlug ?? undefined })

    if (current === request)
      data.value = result
  }
  catch {
    if (current === request)
      error.value = 'Не удалось загрузить статистику.'
  }
  finally {
    if (current === request)
      loading.value = false
  }
}, { immediate: true })

async function refresh() {
  if (!props.canEdit || refreshing.value)
    return

  const current = request
  refreshing.value = true
  error.value = ''

  try {
    const result = await trpc.trip.refreshStatistics.mutate({ tripId: props.tripId })

    if (current === request)
      data.value = result
  }
  catch (e) {
    if (current === request)
      error.value = e instanceof Error ? e.message : 'Не удалось обновить данные. Попробуйте ещё раз.'
  }
  finally {
    if (current === request)
      refreshing.value = false
  }
}
const number = (n: number) => n.toLocaleString('ru-RU')
const km = (m: number) => (m / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
const formatSpeed = (kmh: number) => kmh.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
const share = (distance: number) => (totalM.value ? distance / totalM.value * 100 : 0).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
const date = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
</script>

<template>
  <section class="trip-statistics" :aria-busy="loading || refreshing" aria-label="Паспорт путешествия">
    <header>
      <div>
        <span class="eyebrow">Путешествие в цифрах</span>
        <h2>Паспорт путешествия</h2>
        <div v-if="startDate && endDate" class="dates">
          <time :datetime="startDate">{{ date(startDate.slice(0, 10)) }} {{ startDate.slice(0, 4) }}</time>
          <template v-if="startDate !== endDate">
            <Icon icon="mdi:arrow-right-thin" />
            <time :datetime="endDate">{{ date(endDate.slice(0, 10)) }} {{ endDate.slice(0, 4) }}</time>
          </template>
        </div>
      </div>
      <div class="seal" aria-hidden="true">
        <span>Travel</span>
        <Icon icon="mdi:airplane" />
        <span>{{ startDate.slice(0, 4) }}</span>
      </div>
    </header>
    <KitBtn
      v-if="canEdit"
      class="refresh"
      variant="text"
      size="sm"
      icon="mdi:refresh"
      :disabled="loading || refreshing"
      @click="refresh"
    >
      {{ refreshing ? 'Считаем…' : 'Обновить данные' }}
    </KitBtn>
    <p v-if="error" class="error" role="alert">
      {{ error }}
    </p>
    <p v-if="loading" role="status">
      Загружаем сохранённые итоги…
    </p>
    <template v-else-if="data">
      <div class="highlights">
        <div><span><Icon icon="mdi:map-marker-path" /> По трекам</span><strong>{{ km(totalM) }} <small>км</small></strong></div>
        <div><span><Icon icon="mdi:camera-outline" /> Фотографии</span><strong>{{ number(data.photos) }}</strong></div>
        <div><span><Icon icon="mdi:movie-outline" /> Видеоистории</span><strong>{{ number(data.videos) }}</strong></div>
      </div>
      <div v-if="visibleModes.length" class="route-stats">
        <h3>В пути <Icon icon="mdi:map-marker-path" /></h3>
        <div class="modes">
          <article
            v-for="(mode, index) in visibleModes"
            :key="mode.key"
            class="mode"
            :style="{ '--mode-color': mode.color }"
          >
            <div class="stub" aria-hidden="true">
              <Icon :icon="mode.icon" />
              <span>№ {{ String(index + 1).padStart(2, '0') }}</span>
            </div>
            <div class="mode-label">
              {{ mode.label }}
            </div>
            <div class="distance">
              <strong>{{ km(mode.distance) }} <small>км</small></strong>
              <span>{{ share(mode.distance) }}%</span>
            </div>
            <div v-if="mode.speed" class="mode-speed">
              <b>{{ formatSpeed(mode.speed.medianKmh) }} км/ч</b>
              <span>{{ formatSpeed(mode.speed.p25Kmh) }}–{{ formatSpeed(mode.speed.p75Kmh) }} км/ч</span>
            </div>
            <span v-else-if="hasSpeed && mode.key !== 'unknown'" class="mode-speed">Мало замеров</span>
          </article>
        </div>
      </div>
      <p v-if="data.estimatedMetroDistanceM && data.estimatedMetroDurationMs" class="note">
        Метро без GPS · ≈ {{ km(data.estimatedMetroDistanceM) }} км за {{ Math.round(data.estimatedMetroDurationMs / 60_000) }} мин.
        Расчётный путь учитывается отдельно от замеров.
      </p>
      <p v-if="hasSpeed" class="note">
        На билетах указаны типичная скорость (медиана) и диапазон для центральных 50% времени движения по точным GPS-замерам.
      </p>
      <p v-else-if="visibleModes.length && data.speedByActivity" class="note">
        Недостаточно замеров для расчёта скорости.
      </p>
      <p v-else-if="canEdit && data.trackedDays && !data.speedByActivity" class="note">
        Обновите данные, чтобы рассчитать скорость по записанным трекам.
      </p>
      <p v-if="!data.trackedDays" class="note">
        Пока нет загруженных GPS-треков за даты поездки. Нулевые расстояния не означают, что вы не двигались.
      </p>
      <div v-if="data.longestDay" class="achievement">
        <Icon icon="mdi:flag-checkered" />
        <div><span>Рекорд дня</span><strong>{{ date(data.longestDay.date) }} · {{ km(data.longestDay.distanceM) }} км</strong></div>
      </div>
      <h3>Из дневника <Icon icon="mdi:book-open-page-variant-outline" /></h3>
      <dl class="details">
        <div v-for="item in details" :key="item.label">
          <dt><Icon :icon="item.icon" />{{ item.label }}</dt><dd>{{ number(item.value) }}</dd>
        </div>
      </dl>
      <p class="note">
        Трек владельца · {{ data.trackedDays }} дн. с GPS · {{ (data.movingDurationMs / 3600000).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) }} ч движения. Дни рассчитаны по часовому поясу путешествия. Расстояния зависят от полноты и точности GPS.
      </p>
      <footer v-if="canEdit">
        <span>Обновлено {{ new Date(data.computedAt).toLocaleString('ru-RU') }}</span>
        <span>Пересчёт по кнопке · не чаще раза в минуту</span>
      </footer>
      <p v-if="canEdit && staleRange" class="note">
        Даты поездки изменились. Обновите данные, чтобы пересчитать итоги.
      </p>
    </template>
    <p v-else-if="!error" class="empty">
      Здесь соберётся история поездки: кадры, километры и маленькие достижения. {{ canEdit ? 'Нажмите «Обновить данные», чтобы собрать первые итоги.' : 'Участники ещё не рассчитали итоги путешествия.' }}
    </p>
  </section>
</template>

<style scoped lang="scss">
.trip-statistics {
  container-type: inline-size;
  padding: clamp(16px, 3vw, 28px);
  border: 1px solid var(--border-color, #8883);
  border-radius: 24px;
  background:
    radial-gradient(color-mix(in srgb, var(--border-secondary-color) 45%, transparent) 0.7px, transparent 0.9px) 0 0 /
      14px 14px,
    var(--bg-secondary-color);
  min-width: 0;
}
header,
footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  align-items: center;
}
.eyebrow,
.seal,
.stub span {
  font-family: var(--font-mono, monospace);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--fg-accent-color);
}
header {
  flex-wrap: nowrap;
}
h2,
h3 {
  margin: 0;
}
h2 {
  margin: 6px 0;
  font-size: clamp(1.55rem, 5cqi, 2.5rem);
  line-height: 1.08;
  overflow-wrap: anywhere;
}
.dates {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  column-gap: 8px;
  font-size: 0.85rem;
  color: var(--fg-secondary-color);
}
.seal {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 96px;
  height: 96px;
  padding: 14px 0;
  box-sizing: border-box;
  border: 2px solid;
  border-radius: 50%;
  background: color-mix(in srgb, currentColor 6%, transparent);
  rotate: -10deg;
  opacity: 0.85;
  font-weight: 700;
  font-size: 10px;
  line-height: 1;
  letter-spacing: 0.18em;

  &::before {
    content: '';
    position: absolute;
    inset: 0.4em;
    border: 1px dashed;
    border-radius: inherit;
    opacity: 0.65;
  }

  svg {
    font-size: 3.2em;
    rotate: 45deg;
  }

  span:last-child {
    display: flex;
    align-items: center;
    gap: 0.4em;

    &::before,
    &::after {
      content: '';
      width: 0.6em;
      border-top: 1px solid;
    }
  }
}
.refresh {
  margin-top: 8px;
}
.highlights {
  display: grid;
  grid-template-columns: 1.25fr 1fr 1fr;
  margin: 20px 0 26px;
  padding: 18px 0;
  border-block: 1px solid var(--border-secondary-color);
}
.highlights > div {
  display: grid;
  gap: 8px;
  min-width: 0;
  & + div {
    border-left: 1px solid var(--border-secondary-color);
    padding-left: 4cqi;
  }
}
.highlights span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.highlights svg {
  color: var(--fg-accent-color);
  font-size: 1rem;
}
.highlights strong {
  font-size: clamp(1.45rem, 4cqi, 2.25rem);
  line-height: 1.1;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
}
small {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--fg-secondary-color);
}
.highlights span,
.note,
footer,
.empty {
  font-size: 0.8rem;
  line-height: 1.6;
  color: var(--fg-secondary-color);
}
h3 {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 24px 0 14px;
  font-size: 1.4rem;
  &::before {
    content: '';
    order: 1;
    flex: 1;
    border-top: 1px dashed var(--fg-secondary-color);
    opacity: 0.5;
  }
  svg {
    order: 2;
    color: var(--fg-accent-color);
  }
}
.modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
  gap: 14px;
}
.mode {
  --stub: 4rem;
  display: grid;
  grid-template-columns: var(--stub) minmax(0, 1fr);
  column-gap: 16px;
  grid-template-rows: auto 1fr auto;
  padding-right: 14px;
  background: var(--bg-primary-color);
  border-radius: 10px;
  mask-image:
    radial-gradient(circle at var(--stub) 0, transparent 6px, black 7px),
    radial-gradient(circle at var(--stub) 100%, transparent 6px, black 7px);
  mask-composite: intersect;
}
.stub {
  grid-row: 1 / 4;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  color: color-mix(in srgb, var(--mode-color) 75%, var(--fg-primary-color));
  background: color-mix(in srgb, var(--mode-color) 18%, transparent);
  border-right: 1px dashed var(--mode-color);
  border-left: 4px solid var(--mode-color);
  font-size: 1.85rem;
  span {
    color: inherit;
    font-weight: 600;
    font-size: 0.65rem;
  }
}
.mode-label {
  padding-top: 14px;
  font-size: 0.9rem;
  font-weight: 600;
}
.distance,
.mode-speed {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  color: var(--fg-secondary-color);
  font-size: 0.8rem;
}
.distance {
  justify-content: space-between;
  padding: 5px 0 12px;
  strong {
    color: var(--fg-primary-color);
    font-size: 1.5rem;
    overflow-wrap: anywhere;
  }
}
.mode-speed {
  padding-bottom: 12px;
  font-size: 0.75rem;
  b {
    color: var(--fg-primary-color);
  }
}
.achievement {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  margin: 24px 0;
  background: #40a77b12;
  border-radius: 16px;
}
.achievement > svg {
  font-size: 28px;
  flex-shrink: 0;
}
.achievement span,
.achievement strong {
  display: block;
  line-height: 1.6;
}
.achievement span {
  font-size: 0.8rem;
  color: var(--fg-secondary-color);
}
.details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
  margin-top: 0;
}
.details > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid #8882;
  padding: 12px 0;
}
dt {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
}
dt svg {
  flex-shrink: 0;
}
dd {
  margin: 0;
  font-weight: 600;
}
footer {
  padding-top: 16px;
  border-top: 1px solid #8882;
  font-size: 0.7rem;
  gap: 4px 16px;
}
.error {
  color: var(--fg-error-color, #c45148);
  font-size: 0.85rem;
}
@container (max-width: 42rem) {
  .details {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width: 32rem) {
  .highlights {
    grid-template-columns: 1fr 1fr;
    gap: 18px 0;
    > div:first-child {
      grid-column: 1 / -1;
      strong {
        font-size: 2rem;
      }
    }
    > div:nth-child(2) {
      padding: 0;
      border: none;
    }
  }
}
@container (max-width: 30rem) {
  header {
    position: relative;
    padding-top: 8px;
  }
  header > div:first-child {
    width: 100%;
  }
  h2 {
    padding-right: 80px;
  }
  .seal {
    position: absolute;
    top: 0;
    right: 0;
    width: 70px;
    height: 70px;
    padding: 10px 0;
    font-size: 8px;
  }
  .dates {
    margin-top: 12px;
    font-size: 0.76rem;
  }
  .mode {
    --stub: 3.25rem;
    column-gap: 12px;
  }
}
</style>
