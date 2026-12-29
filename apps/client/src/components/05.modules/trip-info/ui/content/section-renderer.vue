<script setup lang="ts">
import type { Component } from 'vue'
import type { IDay } from '~/components/04.features/trip-info/trip-plan/models/types'
import type { TripSection } from '~/shared/types/models/trip'
import { ErrorPlaceholder } from '~/components/02.shared/error-placeholder'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useConnectivity } from '~/shared/lib/connectivity'
import { lazyComponent } from '~/shared/lib/lazy-component'
import { TripSectionType } from '~/shared/types/models/trip'
import TripGenericSectionSkeleton from '../states/trip-generic-section-skeleton.vue'
import TripMapSkeleton from '../states/trip-map-skeleton.vue'
import { tripSectionSkeletons } from '../states/trip-section-skeletons'

interface Props {
  sectionId: string
  days: IDay[]
}

const props = defineProps<Props>()

const { sections: sectionsStore, ui: uiStore } = useModuleStore(['sections', 'ui'])
const { isOnline } = useConnectivity()

const TripMapSection = lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/map-section/ui/trip-map-section.vue'), { loadingComponent: TripMapSkeleton, delay: 0 })
const componentsMap: Partial<Record<TripSectionType, Component>> = {
  [TripSectionType.CHECKLIST]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/checklist-section/ui/checklist-section.vue'), sectionLoading(TripSectionType.CHECKLIST)),
  [TripSectionType.BOOKINGS]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/booking-section/ui/booking-section.vue'), { loadingComponent: tripSectionSkeletons[TripSectionType.BOOKINGS], delay: 0 }),
  [TripSectionType.FINANCES]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/finances-section/ui/finances-section.vue'), sectionLoading(TripSectionType.FINANCES)),
  [TripSectionType.DOCUMENTS]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/documents-section/ui/documents-section.vue'), sectionLoading(TripSectionType.DOCUMENTS)),
  [TripSectionType.MEMORIES]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/memories-section/ui/memories-section.vue'), sectionLoading(TripSectionType.MEMORIES)),
  [TripSectionType.NOTES]: lazyComponent(() => import('~/components/04.features/trip-info/trip-sections/notes-section/ui/notes-section.vue'), sectionLoading(TripSectionType.NOTES)),
}

const section = computed(() => sectionsStore.sections.find(s => s.id === props.sectionId))

function sectionLoading(type: TripSectionType) {
  const skeleton = tripSectionSkeletons[type] ?? TripGenericSectionSkeleton

  return {
    loadingComponent: () => h(skeleton, { readonly: uiStore.isViewMode }),
    delay: 0,
  }
}

function handleSectionUpdate(updatedSectionData: TripSection) {
  sectionsStore.updateSection(updatedSectionData)
}
</script>

<template>
  <TripMapSection
    v-if="sectionId === 'map'"
    :days="days"
    class="full-height-section"
  />

  <div v-else-if="section" class="section-renderer">
    <div class="section-content">
      <component
        :is="componentsMap[section.type]"
        v-if="componentsMap[section.type]"
        :section="section"
        v-bind="section.type === TripSectionType.BOOKINGS ? { days, bookingId: $route.query.booking } : section.type === TripSectionType.FINANCES ? { quickExpense: uiStore.quickExpense } : {}"
        :readonly="uiStore.isViewMode"
        @expense-opened="uiStore.quickExpense = null"
        @update-section="handleSectionUpdate"
      />
      <div v-else class="unknown-section">
        Тип раздела "{{ section.type }}" находится в разработке.
      </div>
    </div>
  </div>

  <div v-else class="section-not-found">
    <ErrorPlaceholder
      v-if="!isOnline"
      title="Недоступно офлайн"
      message="Этот раздел не был сохранён для работы без подключения к сети"
    />
    <template v-else>
      <ErrorPlaceholder
        title="Раздел не найден"
        message="Возможно, раздел удалили или ссылка устарела."
        action-text="К обзору путешествия"
        @action="$router.replace({ query: {} })"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
.full-height-section {
  height: 100%;
  width: 100%;
  flex: 1;
}

.section-renderer {
  width: 100%;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.section-content {
  width: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.section-not-found {
  text-align: center;
  padding: 4rem;
  color: var(--fg-secondary-color);
}
</style>
