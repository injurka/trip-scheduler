<script setup lang="ts">
import { computed, toRef } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { formatActivityDay, formatActivityDistance, formatActivityDuration, formatReviewCount } from '~/components/03.domain/activity-day-summary/format'
import { useCompletedRecording } from '../composables/use-completed-recording'

interface Props {
  timeZone: string
}

const props = defineProps<Props>()
const emit = defineEmits<{ review: [day: string], openMap: [day: string] }>()

const { result, day, refresh, dismiss } = useCompletedRecording(toRef(props, 'timeZone'))

const summary = computed(() => result.value && 'summary' in result.value ? result.value.summary : undefined)
const review = computed(() => summary.value?.review)
const hasIssues = computed(() => Boolean(review.value?.count || review.value?.pauses))
</script>

<template>
  <section v-if="result" class="completed-recording" aria-label="Итоги записи">
    <div role="status" class="overview" :aria-busy="result.state === 'loading'">
      <strong>{{ result.state === 'ready' ? 'Маршрут записан' : 'Запись остановлена' }}</strong>
      <span v-if="day">
        {{ formatActivityDay(day, false) }}
        <template v-if="result.state === 'ready' && summary"> · {{ formatActivityDistance(summary.totalDistanceM) }} за день</template>
      </span>
      <span v-if="result.state === 'loading'">Проверяем маршрут…</span>
      <span v-else-if="result.state === 'no-fix'">За время записи не получено GPS-точек.</span>
      <span v-else-if="result.state === 'storage'">Часть точек могла не сохраниться. Проверьте состояние GPS.</span>
      <span v-else-if="result.state === 'error'">Не удалось проверить маршрут.</span>
      <span v-else-if="result.state === 'offline'">Проверим весь день, когда появится связь.</span>
      <template v-else-if="result.state === 'pending' && summary">
        <span>В очереди на устройстве · {{ formatActivityDistance(summary.totalDistanceM) }}</span>
        <span v-if="summary.gapDurationMs">Паузы · {{ formatActivityDuration(summary.gapDurationMs) }}</span>
        <span>Проверим весь день после синхронизации.</span>
      </template>
      <template v-else-if="review">
        <span v-if="review.count">{{ formatReviewCount(review.count, true) }}</span>
        <span v-if="review.metroTrips">Возможно, метро · {{ formatActivityDuration(review.metroDurationMs) }} без GPS</span>
        <span v-if="review.pauses">Паузы между замерами · {{ review.pauses }}</span>
        <span v-if="!hasIssues">Спорных участков не найдено.</span>
      </template>
    </div>
    <KitBtn
      aria-label="Скрыть итоги записи"
      class="dismiss"
      size="sm"
      variant="text"
      icon="mdi:close"
      @click="dismiss"
    />
    <KitBtn
      v-if="result.state === 'error'"
      variant="tonal"
      size="sm"
      @click="refresh"
    >
      Повторить
    </KitBtn>
    <KitBtn
      v-else-if="result.state === 'ready' && hasIssues"
      variant="tonal"
      icon="mdi:map-search-outline"
      size="sm"
      @click="emit('review', day)"
    >
      Проверить маршрут
    </KitBtn>
    <KitBtn
      v-else-if="summary"
      variant="tonal"
      icon="mdi:map-outline"
      size="sm"
      @click="emit('openMap', day)"
    >
      Открыть карту
    </KitBtn>
  </section>
</template>

<style scoped lang="scss">
.completed-recording {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--p-s);
  padding: var(--p-m);
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
  border-radius: var(--r-l);
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
  line-height: 1.4;

  .overview {
    grid-area: 1 / 1 / 2 / -1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-wrap: anywhere;
  }

  .overview > :first-child,
  .overview > :nth-child(2) {
    padding-inline-end: 36px;
  }

  strong {
    font-size: 1.05rem;
    color: var(--fg-primary-color);
  }

  .dismiss {
    grid-area: 1 / 2;
    min-width: 36px;
    min-height: 36px;
  }

  > :last-child:not(.dismiss) {
    grid-column: 1 / -1;
    justify-self: start;
    min-height: 40px;
  }
}
</style>
