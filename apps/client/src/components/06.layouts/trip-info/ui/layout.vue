<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { usePreferredReducedMotion, useWindowScroll, useWindowSize } from '@vueuse/core'
import { KitBottomSheet } from '~/components/01.kit/kit-bottom-sheet'
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { AppFooter } from '~/components/02.shared/app-footer'
import { AppHeader } from '~/components/02.shared/app-header'
import { BackgroundEffects } from '~/components/02.shared/background-effects'
import { OfflineBanner } from '~/components/02.shared/offline-banner'
import { PageContent } from '~/components/02.shared/page-content'
import { ThemeManager } from '~/components/02.shared/theme-manager'
import { useTripPermissions } from '~/components/04.features/trip-info/composables/use-trip-permissions'
import { TripCommentsWidget } from '~/components/04.features/trip-info/trip-comments'
import { ETripPlanKeys } from '~/components/04.features/trip-info/trip-plan/store'
import { useModuleStore } from '~/components/05.modules/trip-info'
import { SECTION_TYPE_MAP } from '~/components/05.modules/trip-info/composables/use-trip-info-view'
import { useRequestStore } from '~/plugins/request'
import { AppRouteNames } from '~/shared/constants/routes'
import { vRipple } from '~/shared/directives/ripple'
import { isMobileApp } from '~/shared/lib/env'
import { useOfflineStore } from '~/shared/store/offline.store'
import { useThemeStore } from '~/shared/store/theme.store'
import { CommentParentType } from '~/shared/types/models/comment'
import { TripSectionType } from '~/shared/types/models/trip'
import { useTripInfoLayout } from '../composables'
import EditSectionDialog from './dialogs/edit-section-dialog.vue'
import QuickActions from './quick-actions.vue'

const layout = useTripInfoLayout()
const route = useRoute()
const router = useRouter()
const {
  plan,
  ui,
  sections,
} = useModuleStore(['plan', 'ui', 'sections'])
const offline = useOfflineStore()
const { canEdit, isOwner } = useTripPermissions()
const { mdAndUp, lgAndUp } = useDisplay()
const toast = useToast()
const theme = useThemeStore()
const preferredMotion = usePreferredReducedMotion()
const { y: scrollY } = useWindowScroll()
const { height: windowHeight, width: windowWidth } = useWindowSize()

// @ts-expect-error используются в template
const { mainNavigationRef, navigationWrapperRef } = layout
const { isLoading: isTripLoading, fetchError } = storeToRefs(plan)
const { isDaysPanelPinned, activeView, isParallelPlanView } = storeToRefs(ui)
const workspaceNavigationTarget = shallowRef<HTMLElement | null>(null)
const dayTrailSide = ref<'left' | 'right' | null>(null)
const sectionThemeColors: Partial<Record<TripSectionType, string>> = {
  [TripSectionType.BOOKINGS]: '#8b5cf6',
  [TripSectionType.FINANCES]: '#22c55e',
  [TripSectionType.CHECKLIST]: '#f97316',
  [TripSectionType.MEMORIES]: '#ec4899',
  [TripSectionType.NOTES]: '#06b6d4',
  [TripSectionType.DOCUMENTS]: '#6366f1',
  [TripSectionType.MAP]: '#10b981',
}
const directSectionThemeColors: Record<string, string> = {
  'overview': '#3b82f6',
  'trip-map': '#10b981',
  'daily-route': '#f59e0b',
}
const isDesktop = mdAndUp

const savedEntry = computed(() => plan.trip && offline.savedTrips[plan.trip.id])
const offlineStatus = computed(() => ({
  savedTrip: plan.isShowingSavedTrip,
  refreshing: plan.isRefreshingTrip,
  savedAt: savedEntry.value?.planSyncedAt ?? savedEntry.value?.savedAt,
}))

const compactHeader = computed(() => layout.isMobile.value && (isTripLoading.value || (!!plan.trip && !fetchError.value)))
const dayId = computed(() => route.query.day as string)
const isDayView = computed(() => !!dayId.value && layout.activeTabId.value === 'daily-route')
const hasPinnedDaysPanel = computed(() => lgAndUp.value && isDaysPanelPinned.value && isDayView.value && !fetchError.value)
const isMapView = computed(() => route.query.section === 'map')
const isNotesView = computed(() => {
  const q = route.query.section as string

  if (!q)
    return false

  if (q === 'notes')
    return true

  const section = sections.sections.find(s => s.id === q || SECTION_TYPE_MAP[s.type] === q)

  return section?.type === TripSectionType.NOTES
})
const isFloatingWorkspace = computed(() => (isMapView.value || isNotesView.value) && isDesktop.value && !isMobileApp)
const isInlineNavigation = computed(() => isDesktop.value && !isFloatingWorkspace.value)
const isMapWorkspace = computed(() => isMapView.value && isFloatingWorkspace.value)
const isWideMode = computed(() => isParallelPlanView.value || isMapView.value || isNotesView.value)
const hasWaveBackground = computed(() => !isWideMode.value && !fetchError.value && theme.backgroundSettings.enableContentDimming)
const dayTrailDayId = computed(() => {
  if (!hasWaveBackground.value || windowWidth.value <= 1000 || preferredMotion.value === 'reduce')
    return undefined

  return layout.activeTabId.value === 'daily-route' ? dayId.value : undefined
})
const isScrolledPastThreshold = computed(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined')
    return false

  if (isNotesView.value || isMapView.value)
    return false

  const threshold = windowHeight.value || window.innerHeight || 0

  if (threshold <= 0)
    return false

  return scrollY.value >= threshold
})

// An explicit download also fetches the route. Use it without another
// request, but never replace a plan the user is editing.
watch(() => savedEntry.value?.savedAt, (time, previous) => {
  const entry = savedEntry.value

  if (!entry || !previous || !time || !ui.isViewMode || !offline.isTripDownloading(entry.id))
    return

  cancelRefresh()
  const data = JSON.parse(JSON.stringify(entry.data))
  plan.isShowingSavedTrip = false
  plan.applyTripData(data, plan.currentDayId)
  sections.setSections(data.sections ?? [])
})

watch([canEdit, () => plan.trip], ([allowed, trip]) => {
  if (trip && !allowed)
    ui.setInteractionMode('view')
}, { immediate: true })

watch([dayTrailDayId, () => route.params.id], ([nextDayId, tripId], [previousDayId, previousTripId]) => {
  if (!nextDayId || !previousDayId || nextDayId === previousDayId || tripId !== previousTripId) {
    dayTrailSide.value = null

    return
  }

  const dayIndex = plan.days.findIndex(day => day.id === nextDayId)

  if (dayIndex >= 0)
    dayTrailSide.value = dayIndex % 2 === 0 ? 'left' : 'right'
  else
    dayTrailSide.value = null
})

function cancelRefresh() {
  useRequestStore().abort(ETripPlanKeys.FETCH_TRIP_DETAILS)
}
function refreshTrip() {
  if (plan.isShowingSavedTrip && typeof route.params.id === 'string')
    void plan.fetchTripDetails(route.params.id, plan.currentDayId ?? undefined, sections.setSections)
}

function goBack() {
  if (layout.activeTabId.value === 'overview')
    void router.push({ name: AppRouteNames.TripList })
  else if (router.options.history.state.back)
    router.back()
  else
    void layout.selectSection('overview')
}

function handleReadOnlyClick() {
  toast.info('Вы не можете редактировать, так как это не ваше путешествие')
}
function toggleMode() {
  const newMode = ui.isViewMode ? 'edit' : 'view'

  if (newMode === 'edit')
    ui.clearCollapsedState()

  ui.setInteractionMode(newMode)
}
function getSectionThemeColor(id: string): string {
  const directColor = directSectionThemeColors[id]

  if (directColor)
    return directColor

  const section = sections.sections.find(s => s.id === id)

  if (!section)
    return 'var(--fg-accent-color)'

  return sectionThemeColors[section.type] ?? 'var(--fg-accent-color)'
}
function scrollToTop() {
  window.scrollTo({
    top: 0,
    behavior: 'smooth',
  })
}
</script>

<template>
  <AppHeader
    :floating="isFloatingWorkspace"
    :start-inset="hasPinnedDaysPanel ? 'var(--trip-days-panel-width)' : undefined"
  >
    <template v-if="compactHeader" #context>
      <button
        class="trip-tool"
        type="button"
        :aria-label="layout.activeTabId.value === 'overview' ? 'К путешествиям' : 'Назад'"
        @click="goBack"
      >
        <Icon icon="mdi:arrow-left" />
      </button>
      <div v-if="isTripLoading" class="trip-heading-placeholder">
        <KitSkeleton width="78%" height="18px" />
      </div>
      <button
        v-else
        type="button"
        class="trip-heading"
        :aria-label="`${plan.trip?.title} — открыть разделы`"
        aria-haspopup="dialog"
        :aria-expanded="layout.isDrawerOpen.value"
        @click="layout.isDrawerOpen.value = true"
      >
        {{ plan.trip?.title }}
      </button>
      <OfflineBanner v-bind="offlineStatus" @refresh="refreshTrip" @cancel="cancelRefresh" />
      <div v-if="isTripLoading" class="trip-tool">
        <KitSkeleton width="22px" height="22px" border-radius="50%" />
      </div>
      <button
        v-else-if="canEdit"
        class="trip-tool"
        type="button"
        :class="{ 'is-editing': !ui.isViewMode }"
        :aria-label="ui.isViewMode ? 'Редактировать' : 'Завершить редактирование'"
        @click="toggleMode"
      >
        <Icon :icon="ui.isViewMode ? 'mdi:pencil-outline' : 'mdi:check'" />
      </button>
      <button
        v-else-if="!isOwner"
        class="trip-tool"
        type="button"
        aria-label="Только просмотр"
        @click="handleReadOnlyClick"
      >
        <Icon icon="mdi:lock-outline" />
      </button>
    </template>
    <template #center>
      <div v-if="isFloatingWorkspace" ref="workspaceNavigationTarget" />
      <OfflineBanner
        v-bind="offlineStatus"
        :class="{ 'workspace-offline-status': isFloatingWorkspace }"
        @refresh="refreshTrip"
        @cancel="cancelRefresh"
      />
    </template>
  </AppHeader>

  <main
    class="main"
    :class="{
      'is-notes-view': isNotesView,
      'is-notes-workspace': isNotesView && isFloatingWorkspace,
      'is-map-workspace': isMapWorkspace,
    }"
  >
    <div class="main-content">
      <PageContent
        as="div"
        :waves="hasWaveBackground"
        :solid="hasWaveBackground"
        :trail-side="dayTrailSide"
        :trail-key="dayTrailDayId"
        :class="[
          { 'has-error': fetchError },
          { 'is-panel-pinned': hasPinnedDaysPanel },
          { 'is-wide-mode': isWideMode },
          activeView,
        ]"
        @trail-end="dayTrailSide = null"
      >
        <Teleport :to="workspaceNavigationTarget ?? 'body'" :disabled="!isFloatingWorkspace || !workspaceNavigationTarget">
          <nav
            v-if="!compactHeader"
            ref="mainNavigationRef"
            class="main-navigation"
            :class="{
              'main-navigation--floating': isFloatingWorkspace,
              'main-navigation--inline': isInlineNavigation,
            }"
            aria-label="Разделы путешествия"
          >
            <div class="main-navigation-left">
              <KitTooltip text="Назад">
                <button
                  v-ripple
                  class="nav-button"
                  type="button"
                  aria-label="Назад"
                  @click="isFloatingWorkspace ? goBack() : router.back()"
                >
                  <Icon icon="mdi:arrow-left" />
                </button>
              </KitTooltip>
              <template v-if="isInlineNavigation">
                <KitSkeleton
                  v-if="isTripLoading"
                  width="min(240px, 100%)"
                  height="20px"
                />
                <span v-else-if="plan.trip?.title" class="navigation-trip-title">{{ plan.trip.title }}</span>
              </template>
            </div>

            <div ref="navigationWrapperRef" class="navigation-wrapper">
              <template v-if="isTripLoading">
                <KitSkeleton class="section-control-skeleton" height="40px" border-radius="12px" />
              </template>
              <template v-else>
                <button
                  v-ripple
                  type="button"
                  class="current-section"
                  :aria-expanded="layout.isDrawerOpen.value || layout.isLayoutDropdownOpen.value"
                  @click="layout.handleCurrentSectionClick"
                >
                  <Icon v-if="layout.activeTab.value?.icon" :icon="layout.activeTab.value.icon" class="current-section-icon" />
                  <span class="current-section-label">
                    <span class="current-section-title">{{ layout.activeTab.value?.label }}</span>
                    <span v-if="isFloatingWorkspace && plan.trip?.title" class="current-trip-title" :title="plan.trip.title">{{ plan.trip.title }}</span>
                  </span>
                  <Icon icon="mdi:chevron-down" class="chevron-icon" :class="{ 'is-open': layout.isLayoutDropdownOpen.value }" />
                </button>

                <Transition name="fade-dropdown">
                  <div v-if="!layout.isMobile.value && layout.isLayoutDropdownOpen.value" class="sections-dropdown-panel">
                    <ul class="sections-list">
                      <li
                        v-for="item in layout.tabItems.value"
                        :key="item.id"
                        v-ripple
                        class="section-item"
                        :class="{ 'is-active': layout.activeTab.value?.id === item.id }"
                        :style="{ '--section-theme-color': getSectionThemeColor(item.id) }"
                        role="button"
                        tabindex="0"
                        @keydown.enter.prevent="layout.selectSection(item.id)"
                        @keydown.space.prevent="layout.selectSection(item.id)"
                        @click="layout.selectSection(item.id)"
                      >
                        <div class="section-item-icon-wrapper">
                          <Icon :icon="item.icon!" class="section-item-icon" />
                        </div>
                        <span class="section-item-label">{{ item.label }}</span>
                        <Icon
                          v-if="layout.activeTab.value?.id === item.id"
                          icon="mdi:check"
                          class="section-item-check"
                        />
                        <button
                          v-if="canEdit && !ui.isViewMode && !['daily-route', 'overview', 'trip-map'].includes(item.id)"
                          class="section-item-edit-btn"
                          aria-label="Настроить раздел"
                          data-kit-tooltip
                          @click.stop="layout.openEditDialog(item.id)"
                        >
                          <Icon icon="mdi:pencil-outline" />
                        </button>
                      </li>
                    </ul>
                  </div>
                </Transition>
              </template>
            </div>

            <div class="main-navigation-right">
              <template v-if="isTripLoading">
                <KitSkeleton width="40px" height="40px" border-radius="50%" />
              </template>
              <template v-else>
                <TripCommentsWidget
                  v-if="isDayView"
                  :parent-id="dayId"
                  :parent-type="CommentParentType.DAY"
                />
                <KitTooltip v-if="canEdit" :text="ui.isViewMode ? 'Перейти в режим редактирования' : 'Перейти в режим просмотра'">
                  <button
                    class="nav-button"
                    type="button"
                    :class="{ 'is-editing': !ui.isViewMode }"
                    :aria-pressed="!ui.isViewMode"
                    :aria-label="ui.isViewMode ? 'Редактировать' : 'Завершить редактирование'"
                    @click="toggleMode"
                  >
                    <Icon width="18" height="18" :icon="ui.isViewMode ? 'mdi:pencil-outline' : 'mdi:eye-outline'" />
                    <span v-if="isInlineNavigation">{{ ui.isViewMode ? 'Редактировать' : 'Готово' }}</span>
                  </button>
                </KitTooltip>
                <KitTooltip v-else-if="!isOwner" text="Вы не можете редактировать, так как это не ваше путешествие">
                  <button
                    v-ripple
                    class="nav-button nav-button--readonly"
                    type="button"
                    aria-label="Только просмотр"
                    @click="handleReadOnlyClick"
                  >
                    <Icon width="18" height="18" icon="mdi:lock-outline" />
                  </button>
                </KitTooltip>
              </template>
            </div>
          </nav>
        </Teleport>

        <slot />

        <Transition name="scroll-top">
          <div
            v-if="isDesktop && isScrolledPastThreshold"
            class="scroll-top-wrapper"
          >
            <KitTooltip text="Подняться вверх" placement="left">
              <button
                v-ripple
                type="button"
                class="scroll-top-btn"
                aria-label="Подняться вверх"
                @click="scrollToTop"
              >
                <Icon icon="mdi:arrow-up" />
              </button>
            </KitTooltip>
          </div>
        </Transition>
      </PageContent>
    </div>

    <QuickActions
      v-if="compactHeader && !isMapView && !isNotesView && !ui.isMemoriesTrackPlayerOpen && !ui.isDaysPanelOpen"
      :loading="isTripLoading"
      :active-id="layout.activeTabId.value"
      :has-days="!!plan.days.length"
      :today="!!layout.today.value"
      :expanded="layout.isDrawerOpen.value"
      @select="layout.selectSection($event, true)"
      @more="layout.isDrawerOpen.value = true"
    />
    <BackgroundEffects v-if="!isMapWorkspace" />
    <AppFooter
      v-if="!isMapView && !isNotesView"
      :class="{ 'is-panel-pinned': hasPinnedDaysPanel }"
    />
  </main>

  <ThemeManager />

  <KitBottomSheet
    v-model="layout.isDrawerOpen.value"
    title="Разделы"
  >
    <ul class="sheet-sections-list">
      <li
        v-for="item in layout.tabItems.value"
        :key="item.id"
        v-ripple
        :class="{ 'is-active': layout.activeTab.value?.id === item.id }"
        :style="{ '--section-theme-color': getSectionThemeColor(item.id) }"
        role="button"
        tabindex="0"
        @keydown.enter.prevent="layout.selectSection(item.id)"
        @keydown.space.prevent="layout.selectSection(item.id)"
        @click="layout.selectSection(item.id)"
      >
        <div class="sheet-section-icon-wrapper">
          <Icon :icon="item.icon!" class="sheet-section-icon" />
        </div>
        <span class="sheet-section-label">{{ item.label }}</span>
        <Icon
          v-if="layout.activeTab.value?.id === item.id"
          icon="mdi:check"
          class="sheet-section-check"
        />
      </li>
    </ul>
  </KitBottomSheet>

  <EditSectionDialog
    v-model:visible="layout.isEditSectionDialogOpen.value"
    :section="layout.sectionToEdit.value"
    @save="layout.handleUpdateSection"
  />
</template>

<style scoped lang="scss">
:global(html:has(.is-map-workspace)) {
  scrollbar-gutter: auto;
}

.main {
  display: flex;
  flex-direction: column;
  flex: 1;
  position: relative;
  overflow-x: clip;
  min-height: 100dvh;
  box-sizing: border-box;

  @media (max-width: 768px) {
    background-color: var(--bg-primary-color);
  }
}

:global(.is-mobile-app .main),
:global(.is-tauri .main) {
  background-color: var(--bg-primary-color);
}

.main {
  // Заметки занимают ровно высоту вьюпорта, скролл живёт внутри секции (дерево файлов, .editor-body).
  // Без явной высоты flex-элемент растягивается по контенту, `#app` (min-height: 100dvh) растёт вместе с ним,
  // и внутренние скролл-контейнеры остаются нерабочими (колесо "съедается" overscroll-behavior: contain).
  &.is-notes-view {
    flex: 0 0 auto;
    // Keyboard-Aware: редактор заметок сжимается до видимой области над клавиатурой
    height: var(--visible-height, 100dvh);
    min-height: 0;
    overflow: hidden;
  }

  &.is-notes-workspace {
    --notes-content-top: calc(var(--header-height) + var(--safe-area-inset-top));

    .content-wrapper.is-wide-mode:not(.has-error) {
      padding-top: 0;
    }
  }

  &.is-map-workspace {
    --trip-map-overlay-top: 72px;

    flex: 0 0 auto;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;

    .content-wrapper.is-wide-mode {
      padding: 0;
      isolation: auto;
    }

    .content-wrapper.has-error {
      padding-top: var(--trip-map-overlay-top);
    }

    :deep(.map-skeleton-wrapper) {
      height: 100%;
      min-height: 0;
      margin: 0;
      border: 0;
      border-radius: 0;
    }

    :deep(.floating-sidebar-skeleton) {
      top: var(--trip-map-overlay-top);
      height: calc(100% - var(--trip-map-overlay-top) - 16px);
    }
  }

  &-navigation {
    margin: 0 auto;
    display: flex;
    justify-content: space-between;
    align-items: center;
    max-width: 1000px;
    width: 100%;
    padding: 0 8px;
    padding-top: 16px;
    flex-shrink: 0;

    .nav-button {
      width: 40px;
      height: 40px;
      box-shadow: var(--s-s);
      border-radius: var(--r-full);
      border: 1px solid transparent;
      background-color: var(--bg-secondary-color);
      color: var(--fg-secondary-color);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.4rem;
      cursor: pointer;
      transition: all 0.2s ease;
      flex-shrink: 0;

      &:hover {
        color: var(--fg-accent-color);
        background-color: var(--bg-hover-color);
        border-color: var(--border-secondary-color);
      }

      &--readonly {
        cursor: not-allowed;
        opacity: 0.75;

        &:hover {
          color: var(--fg-secondary-color);
          background-color: var(--bg-secondary-color);
          border-color: transparent;
        }
      }
    }

    .navigation-wrapper {
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
    }

    .current-section {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 24px;
      border-radius: var(--r-m);
      cursor: pointer;
      transition: background-color 0.2s ease;
      text-align: center;
      height: 40px;
      min-width: 0;
      width: 100%;

      &:hover {
        background-color: var(--bg-hover-color);
      }

      .chevron-icon {
        font-size: 1.2rem;
        color: var(--fg-secondary-color);
        transition: transform 0.2s ease;
        margin-left: 4px;

        &.is-open {
          transform: rotate(180deg);
        }
      }

      &-icon {
        font-size: 1.5rem;
        color: var(--fg-secondary-color);
      }

      &-title {
        font-size: 1.4rem;
        font-weight: 600;
        color: var(--fg-primary-color);
        margin: 0;
        font-family: var(--font-accent);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;

        @include media-down(sm) {
          font-size: 1.1rem;
        }
      }

      &-label {
        min-width: 0;
        display: grid;
      }
    }

    &-right,
    &-left {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 136px;
    }
    &-right {
      justify-content: flex-end;
    }
    &-left {
      width: 136px;
    }
  }

  &-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    padding-inline: var(--safe-area-inset-left) var(--safe-area-inset-right);

    // Хедер и футер absolute (вне потока) — отступы от них лежат на .content-wrapper:
    // фон тянется под хедером и футером, контент начинается и заканчивается с безопасными отступами
    .content-wrapper {
      padding-top: calc(var(--header-height) + var(--safe-area-inset-top));
      padding-bottom: calc(var(--footer-height) + var(--safe-area-inset-bottom) + 16px);
    }
  }
}

.main-navigation--inline {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) fit-content(40%) auto;
  gap: 12px;
  margin: 12px auto 16px;
  padding: 0;

  .main-navigation-left {
    width: auto;
    min-width: 0;
    gap: 12px;
  }

  .navigation-trip-title {
    font: 650 1.15rem / 1.35 var(--font-accent);
    color: var(--fg-primary-color);
    overflow-wrap: anywhere;
  }

  .navigation-wrapper {
    position: static;
    justify-self: end;
    min-width: 0;

    .section-control-skeleton {
      min-width: 116px;
    }
  }

  .main-navigation-right {
    width: auto;
    gap: 4px;

    .nav-button:not(.nav-button--readonly) {
      width: auto;
      gap: 6px;
      padding-inline: 10px;
      border-radius: var(--r-m);
      font-size: 0.875rem;
      font-weight: 550;
      white-space: nowrap;
    }
  }

  .nav-button {
    height: 44px;
    width: 44px;
    background: transparent;
    box-shadow: none;
    font-size: 1.2rem;

    &:hover {
      background: var(--bg-hover-color);
    }

    &.is-editing {
      color: var(--fg-accent-color);
      background: var(--bg-accent-overlay-color);
    }
  }

  .main-navigation-left .nav-button {
    background: var(--bg-secondary-color);

    &:hover {
      background: var(--bg-hover-color);
    }
  }

  .current-section {
    gap: 8px;
    height: auto;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-m);
    background: var(--bg-secondary-color);
    text-align: left;

    &:hover,
    &[aria-expanded='true'] {
      background: var(--bg-accent-overlay-color);
    }

    &-icon {
      flex-shrink: 0;
      font-size: 1.15rem;
      color: var(--fg-accent-color);
    }

    &-title {
      font-size: 0.9375rem;
      font-weight: 650;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .chevron-icon {
      flex-shrink: 0;
      font-size: 1rem;
      margin-left: 2px;
    }
  }

  &:deep(button:focus-visible) {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
}

.main-navigation.main-navigation--floating {
  width: max-content;
  min-width: 274px;
  gap: 4px;
  padding: 2px 4px;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full);
  background: var(--bg-secondary-color);
  box-shadow: var(--s-m);

  .main-navigation-left,
  .main-navigation-right {
    width: auto;
  }

  .navigation-wrapper {
    flex: 1;
    min-width: 0;
  }

  .nav-button {
    width: 36px;
    height: 36px;
    background: transparent;
    box-shadow: none;

    &:hover {
      background: var(--bg-hover-color);
    }
  }

  .nav-button:focus-visible,
  .current-section:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }

  .current-section {
    justify-content: center;
    gap: 8px;
    padding: 0 10px;
    border-radius: var(--r-full);
    text-align: left;

    &-icon {
      color: var(--fg-accent-color);
      font-size: 1.25rem;
    }

    &-title {
      font-size: 0.9rem;
    }
  }
}

.current-trip-title {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.72rem;
  color: var(--fg-secondary-color);
}

.workspace-offline-status {
  position: absolute;
  top: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
}

.content-wrapper {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  transition: margin-left 0.3s ease;

  &.has-error {
    background: transparent;
  }

  &.is-panel-pinned {
    @include media-down(xl) {
      margin-left: var(--trip-days-panel-width);
      padding-inline: 20px;
    }
  }

  &.is-wide-mode {
    max-width: 100%;
    height: 100%;
    padding: 0;
    padding-top: calc(var(--header-height) + var(--safe-area-inset-top));
    align-items: center;

    :deep() {
      .navigation-back-container,
      .controls,
      .day-header,
      .day-navigation,
      .divider-with-action {
        max-width: 1000px;
        width: 100%;
        margin-left: auto;
        margin-right: auto;
      }

      .divider-with-action {
        position: relative;
      }

      .trip-info-wrapper {
        .trip-info {
          justify-content: center;
          align-items: center;

          .divider {
            padding: 0 32px;
          }

          .view-content {
            padding: 0 32px;
            max-width: 1800px;
            margin: 0 auto;
            width: 100%;
          }
        }
      }
    }
  }
}

.sheet-sections-list {
  list-style: none;
  padding: 8px;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  li {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 14px;
    border-radius: var(--r-m);
    cursor: pointer;
    transition: all 0.2s ease;
    font-size: 0.95rem;
    color: var(--fg-secondary-color);
    border: 1px solid transparent;

    .sheet-section-icon-wrapper {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: var(--r-s);
      background-color: var(--bg-tertiary-color);
      color: var(--fg-secondary-color);
      flex-shrink: 0;
      transition: all 0.2s ease;
    }

    .sheet-section-icon {
      font-size: 1.25rem;
    }

    .sheet-section-label {
      flex: 1;
      font-weight: 500;
    }

    .sheet-section-check {
      font-size: 1.15rem;
      color: var(--fg-accent-color);
      margin-left: auto;
    }

    &:hover {
      background-color: var(--bg-hover-color);
      color: var(--fg-primary-color);

      .sheet-section-icon-wrapper {
        color: var(--section-theme-color, var(--fg-primary-color));
        background-color: var(--bg-secondary-color);
      }
    }

    &.is-active {
      background-color: var(--bg-accent-color);
      color: var(--fg-accent-color);
      font-weight: 600;

      .sheet-section-icon-wrapper {
        background-color: var(--bg-primary-color);
        color: var(--fg-accent-color);
        box-shadow: var(--s-xs);
      }
    }
  }
}

.add-section-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--r-s);
  border: 1px dashed var(--border-secondary-color);
  background-color: transparent;
  color: var(--fg-secondary-color);
  font-weight: 500;
  cursor: pointer;
  width: 100%;
  transition: all 0.2s ease;
  font-size: 0.9rem;

  &:hover {
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
  }
}

.sections-dropdown-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  width: 1000px;
  max-width: calc(100vw - 32px);
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-xl);
  backdrop-filter: blur(12px);
  z-index: 150;
  padding: 0;
  max-height: 65vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sections-list {
  list-style: none;
  padding: 16px;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  overflow-y: auto;
  flex: 1;

  .section-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-radius: var(--r-m);
    cursor: pointer;
    transition: all 0.18s ease;
    font-size: 0.95rem;
    color: var(--fg-secondary-color);
    border: 1px solid transparent;
    position: relative;
    user-select: none;

    .section-item-icon-wrapper {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: var(--r-s);
      background-color: var(--bg-tertiary-color);
      color: var(--fg-secondary-color);
      flex-shrink: 0;
      transition: all 0.18s ease;
    }

    .section-item-icon {
      font-size: 1.2rem;
    }

    .section-item-label {
      flex: 1;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .section-item-check {
      font-size: 1.15rem;
      color: var(--fg-accent-color);
      flex-shrink: 0;
    }

    .section-item-edit-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: var(--r-s);
      border: none;
      background: transparent;
      color: var(--fg-tertiary-color);
      opacity: 0;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.18s ease;

      &:hover {
        background-color: var(--bg-hover-color);
        color: var(--fg-accent-color);
      }
    }

    &:hover {
      background-color: var(--bg-hover-color);
      color: var(--fg-primary-color);

      .section-item-icon-wrapper {
        background-color: var(--bg-secondary-color);
        color: var(--section-theme-color, var(--fg-primary-color));
      }

      .section-item-edit-btn {
        opacity: 1;
      }
    }

    &.is-active {
      background-color: var(--bg-accent-color);
      color: var(--fg-accent-color);
      border-color: var(--border-accent-color);
      font-weight: 600;

      .section-item-icon-wrapper {
        background-color: var(--bg-primary-color);
        color: var(--fg-accent-color);
        box-shadow: var(--s-xs);
      }
    }
  }
}

.dropdown-footer {
  padding: 8px;
  border-top: 1px solid var(--border-secondary-color);
  background-color: var(--bg-tertiary-color);
  flex-shrink: 0;
}

.fade-dropdown-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.fade-dropdown-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-10px);
}

.fade-dropdown-leave-active {
  display: none;
}

@include media-down(lg) {
  .sections-dropdown-panel {
    width: calc(100vw - 48px);
  }

  .sections-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@include media-down(sm) {
  .main-navigation {
    flex-wrap: nowrap;
    gap: 8px;
    margin-bottom: 16px;

    .navigation-wrapper {
      flex: 1;
      min-width: 0;
      justify-content: center;

      .current-section {
        max-width: 100%;
        min-width: 0;
        padding: 6px 12px;
        gap: 6px;
        justify-content: center;
        background-color: var(--bg-secondary-color);
        border-radius: var(--r-m);
        box-shadow: var(--s-s);

        .current-section-icon {
          font-size: 1.25rem;
          flex-shrink: 0;
        }

        .chevron-icon {
          font-size: 1.1rem;
          flex-shrink: 0;
          margin-left: 2px;
        }
      }
    }

    &-left {
      width: auto;
      flex-shrink: 0;
    }

    &-right {
      width: auto;
      flex-shrink: 0;
      gap: 6px;
    }
  }
}

:deep(.app-footer) {
  transition: left 0.3s ease;

  &.is-panel-pinned {
    @include media-down(xl) {
      left: var(--trip-days-panel-width);
    }
  }
}

.scroll-top-wrapper {
  position: fixed;
  bottom: calc(28px + var(--safe-area-inset-bottom, 0px));
  right: calc(32px + var(--safe-area-inset-right, 0px));
  z-index: 25;

  @include media-down(sm) {
    display: none !important;
  }
}

.scroll-top-btn {
  width: 44px;
  height: 44px;
  border-radius: var(--r-full);
  border: 1px solid rgba(var(--border-primary-color-rgb), 0.25);
  background-color: rgba(var(--bg-secondary-color-rgb), 0.85);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: var(--fg-secondary-color);
  box-shadow: var(--s-m);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.4rem;
  cursor: pointer;
  outline: none;
  transition:
    color 0.2s ease,
    background-color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease,
    transform 0.2s ease;

  &:hover {
    color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
    border-color: var(--fg-accent-color);
    box-shadow: var(--s-l);
    transform: translateY(-2px);
  }

  &:active {
    transform: translateY(0);
  }

  &:focus-visible {
    border-color: var(--fg-accent-color);
    box-shadow: 0 0 0 2px rgba(var(--fg-accent-color-rgb), 0.35);
  }
}

.scroll-top-enter-active,
.scroll-top-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.scroll-top-enter-from,
.scroll-top-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.9);
}
button.current-section {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}
.trip-tool,
.trip-heading {
  border: 0;
  background: transparent;
  color: var(--fg-primary-color);
  cursor: pointer;
}

.trip-tool {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  height: 44px;
  border-radius: 50%;
  font-size: 22px;

  &.is-editing,
  &:active {
    background: var(--bg-secondary-color);
    color: var(--fg-accent-color);
  }
}

.trip-heading-placeholder {
  flex: 1;
  min-width: 0;
}

.trip-heading {
  flex: 1;
  min-width: 0;
  text-align: left;
  padding: 0;
  font: inherit;
  font-weight: 600;
  line-height: 1.3;
  min-height: 44px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

@include media-down(md) {
  .main:has(.trip-actions) {
    padding-bottom: calc(64px + var(--safe-area-inset-bottom));

    .content-wrapper {
      padding-bottom: 16px;
    }

    :deep(.app-footer) {
      position: static;
      padding-bottom: 8px;
    }
  }
}
</style>
