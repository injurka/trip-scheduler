<script setup lang="ts">
import type { IActivity } from '~/components/03.domain/trip-info/models/types'
import { Icon } from '@iconify/vue'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { EActivityTag } from '~/components/03.domain/trip-info/models/types'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import DayMetaBadges from '~/components/04.features/trip-info/trip-plan/ui/day-meta-badges.vue'
import DayActivitiesList from '~/components/04.features/trip-info/trip-plan/ui/list.vue'
import { EActivityStatus } from '~/shared/types/models/activity'

const store = useModuleStore(['plan', 'ui'])

const { getActivitiesForSelectedDay, getSelectedDay } = storeToRefs(store.plan)
const { isViewMode, areAllActivitiesCollapsed } = storeToRefs(store.ui)

const allActivityIds = computed(() => getActivitiesForSelectedDay.value.map((a: IActivity) => a.id))
const allRouteBlocksCollapsed = computed(() => areAllActivitiesCollapsed.value(allActivityIds.value))
const collapseRouteIcon = computed(() =>
  allRouteBlocksCollapsed.value ? 'mdi:chevron-double-down' : 'mdi:chevron-double-up')

function handleAddNewActivity() {
  if (!getSelectedDay.value)
    return

  const lastActivity = getActivitiesForSelectedDay.value.at(-1)
  const startTimeMinutes = lastActivity ? timeToMinutes(lastActivity.endTime) : 9 * 60 // 9:00
  const endTimeMinutes = startTimeMinutes + 60

  const newActivity: Omit<IActivity, 'id'> = {
    dayId: getSelectedDay.value.id,
    title: 'Новая активность',
    startTime: minutesToTime(startTimeMinutes),
    endTime: minutesToTime(endTimeMinutes),
    tag: EActivityTag.ATTRACTION,
    sections: [],
    status: EActivityStatus.NONE,
  }

  store.plan.addActivity(getSelectedDay.value.id, newActivity)
}
function handleToggleAllActivities() {
  store.ui.toggleAllActivities(allActivityIds.value)
}
</script>

<template>
  <div class="plan-view">
    <div class="divider-with-action">
      <KitDivider :is-loading="store.plan.isLoadingUpdateActivity">
        маршрут
      </KitDivider>
      <KitTooltip v-if="isViewMode && getSelectedDay?.meta?.length" text="Свернуть/развернуть все активности">
        <button
          class="collapse-all-btn"
          @click="handleToggleAllActivities"
        >
          <Icon :icon="collapseRouteIcon" />
        </button>
      </KitTooltip>
      <KitTooltip v-if="isViewMode && allActivityIds.length > 0" text="Свернуть/развернуть все активности">
        <button
          class="collapse-all-btn"
          @click="handleToggleAllActivities"
        >
          <Icon :icon="collapseRouteIcon" />
        </button>
      </KitTooltip>
    </div>
    <DayActivitiesList @add="handleAddNewActivity" />

    <KitDivider v-if="getSelectedDay?.meta?.length || !isViewMode">
      мета-информация
    </KitDivider>

    <DayMetaBadges
      v-if="getSelectedDay && (getSelectedDay.meta?.length || !isViewMode)"
      :meta="getSelectedDay.meta || []"
      :readonly="isViewMode"
      @update:meta="newMeta => store.plan.updateDayDetails(getSelectedDay!.id, { meta: newMeta })"
    />
  </div>
</template>

<style scoped lang="scss">
.plan-view {
  position: relative;
}

.divider-with-action {
  position: relative;
  display: flex;
  align-items: center;

  .kit-divider {
    flex-grow: 1;
  }

  .collapse-all-btn {
    position: absolute;
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    background: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-s);
    color: var(--fg-secondary-color);
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 1.1rem;
    transition: all 0.2s ease;
    z-index: 1;

    &:hover {
      color: var(--fg-accent-color);
      border-color: var(--fg-accent-color);
      background-color: var(--bg-hover-color);
    }
  }
}
</style>
