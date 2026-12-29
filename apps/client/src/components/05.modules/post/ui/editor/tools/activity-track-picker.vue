<script setup lang="ts">
import type { PostTrack } from '../../../lib/activity-track'
import { computed, ref, shallowRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import GeolocationMap from '~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'
import { trackingService } from '~/shared/services/database/tracking.service'
import { calendarDay } from '~/shared/services/tracking/track-processing'
import { extractPostTrack, trackLength, trackRoutes } from '../../../lib/activity-track'

interface Props {
  track?: PostTrack | null
  startDate?: string | null
}

const props = defineProps<Props>()
const emit = defineEmits<{ change: [track: PostTrack | null] }>()

const visible = ref(false)
const zone = ref(Intl.DateTimeFormat().resolvedOptions().timeZone)
const day = ref('')
const from = ref('00:00')
const to = ref('23:59')
const loading = ref(false)
const error = ref('')
const preview = shallowRef<PostTrack>([])
let revision = 0

const zones = computed(() => Array.from(new Set([zone.value, 'UTC', ...Intl.supportedValuesOf('timeZone')]), value => ({ label: value, value })))
const routes = computed(() => trackRoutes(preview.value))
const valid = computed(() => day.value && from.value && to.value && to.value >= from.value)

watch([day, zone, from, to, visible], () => {
  revision++
  preview.value = []
  error.value = ''
  loading.value = false
}, { flush: 'sync' })

function showPicker() {
  day.value = props.startDate?.slice(0, 10) || calendarDay(Date.now(), zone.value)
  from.value = '00:00'
  to.value = '23:59'
  visible.value = true
}
async function load() {
  const request = ++revision
  loading.value = true
  error.value = ''
  preview.value = []

  try {
    const data = await trackingService.getDay(day.value, zone.value)

    if (request !== revision)
      return

    preview.value = extractPostTrack(
      data.segments,
      day.value,
      zone.value,
      from.value,
      to.value,
    )

    if (!preview.value.length)
      error.value = 'Нет записанного пути за этот период. Проверьте время, часовой пояс и синхронизацию трекинга.'
  }
  catch {
    if (request === revision)
      error.value = 'Не удалось получить трек. Проверьте подключение или выберите более короткий интервал.'
  }
  finally {
    if (request === revision)
      loading.value = false
  }
}
function attach() {
  emit('change', preview.value)
  visible.value = false
}
</script>

<template>
  <section class="track-row">
    <strong>Трек активности{{ track ? ` · ${trackLength(track)}` : '' }}</strong>
    <KitBtn
      size="sm"
      variant="tonal"
      icon="mdi:map-marker-path"
      @click="showPicker"
    >
      {{ track ? 'Заменить' : 'Прикрепить трек' }}
    </KitBtn>
    <KitBtn
      v-if="track"
      variant="text"
      size="sm"
      @click="emit('change', null)"
    >
      Открепить
    </KitBtn>
  </section>
  <KitDialogWithClose v-model:visible="visible" title="Трек активности" :max-width="640">
    <div class="picker">
      <KitInput v-model="day" type="date" label="День записи" />
      <div>
        <KitSelectWithSearch
          label="Часовой пояс"
          :clearable="false"
          :model-value="zone"
          :items="zones"
          @update:model-value="value => { if (typeof value === 'string') zone = value }"
        />
      </div>
      <KitInput v-model="from" type="time" label="С" />
      <KitInput v-model="to" type="time" label="По (включительно)" />
      <p v-if="from > to" role="alert">
        Конец интервала должен быть в тот же день и не раньше начала.
      </p>
      <KitBtn variant="tonal" :disabled="!valid || loading" @click="load">
        {{ loading ? 'Загрузка…' : 'Показать путь' }}
      </KitBtn>
      <p v-if="error" role="alert">
        {{ error }}
      </p>
      <template v-if="preview.length">
        <GeolocationMap
          class="preview"
          :points="[]"
          :routes="routes"
          :center="preview[0][0]"
          mode="pan"
          height="clamp(170px, 30dvh, 300px)"
          :is-loading="false"
          :is-fullscreen="false"
          :with-fullscreen-control="false"
          :with-panel="false"
          use-static-renderer
        />
        <p>В пост попадёт копия пути без времени отдельных точек. Она не изменится при редактировании трекинга.</p>
      </template>
    </div>
    <template v-if="preview.length" #footer>
      <div class="confirm-track">
        <span>Читатели увидят маршрут целиком, включая начало и конец.</span>
        <KitBtn @click="attach">
          Прикрепить · {{ trackLength(preview) }}
        </KitBtn>
      </div>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.track-row {
  display: flex;
  margin-bottom: 18px;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px;
  background: var(--bg-secondary-color);
  border-radius: var(--r-m);

  strong {
    margin-right: auto;
  }
}
.confirm-track {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  width: 100%;

  span {
    flex: 1 1 220px;
  }
}
.picker {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  font-size: 14px;

  > * {
    min-width: 0;
  }
  > :nth-child(n + 5),
  .preview,
  p {
    grid-column: 1 / -1;
  }
  p {
    margin: 0;
    line-height: 1.5;
  }
  @media (max-width: 480px) {
    > :nth-child(-n + 2) {
      grid-column: 1 / -1;
    }
  }
}
</style>
