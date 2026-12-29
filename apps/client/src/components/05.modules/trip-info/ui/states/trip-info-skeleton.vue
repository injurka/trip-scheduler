<script setup lang="ts">
import type { TripSectionType } from '~/shared/types/models/trip'
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
import { SECTION_SLUG_MAP } from '../../composables/use-trip-info-view'
import TripGenericSectionSkeleton from './trip-generic-section-skeleton.vue'
import TripMapSkeleton from './trip-map-skeleton.vue'
import TripOverviewSkeleton from './trip-overview-skeleton.vue'
import { tripSectionSkeletons } from './trip-section-skeletons'

interface Props {
  dayId?: string
  sectionQuery?: string
  sectionType?: TripSectionType
  readonly: boolean
}

const props = defineProps<Props>()

const { smAndDown: isMobile } = useDisplay()

const activeSectionType = computed(() => props.sectionType ?? (props.sectionQuery && SECTION_SLUG_MAP[props.sectionQuery]))
const sectionSkeleton = computed(() => activeSectionType.value && tripSectionSkeletons[activeSectionType.value])
</script>

<template>
  <div v-if="dayId" class="trip-info-day-skeleton">
    <div class="controls-skeleton">
      <div class="left-controls-skeleton">
        <KitSkeleton
          width="36px"
          height="36px"
          border-radius="8px"
          type="wave"
        />

        <div class="day-info-skeleton">
          <KitSkeleton
            width="100px"
            height="20px"
            border-radius="6px"
            type="wave"
          />
          <KitSkeleton
            width="80px"
            height="18px"
            border-radius="6px"
            type="wave"
          />
        </div>
      </div>

      <div class="spacer" />

      <div class="right-controls-skeleton">
        <KitSkeleton
          :width="isMobile ? '92px' : '270px'"
          height="36px"
          border-radius="8px"
          type="wave"
        />
      </div>
    </div>

    <div class="divider-skeleton">
      <KitSkeleton
        width="80px"
        height="12px"
        border-radius="4px"
        type="wave"
      />
    </div>

    <div class="day-header-skeleton">
      <KitSkeleton
        width="60%"
        height="32px"
        border-radius="6px"
        type="wave"
        style="margin-bottom: 16px;"
      />
      <KitSkeleton
        width="85%"
        height="18px"
        border-radius="6px"
        type="wave"
      />
    </div>

    <div class="divider-skeleton">
      <KitSkeleton
        width="120px"
        height="12px"
        border-radius="4px"
        type="wave"
      />
    </div>

    <div class="activities-list-skeleton">
      <div v-for="i in 4" :key="i" class="activity-item-skeleton">
        <div class="activity-header-skeleton">
          <KitSkeleton
            width="40%"
            height="20px"
            border-radius="4px"
            type="wave"
          />
        </div>
        <div class="activity-body-skeleton">
          <KitSkeleton
            width="65%"
            height="24px"
            border-radius="6px"
            type="wave"
          />
          <div v-if="i === 3" class="description-block-skeleton">
            <KitSkeleton
              width="90%"
              height="18px"
              border-radius="4px"
              type="wave"
            />
          </div>
          <div v-if="!readonly" class="add-block-skeleton-wrapper">
            <KitSkeleton
              width="120px"
              height="17px"
              border-radius="4px"
              type="wave"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-if="!readonly" class="add-activity-skeleton">
      <KitSkeleton
        width="180px"
        height="20px"
        border-radius="4px"
        type="wave"
      />
    </div>
  </div>

  <TripMapSkeleton v-else-if="sectionQuery === 'map'" />
  <component
    :is="sectionSkeleton"
    v-else-if="sectionSkeleton"
    :readonly="readonly"
  />
  <TripGenericSectionSkeleton v-else-if="sectionQuery" />

  <TripOverviewSkeleton v-else />
</template>

<style scoped lang="scss">
.trip-info-day-skeleton {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.controls-skeleton {
  display: flex;
  align-items: center;
  gap: 16px;
  padding-bottom: 8px;
  min-height: 80px;
  margin: 0 auto;
  width: 100%;

  .left-controls-skeleton,
  .right-controls-skeleton {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .day-info-skeleton {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .spacer {
    flex-grow: 1;
  }
}

.divider-skeleton {
  display: flex;
  justify-content: center;
  align-items: center;
  color: var(--fg-secondary-color);
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 1px;
  height: 24px;

  &::before,
  &::after {
    content: '';
    flex: 1;
    margin: 4px;
    border-bottom: 1px solid var(--border-secondary-color);
  }
}

.day-header-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 32px;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-2xs) var(--r-2xs) var(--r-l) var(--r-l);
  margin-bottom: 32px;
  margin-top: 16px;
}

.activities-list-skeleton {
  display: flex;
  flex-direction: column;
  gap: 32px;
  margin-top: 16px;
  padding-left: 4px;
}

.activity-item-skeleton {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &::before {
    content: '✦';
    position: absolute;
    left: -19px;
    top: 0px;
    font-size: 0.8rem;
    color: var(--fg-secondary-color);
    opacity: 0.5;
  }
}

.activity-header-skeleton {
  color: var(--fg-accent-color);
  font-weight: 600;
}

.activity-body-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-left: 8px;

  &::before {
    content: '';
    position: absolute;
    left: -14px;
    top: 24px;
    bottom: 10px;
    width: 2px;
    background-color: var(--border-secondary-color);
  }

  .description-block-skeleton {
    padding: 10px;
    background-color: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-2xs);
  }

  .add-block-skeleton-wrapper {
    width: -moz-fit-content;
    width: fit-content;
    padding: 10px 12px;
    border: 2px dashed var(--border-secondary-color);
    border-radius: var(--r-s);
  }
}

.add-activity-skeleton {
  margin: 32px 0;
  display: flex;
  justify-content: center;

  :deep(.skeleton) {
    border: 2px dashed var(--border-secondary-color) !important;
    background: transparent !important;
  }
}

@include media-down(sm) {
  .controls-skeleton {
    min-height: 54px;
    gap: 8px;
  }

  .divider-skeleton {
    display: none;
  }

  .day-header-skeleton {
    padding: 12px;
    margin: 12px 0 16px;
  }

  .activities-list-skeleton {
    padding-left: 20px;
    gap: 24px;
  }
}
</style>
