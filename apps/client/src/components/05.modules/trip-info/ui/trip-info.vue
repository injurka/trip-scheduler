<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useElementBounding, useIntersectionObserver, useWindowSize } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogMount } from '~/components/01.kit/kit-dialog-with-close'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { noteLinkResolverKey } from '~/components/01.kit/kit-markdown-viewer'
import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
import { ErrorPlaceholder } from '~/components/02.shared/error-placeholder'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import DayMetaBadges from '~/components/04.features/trip-info/trip-plan/ui/day-meta-badges.vue'
import TripPlanView from '~/components/04.features/trip-info/trip-plan/ui/trip-plan-view.vue'
import { useDisplay } from '~/shared/composables/use-display'
import { useConnectivity } from '~/shared/lib/connectivity'
import { lazyComponent } from '~/shared/lib/lazy-component'
import { TripSectionType } from '~/shared/types/models/trip'
import { useTripDayPreview } from '../composables/use-trip-day-preview'
import { useTripInfoView } from '../composables/use-trip-info-view'
import { useTripLinkPreview } from '../composables/use-trip-link-preview'
import SectionRenderer from './content/section-renderer.vue'
import DayNavigation from './controls/day-navigation.vue'
import DaysControls from './controls/days-controls.vue'
import DayHeader from './day-header.vue'
import TripInfoEmpty from './states/trip-info-empty.vue'
import TripInfoSkeleton from './states/trip-info-skeleton.vue'
import TripOverviewSkeleton from './states/trip-overview-skeleton.vue'
import TripDayPreviewDialog from './trip-day-preview-dialog.vue'
import TripLinkPreviewDialog from './trip-link-preview-dialog.vue'

const {
  retry: retryTrip,
  dayId,
  resolvedSectionId,
  sectionQuery,
  handleSaveTrip,
} = useTripInfoView()
const { plan, ui, sections } = useModuleStore(['plan', 'ui', 'sections'])
const { isOnline } = useConnectivity()
const { mdAndUp } = useDisplay()
const { width: windowWidth, height: windowHeight } = useWindowSize()
const { previewUrl, previewVisible, handleLinkClick } = useTripLinkPreview()

const TripMemoriesView = lazyComponent(() => import('~/components/04.features/trip-info/trip-memories/ui/trip-memories-view.vue'), { showLoader: true })
const TripEditInfoDialog = lazyComponent(() => import('~/components/04.features/trip-info/trip-edit-info-dialog/ui/trip-edit-info-dialog.vue'), { showLoader: true })
const DayRouteMap = lazyComponent(() => import('./content/day-route-map.vue'))
const TripOverviewContent = lazyComponent(() => import('./content/trip-overview.vue'), { loadingComponent: TripOverviewSkeleton, delay: 0 })
const {
  days,
  isLoading,
  fetchError,
  getPreviousDayId,
  getNextDayId,
  getSelectedDay,
} = storeToRefs(plan)
const { activeView, isViewMode } = storeToRefs(ui)
const isEditModalOpen = ref(false)
const tripInfoWrapperRef = ref<HTMLElement | null>(null)

const { left: wrapperLeft, width: wrapperWidth, bottom: wrapperBottom } = useElementBounding(tripInfoWrapperRef)

const dayNavigationWrapperRef = ref<HTMLElement | null>(null)
const dayNavigationIsVisible = ref(true)

const { stop: stopIntersectionObserver } = useIntersectionObserver(dayNavigationWrapperRef, ([{ isIntersecting }]) => {
  dayNavigationIsVisible.value = isIntersecting
})

const loadingSectionType = computed(() => sections.sections.find(item => item.id === resolvedSectionId.value)?.type)

const isNotes = computed(() => sectionQuery.value === 'notes'
  || sections.sections.some(item => item.id === resolvedSectionId.value && item.type === TripSectionType.NOTES))

const {
  previewDay,
  previewIndex,
  dayPreviewVisible,
  previewDays,
  openPreviewDay,
  resolveDay,
} = useTripDayPreview(days, isNotes)

const freeSpaceOnSide = computed(() => wrapperLeft.value)
const showFixedNavButtons = computed(() => mdAndUp.value && freeSpaceOnSide.value >= 240 && !dayNavigationIsVisible.value)
const isDayMetaBadges = computed(() => !!(getSelectedDay.value && (getSelectedDay.value.meta?.length || !isViewMode.value)))
const fixedNavPrevBtnStyle = computed(() => ({
  bottom: `${Math.max(20, windowHeight.value - wrapperBottom.value)}px`,
  left: `${wrapperLeft.value - 240}px`,
}))
const fixedNavNextBtnStyle = computed(() => ({
  bottom: `${Math.max(20, windowHeight.value - wrapperBottom.value)}px`,
  right: `${windowWidth.value - (wrapperLeft.value + wrapperWidth.value) - 240}px`,
}))

function handleEditTrip() {
  isEditModalOpen.value = true
}
function handleSelectPreviousDay() {
  plan.selectPreviousDay()
}
function handleSelectNextDay() {
  plan.selectNextDay()
}

provide(noteLinkResolverKey, resolveDay)

onUnmounted(() => {
  stopIntersectionObserver()
})
</script>

<template>
  <div ref="tripInfoWrapperRef" class="trip-info-wrapper" @click.capture="handleLinkClick">
    <AsyncStateWrapper
      :loading="isLoading || plan.isLoadingNewDay"
      :error="fetchError"
      :data="plan.trip ? days : null"
      :retry-handler="retryTrip"
      :transition="dayId ? 'fade' : 'slide-up'"
      class="trip-info-async-wrapper"
    >
      <template #loading>
        <TripInfoSkeleton
          :day-id="dayId"
          :section-query="sectionQuery"
          :section-type="loadingSectionType"
          :readonly="isViewMode"
        />
      </template>

      <template #error="{ retry }">
        <ErrorPlaceholder
          v-if="!isOnline"
          title="Недоступно офлайн"
          message="Это путешествие не сохранено для работы без интернета"
        />
        <ErrorPlaceholder
          v-else
          image-src="/images/smth-wrong.png"
          title="Что-то пошло не так"
          message="Произошла ошибка при загрузке данных"
          action-text="Попробовать снова"
          @action="retry"
        />
      </template>

      <template #success>
        <ErrorPlaceholder
          v-if="dayId && !getSelectedDay && plan.isShowingSavedTrip"
          title="Этого дня нет в сохранённой копии"
          :message="plan.isRefreshingTrip ? 'Проверяем обновления маршрута…' : 'Откройте обзор или обновите маршрут при подключении к сети.'"
        />
        <TripOverviewContent
          v-else-if="!dayId && !sectionQuery"
          :plan="plan"
          :sections="sections"
          @edit="handleEditTrip"
        />

        <template v-else-if="dayId && !sectionQuery && getSelectedDay">
          <DaysControls
            :wrapper-bounding="{
              left: wrapperLeft,
              width: wrapperWidth,
            }"
          />
          <div :key="plan.currentDayId!" class="trip-info-day-view">
            <KitDivider class="about-day" :is-loading="plan.isLoadingUpdateDay">
              о дне
            </KitDivider>
            <DayHeader />

            <div class="view-content">
              <Transition name="fade-view" mode="out-in">
                <TripPlanView
                  v-if="activeView === 'plan'"
                >
                  <template #footer>
                    <KitDivider v-if="getSelectedDay?.meta?.length || !isViewMode">
                      мета-информация
                    </KitDivider>

                    <DayMetaBadges
                      v-if="isDayMetaBadges"
                      :meta="getSelectedDay!.meta || []"
                      :readonly="isViewMode"
                      @update:meta="newMeta => plan.updateDayDetails(getSelectedDay!.id, { meta: newMeta })"
                    />

                    <DayRouteMap :day="getSelectedDay!" />
                  </template>
                </TripPlanView>

                <TripMemoriesView v-else-if="activeView === 'memories'" />
              </Transition>
            </div>

            <div ref="dayNavigationWrapperRef">
              <DayNavigation v-if="!isLoading && days.length > 1" />
            </div>
          </div>
        </template>

        <SectionRenderer
          v-else-if="resolvedSectionId"
          :section-id="resolvedSectionId"
          :days="days"
        />

        <KitDialogMount :open="isEditModalOpen">
          <TripEditInfoDialog
            v-model:visible="isEditModalOpen"
            :trip="plan.trip"
            @save="handleSaveTrip"
          />
        </KitDialogMount>
      </template>

      <template #empty>
        <TripInfoEmpty />
      </template>
    </AsyncStateWrapper>
  </div>

  <TripDayPreviewDialog
    v-if="previewDay"
    v-model:visible="dayPreviewVisible"
    :day="previewDay"
    :number="previewIndex + 1"
    :can-go-back="previewDays.length > 1"
    @back="previewDays.pop()"
    @open="openPreviewDay"
    @preview-link="handleLinkClick"
  />

  <TripLinkPreviewDialog
    v-if="previewUrl"
    v-model:visible="previewVisible"
    :url="previewUrl"
  />

  <Teleport to="body">
    <Transition name="fade">
      <KitBtn
        v-if="showFixedNavButtons && dayId"
        variant="outlined"
        color="secondary"
        class="fixed-nav-btn prev"
        :style="fixedNavPrevBtnStyle"
        :disabled="!getPreviousDayId"
        @click="handleSelectPreviousDay"
      >
        <Icon icon="mdi:chevron-left" />
        Предыдущий день
      </KitBtn>
    </Transition>
    <Transition name="fade">
      <KitBtn
        v-if="showFixedNavButtons && dayId"
        variant="outlined"
        color="secondary"
        class="fixed-nav-btn next"
        :style="fixedNavNextBtnStyle"
        :disabled="!getNextDayId"
        @click="handleSelectNextDay"
      >
        Следующий день
        <Icon icon="mdi:chevron-right" />
      </KitBtn>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.trip-info-day-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.trip-info-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  width: 100%;
}

:deep(.trip-info-async-wrapper) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  height: 100%;

  .async-state-wrapper-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
  }
}

.fixed-nav-btn {
  position: fixed;
  z-index: 5;
  width: 200px;
  justify-content: center;
  background-color: rgba(var(--bg-secondary-color-rgb), 0.7);
  backdrop-filter: blur(4px);
  padding: 10px 16px;

  &:not(:disabled):hover {
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
  }

  :deep(.iconify) {
    font-size: 1.2rem;
  }
}

.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

.fade-view-enter-active,
.fade-view-leave-active {
  transition: opacity 0.2s ease;
}
.fade-view-enter-from,
.fade-view-leave-to {
  opacity: 0;
}
@include media-down(sm) {
  .about-day {
    display: none;
  }
}
</style>
