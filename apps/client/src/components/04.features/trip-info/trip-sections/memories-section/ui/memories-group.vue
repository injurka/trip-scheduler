<script setup lang="ts">
import type { GroupedMemory, MemoriesGridSize } from '../composables/use-memories-view'
import type { Day } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { computed, nextTick, useTemplateRef } from 'vue'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { vRipple } from '~/shared/directives/ripple'
import MemoriesDayCover from './memories-day-cover.vue'
import MemoriesGrid from './memories-grid.vue'

interface Props {
  isCollapsed: boolean
  group: GroupedMemory
  lastViewedId?: string
  matchedDay?: Day
  currentFilterDay?: string
  gridSize?: MemoriesGridSize
  scrollRoot: HTMLElement | null
}

const props = withDefaults(defineProps<Props>(), {
  currentFilterDay: 'all',
  gridSize: 'md',
})
const emit = defineEmits<{
  (e: 'clickImage', id: string): void
  (e: 'playGroup'): void
  (e: 'toggle'): void
  (e: 'toggleFilterDay', date: string): void
  (e: 'goToDayPlan', dayId: string): void
}>()

const container = useTemplateRef('container')
const grid = useTemplateRef('grid')
defineExpose({
  getElement: () => container.value,
  date: computed(() => props.group.date),
  reveal: (index: number, focus: boolean) => grid.value?.reveal(index, focus),
})

const isDayFiltered = computed(() => props.currentFilterDay === props.group.date)
const isCustomDayTitle = computed(() => {
  if (!props.matchedDay?.title)
    return false

  return props.matchedDay.title.trim().length > 0
})

async function handleToggleCollapse() {
  const top = container.value?.getBoundingClientRect().top ?? 0
  emit('toggle')

  // Keep the sticky header in reach when folding a day from several screens down.
  if (!props.isCollapsed && top < 0) {
    await nextTick()
    container.value?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
}
function handleToggleFilter() {
  emit('toggleFilterDay', props.group.date)
}
function handleGoToPlan() {
  if (props.matchedDay?.id) {
    emit('goToDayPlan', props.matchedDay.id)
  }
}
</script>

<template>
  <div
    ref="container"
    class="gallery-group"
    :data-day="group.date"
    :class="{ 'is-collapsed': isCollapsed }"
  >
    <div class="group-header">
      <div
        class="group-header-chip"
        :class="{ 'is-collapsed': isCollapsed, 'is-active-filter': isDayFiltered }"
      >
        <button
          v-ripple
          type="button"
          class="chip-toggle-btn"
          :aria-expanded="!isCollapsed"
          :aria-label="`${isCollapsed ? 'Развернуть' : 'Свернуть'} день — ${group.title}${matchedDay?.title ? `, ${matchedDay.title}` : ''}`"
          data-kit-tooltip
          @click="handleToggleCollapse"
        >
          <Icon
            icon="mdi:chevron-down"
            class="collapse-icon"
            :class="{ 'is-flipped': isCollapsed }"
          />
          <MemoriesDayCover v-if="isCollapsed" :media="group.cover" />
          <Icon
            v-else
            :icon="group.date === 'no-date' ? 'mdi:image-outline' : 'mdi:calendar-blank-outline'"
            class="date-icon"
          />
          <span class="group-title">
            <span v-if="group.weekday" class="weekday">{{ group.weekday }},</span> {{ group.title }}
          </span>

          <span v-if="matchedDay && isCustomDayTitle" class="day-badge" :data-kit-tooltip="matchedDay.title">
            {{ matchedDay.title }}
          </span>
        </button>

        <span class="count-badge">{{ group.countLabel }}</span>

        <div class="chip-divider" />

        <div class="chip-actions">
          <KitTooltip text="Смотреть этот день">
            <button
              v-ripple
              type="button"
              class="action-btn"
              :aria-label="`Смотреть этот день — ${group.title}`"
              @click.stop="emit('playGroup')"
            >
              <Icon icon="mdi:play" />
            </button>
          </KitTooltip>

          <KitTooltip :text="isDayFiltered ? 'Показать все дни' : 'Только этот день'">
            <button
              v-ripple
              type="button"
              class="action-btn"
              :aria-pressed="isDayFiltered"
              :class="{ 'is-active': isDayFiltered }"
              :aria-label="isDayFiltered ? 'Сбросить фильтр по дню' : 'Показать только этот день'"
              @click.stop="handleToggleFilter"
            >
              <Icon :icon="isDayFiltered ? 'mdi:filter-check' : 'mdi:filter-outline'" />
            </button>
          </KitTooltip>

          <KitTooltip v-if="matchedDay" :text="`Перейти к плану: ${matchedDay.title || group.title}`">
            <button
              v-ripple
              type="button"
              class="action-btn"
              aria-label="Перейти к плану дня"
              @click.stop="handleGoToPlan"
            >
              <Icon icon="mdi:calendar-arrow-right" />
            </button>
          </KitTooltip>
        </div>
      </div>
    </div>

    <MemoriesGrid
      v-if="!isCollapsed"
      ref="grid"
      :group="group"
      :grid-size="gridSize"
      :last-viewed-id="lastViewedId"
      :scroll-root="scrollRoot"
      @click-image="emit('clickImage', $event)"
    />
  </div>
</template>

<style scoped lang="scss">
.gallery-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  scroll-margin-top: var(--memories-group-header-top, 16px);
}

.gallery-group + .gallery-group {
  margin-top: 24px;
}

.gallery-group.is-collapsed + .gallery-group.is-collapsed {
  margin-top: 8px;
}

.group-header {
  position: sticky;
  top: var(--memories-group-header-top, 16px);
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  pointer-events: none;
}

.group-header-chip {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px 5px 12px;
  border-radius: var(--r-full);
  background-color: color-mix(in srgb, var(--bg-secondary-color) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border-primary-color);
  box-shadow: var(--s-m);
  max-width: 100%;
  transition:
    background-color 0.2s ease,
    box-shadow 0.2s ease;

  &:hover {
    border-color: var(--border-primary-color);
    box-shadow: var(--s-l);
  }

  &.is-active-filter {
    border-color: var(--fg-accent-color);
    background-color: color-mix(in srgb, var(--bg-secondary-color) 92%, var(--fg-accent-color) 8%);
  }

  &.is-collapsed {
    width: 100%;
    border-radius: var(--r-l);
    padding-block: 8px;
    box-shadow: none;

    .chip-toggle-btn {
      flex: 1;
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr);
      grid-template-rows: auto auto;
      row-gap: 2px;
      border-radius: var(--r-m);
      --cover-size: 46px;
    }

    .collapse-icon,
    .day-cover {
      grid-row: 1 / 3;
    }

    .group-title {
      grid-column: 3;
      font-size: 0.8rem;
      color: var(--fg-secondary-color);
    }

    .group-title:last-child {
      grid-row: 1 / 3;
      color: var(--fg-primary-color);
      font-size: 0.9rem;
    }

    .day-badge {
      display: block;
      grid-column: 3;
      background: none;
      border: none;
      padding: 0;
      font-size: 0.9rem;
      color: var(--fg-primary-color);
      font-weight: 600;
    }
  }
}

.chip-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: none;
  background: transparent;
  color: var(--fg-primary-color);
  padding: 4px 6px;
  margin: -4px 0 -4px -6px;
  border-radius: var(--r-full);
  cursor: pointer;
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  text-align: left;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
  min-width: 0;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  .collapse-icon {
    font-size: 1.15rem;
    color: var(--fg-secondary-color);
    transition: transform 0.2s ease;
    flex-shrink: 0;

    &.is-flipped {
      transform: rotate(-90deg);
    }
  }

  .date-icon {
    font-size: 1.05rem;
    color: var(--fg-accent-color);
    flex-shrink: 0;
  }

  .group-title {
    flex-shrink: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    .weekday {
      display: inline-block;

      &::first-letter {
        text-transform: uppercase;
      }
    }
  }

  .day-badge {
    font-size: 0.75rem;
    font-weight: 500;
    padding: 2px 8px;
    border-radius: var(--r-full);
    background-color: var(--bg-tertiary-color);
    color: var(--fg-secondary-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border: 1px solid var(--border-secondary-color);
  }
}

.count-badge {
  white-space: nowrap;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: var(--r-full);
  background-color: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  flex-shrink: 0;
  line-height: 1.3;
}

.chip-divider {
  width: 1px;
  height: 16px;
  background-color: var(--border-secondary-color);
  flex-shrink: 0;
}

.chip-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-full);
  border: 1px solid transparent;
  background-color: transparent;
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1rem;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease;

  &:hover {
    color: var(--fg-primary-color);
    background-color: var(--bg-hover-color);
    border-color: var(--border-secondary-color);
  }

  &.is-active {
    color: var(--fg-accent-color);
    background-color: color-mix(in srgb, var(--fg-accent-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--fg-accent-color) 30%, transparent);
  }
}

@media (max-width: 900px) {
  .chip-toggle-btn .group-title .weekday {
    display: none;
  }
}

@media (max-width: 760px) {
  .group-header-chip.is-collapsed {
    .chip-toggle-btn {
      grid-column: 1 / -1;
      --cover-size: 40px;
    }

    .day-badge {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      white-space: normal;
      overflow-wrap: anywhere;
      line-height: 1.3;
    }

    .chip-actions {
      grid-row: 2;
    }
  }

  .group-header-chip {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    border-radius: var(--r-l);
    gap: 3px 8px;
  }

  .chip-divider {
    display: none;
  }

  .chip-actions {
    grid-column: 2;
    grid-row: 1 / 3;
  }

  .action-btn {
    width: 34px;
    height: 34px;
  }

  .count-badge {
    justify-self: start;
    max-width: 100%;
    white-space: normal;
    font-size: 0.7rem;
    padding: 1px 5px;
  }
}

@media (max-width: 460px) {
  .chip-toggle-btn .group-title .weekday,
  .chip-toggle-btn .date-icon {
    display: none;
  }

  .chip-actions {
    gap: 0;
  }
}

@media (max-width: 600px) {
  .gallery-group:not(.is-collapsed) .group-header {
    padding: 2px 0;
    margin-top: 8px;
  }

  .group-header-chip {
    width: 100%;
    padding: 6px 6px 6px 10px;
  }

  .chip-toggle-btn {
    font-size: 0.85rem;
    gap: 6px;
    min-width: 0;

    .day-badge {
      display: none;
    }
  }
}
@media (max-width: 359px) {
  .group-header-chip,
  .chip-toggle-btn {
    gap: 3px;
  }

  .action-btn {
    width: 30px;
  }
}
</style>
