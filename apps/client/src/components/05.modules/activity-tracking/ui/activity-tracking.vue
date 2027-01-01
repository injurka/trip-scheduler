<script setup lang="ts">
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
import { DayTrackDrawer } from '~/components/04.features/day-track-player'
import { useTrackingStore } from '~/shared/store/tracking.store'
import { useActivityTracking } from '../composables/use-activity-tracking'
import ActivityTrackingDays from './activity-tracking-days.vue'
import ActivityTrackingEmpty from './activity-tracking-empty.vue'
import ActivityTrackingHeader from './activity-tracking-header.vue'
import ActivityTrackingMetrics from './activity-tracking-metrics.vue'
import ActivityTrackingSkeleton from './activity-tracking-skeleton.vue'
import CompletedRecording from './completed-recording.vue'
import TrackingControlCard from './tracking-control-card.vue'

const trackingStore = useTrackingStore()

const {
  period,
  updatedAt,
  restDurationMs,
  timeZone,
  selectedDays,
  isLoading,
  isRefreshing,
  loadError,
  overallDistanceM,
  overallDurationMs,
  activeDaysCount,
  recordedDays,
  hasAnyData,
  isPlayerOpen,
  playerDayUtc,
  loadSummaries,
  refresh,
  setDaysRange,
  isToday,
  formatDay,
  formatDistance,
  formatDuration,
  formatTime,
  openDayOnMap,
  openDayReview,
  reviewOnOpen,
  openMemories,
  closePlayer,
} = useActivityTracking()

const live = computed(() => trackingStore.isRunning && trackingStore.hasFreshGps && !trackingStore.storageError && !trackingStore.hasPermissionDenied)
</script>

<template>
  <div class="activity-tracking-module">
    <h1>Трекинг активности</h1>
    <TrackingControlCard />
    <CompletedRecording :time-zone="timeZone" @review="openDayReview" @open-map="openDayOnMap" />
    <ActivityTrackingHeader
      :is-loading="isLoading"
      :is-refreshing="isRefreshing"
      :selected-days="selectedDays"
      @refresh="refresh"
      @select-days="setDaysRange"
      @open-memories="openMemories(trackingStore.isRunning || trackingStore.unsentCount > 0)"
    />

    <div v-if="loadError" role="status" class="refresh-message">
      {{ loadError }}. {{ updatedAt ? `Данные на ${updatedAt}.` : 'История пока недоступна.' }}
      <KitBtn size="xs" variant="tonal" @click="refresh">
        Повторить
      </KitBtn>
    </div>
    <AsyncStateWrapper
      v-if="!loadError || updatedAt"
      :key="period"
      :loading="isLoading"
      :data="hasAnyData ? recordedDays : null"
      :retry-handler="loadSummaries"
    >
      <template #loading>
        <ActivityTrackingSkeleton />
      </template>

      <template #empty>
        <ActivityTrackingEmpty
          :selected-days="selectedDays"
          :unsent-count="trackingStore.unsentCount"
          :is-tracking-running="trackingStore.isRunning"
          :is-supported="trackingStore.canToggle"
          :denied="trackingStore.hasPermissionDenied"
        />
      </template>

      <template #success="{ data }">
        <div class="activity-tracking-results" :class="{ 'is-refreshing': isRefreshing }">
          <ActivityTrackingMetrics
            :rest-formatted="formatDuration(restDurationMs)"
            :overall-distance-formatted="formatDistance(overallDistanceM)"
            :overall-duration-formatted="formatDuration(overallDurationMs)"
            :active-days-count="activeDaysCount"
            :selected-days="selectedDays"
          />

          <ActivityTrackingDays
            :days="data"
            :is-today="isToday"
            :is-tracking-running="live"
            :recording-in-progress="trackingStore.isRunning"
            :format-day="formatDay"
            :format-distance="formatDistance"
            :format-duration="formatDuration"
            :format-time="formatTime"
            @open-map="openDayOnMap"
            @review="openDayReview"
          />
        </div>
      </template>
    </AsyncStateWrapper>

    <!-- Drawer просмотра GPS-трекинга на карте -->
    <DayTrackDrawer
      :open="isPlayerOpen"
      :review-on-open="reviewOnOpen"
      :time-zone="timeZone"
      :day-utc="playerDayUtc"
      :day-summaries="recordedDays"
      @close="closePlayer"
    />
  </div>
</template>

<style scoped lang="scss">
h1 {
  margin: 0;
  font-size: clamp(1.35rem, 3vw, 1.8rem);
  letter-spacing: -0.025em;
}
.refresh-message {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--fg-secondary-color);
  font-size: 0.86rem;
}
.activity-tracking-module {
  max-width: 860px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--p-m);
}

.activity-tracking-results {
  display: flex;
  flex-direction: column;
  gap: var(--p-m);
  transition: opacity 0.2s ease;

  &.is-refreshing {
    opacity: 0.85;
  }
}
</style>
