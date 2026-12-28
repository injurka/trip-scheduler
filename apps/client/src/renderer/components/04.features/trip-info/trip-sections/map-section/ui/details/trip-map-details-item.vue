<script setup lang="ts">
import type { Activity } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { getTagInfo } from '~/components/03.domain/trip-info/lib/helpers'
import { EActivitySectionType } from '~/shared/types/models/activity'
import SectionRenderer from './trip-map-details-section-renderer.vue'

interface Props {
  activity: Activity
  timeZone?: string
  timeZoneLabel?: string
  routeDescription?: string
}

const props = defineProps<Props>()
const emit = defineEmits<{ close: [] }>()

const tagInfo = computed(() => getTagInfo(props.activity.tag))
const sections = computed(() => props.activity.sections?.filter(section =>
  (section.type === EActivitySectionType.DESCRIPTION && section.text?.trim())
  || (section.type === EActivitySectionType.GALLERY && section.imageUrls?.length)))
</script>

<template>
  <article class="activity-item-details">
    <header class="activity-header">
      <div class="activity-meta">
        <span v-if="activity.startTime || activity.endTime" class="activity-time" :data-kit-tooltip="timeZone">
          <Icon icon="mdi:clock-outline" />
          {{ [activity.startTime, activity.endTime].filter(Boolean).join('–') }}
          <span v-if="timeZoneLabel" class="activity-zone">{{ timeZoneLabel }}</span>
        </span>
        <span v-if="tagInfo" class="activity-tag">
          <Icon :icon="tagInfo.icon" />
          {{ tagInfo.label }}
        </span>
      </div>
      <KitBtn
        class="close-details"
        icon="mdi:close"
        variant="tonal"
        color="secondary"
        size="sm"
        aria-label="Закрыть карточку"
        @click="emit('close')"
      />
    </header>
    <div class="activity-content">
      <div>
        <h3 class="activity-title">
          {{ activity.title }}
        </h3>
        <div v-if="routeDescription" class="activity-route">
          <Icon icon="mdi:map-marker-path" />
          {{ routeDescription }}
        </div>
      </div>
      <slot />
      <SectionRenderer v-for="section in sections" :key="section.id" :section="section" />
    </div>
  </article>
</template>

<style scoped lang="scss">
.activity-item-details {
  --gutter: 20px;

  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 0;
  flex: 1 1 auto;
  overflow-wrap: anywhere;
}

.activity-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 12px 6px var(--gutter);
}

.activity-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  font-size: 0.8125rem;
  line-height: 1.35;
  font-weight: 500;
  color: var(--fg-secondary-color);

  .iconify {
    flex-shrink: 0;
    font-size: 1rem;
  }
}

.activity-time,
.activity-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.activity-time {
  padding: 5px 9px;
  border-radius: var(--r-s);
  background: var(--bg-accent-color);
  color: color-mix(in srgb, var(--fg-accent-color) 65%, var(--fg-primary-color));
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.activity-zone {
  font-size: 0.75rem;
  font-weight: 500;
}

.close-details {
  flex-shrink: 0;
  border-radius: var(--r-full);

  &:focus-visible {
    outline: 2px solid var(--border-focus-color);
  }
}

.activity-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 10px;
  padding: 0 var(--gutter) var(--gutter);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.activity-title {
  margin: 0;
  font-size: 1.1875rem;
  font-weight: 600;
  line-height: 1.3;
  text-wrap: pretty;
}

.activity-route {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
  line-height: 1.4;
  text-wrap: pretty;

  .iconify {
    flex-shrink: 0;
    font-size: 1rem;
  }
}

@media (max-width: 768px) {
  .activity-item-details {
    --gutter: 14px;
  }

  .activity-header {
    padding: 8px 8px 4px var(--gutter);
  }

  .activity-title {
    font-size: 1.0625rem;
  }
}
</style>
