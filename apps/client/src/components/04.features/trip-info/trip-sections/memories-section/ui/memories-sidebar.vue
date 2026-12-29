<script setup lang="ts">
import type { GalleryDayOption } from '../composables/use-memories-view'
import { Icon } from '@iconify/vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import MemoriesDayCover from './memories-day-cover.vue'

interface Props {
  days: GalleryDayOption[]
  all: GalleryDayOption
  content: HTMLElement | null
  scrollRoot: HTMLElement | null
  selected: string
}

const props = defineProps<Props>()
defineEmits<{ jump: [date: string], close: [] }>()

const sidebar = useTemplateRef('sidebar')
const list = useTemplateRef('list')

const current = ref('')
let frame: number | undefined

watch(current, () => {
  const panel = list.value
  const entry = panel?.querySelector('[aria-current="location"]')

  if (!panel || !entry)
    return

  const bounds = panel.getBoundingClientRect()
  const item = entry.getBoundingClientRect()

  if (item.top < bounds.top)
    panel.scrollTop += item.top - bounds.top
  else if (item.bottom > bounds.bottom)
    panel.scrollTop += item.bottom - bounds.bottom
}, { flush: 'post' })
watch(() => props.days, scheduleUpdate, { flush: 'post' })

function updateCurrentDay() {
  frame = undefined

  if (!props.content || !sidebar.value)
    return

  const groups = props.content.children
  const root = props.scrollRoot ?? document.documentElement
  const threshold = sidebar.value.getBoundingClientRect().top + 36
  let index = 0

  if (root.scrollHeight > root.clientHeight && root.scrollTop + root.clientHeight >= root.scrollHeight - 2) {
    index = groups.length - 1
  }
  else {
    while (index + 1 < groups.length && groups[index + 1].getBoundingClientRect().top <= threshold)
      index++
  }

  current.value = (groups[index] as HTMLElement | undefined)?.dataset.day ?? ''
}
function scheduleUpdate() {
  frame ??= requestAnimationFrame(updateCurrentDay)
}

useEventListener('scroll', scheduleUpdate, { passive: true })
useEventListener(
  () => props.scrollRoot,
  'scroll',
  scheduleUpdate,
  { passive: true },
)
useResizeObserver(() => props.content, scheduleUpdate)

onMounted(scheduleUpdate)
onBeforeUnmount(() => {
  if (frame !== undefined)
    cancelAnimationFrame(frame)
})
</script>

<template>
  <nav ref="sidebar" class="gallery-sidebar" aria-label="Дни поездки">
    <div class="sidebar-head">
      <strong>Дни поездки</strong>
      <KitBtn
        size="sm"
        variant="text"
        color="secondary"
        icon="mdi:page-layout-sidebar-left"
        aria-label="Скрыть панель дней"
        @click="$emit('close')"
      />
    </div>
    <button
      class="day-link all-days"
      type="button"
      :aria-pressed="selected === 'all'"
      @click="$emit('jump', 'all')"
    >
      <Icon icon="mdi:image-multiple-outline" />
      {{ all.label }}
      <span class="day-count">{{ all.count }}</span>
    </button>
    <div ref="list" class="day-list">
      <button
        v-for="day in days"
        :key="day.value"
        type="button"
        class="day-link"
        :aria-current="current === day.value ? 'location' : undefined"
        :aria-label="[day.dateLabel, day.label, day.countLabel].filter(Boolean).join(', ')"
        :data-kit-tooltip="day.label || day.dateLabel"
        @click="$emit('jump', day.value)"
      >
        <MemoriesDayCover :media="day.cover" />
        <span class="day-text">
          <time v-if="day.dateLabel" :datetime="day.value">{{ day.weekday }}, {{ day.dateLabel }}</time>
          <span v-if="day.label" class="day-name">{{ day.label }}</span>
        </span>
        <span class="day-count">{{ day.count }}</span>
      </button>
    </div>
  </nav>
</template>

<style scoped lang="scss">
.gallery-sidebar {
  position: sticky;
  top: var(--memories-group-header-top);
  align-self: start;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - var(--memories-group-header-top) - 24px);
  padding: 8px;
  border-radius: var(--r-l);
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-primary-color);
}

.sidebar-head,
.day-link {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px;
  font-size: 0.875rem;
  font-weight: 600;
}

.sidebar-head {
  justify-content: space-between;
  padding-block: 0 6px;
}

.day-list {
  overflow-y: auto;
  overscroll-behavior: contain;
}

.day-link {
  width: 100%;
  border-radius: var(--r-m);
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  font-family: inherit;
  color: inherit;
  cursor: pointer;

  &:hover {
    background: var(--bg-hover-color);
  }

  &:focus-visible {
    outline-offset: -2px;
  }

  &[aria-current] {
    background: color-mix(in srgb, var(--fg-accent-color) 10%, transparent);
    border-color: color-mix(in srgb, var(--fg-accent-color) 32%, transparent);

    .day-count {
      color: var(--fg-primary-color);
    }
  }
}

.all-days {
  margin-bottom: 5px;
  background: var(--bg-primary-color);

  svg {
    font-size: 1.125rem;
    color: var(--fg-accent-color);
  }
}

.day-text {
  min-width: 0;
  display: grid;
  gap: 3px;
  font-size: 0.8125rem;

  time::first-letter {
    text-transform: uppercase;
  }
}

.day-name,
.day-count {
  color: var(--fg-secondary-color);
  font-weight: 500;
  font-size: 0.75rem;
}

.day-name {
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
  line-height: 1.35;
}

.day-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
</style>
