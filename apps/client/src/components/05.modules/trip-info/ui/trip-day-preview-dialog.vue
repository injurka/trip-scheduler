<script setup lang="ts">
import type { Day } from '~/shared/types/models/activity'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'
import { timeToMinutes } from '~/shared/lib/date-time'

interface Props {
  day: Day
  number: number
  canGoBack: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ open: [], back: [], previewLink: [MouseEvent] }>()
const visible = defineModel<boolean>('visible', { required: true })
const activities = computed(() => [...props.day.activities].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)))
const date = computed(() => props.day.date
  ? new Date(props.day.date.slice(0, 10)).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  : '')
</script>

<template>
  <KitDialogWithClose
    v-model:visible="visible"
    :title="[`День ${number}`, date].filter(Boolean).join(' · ')"
    icon="mdi:calendar-outline"
    :max-width="820"
    fullscreenable
  >
    <template #header-actions>
      <KitBtn
        v-if="canGoBack"
        variant="text"
        size="sm"
        icon="mdi:arrow-left"
        aria-label="Предыдущий просмотр"
        @click="emit('back')"
      />
    </template>
    <article :key="day.id" class="day-preview" @click.capture="emit('previewLink', $event)">
      <KitMarkdownViewer v-if="day.title" class="day-title" :markdown="day.title" />
      <KitMarkdownViewer v-if="day.description" :markdown="day.description" />
      <KitMarkdownViewer v-if="day.note" :markdown="day.note" />
      <p v-if="!activities.length">
        На этот день пока нет активностей.
      </p>
      <section v-for="activity of activities" :key="activity.id" class="activity">
        <time>{{ [activity.startTime, activity.endTime].filter(Boolean).join(' – ') }}</time>
        <div class="details">
          <h3>{{ activity.title }}</h3>
          <template v-for="section of activity.sections" :key="section.id">
            <KitMarkdownViewer v-if="section.type === 'description' && section.text" :markdown="section.text" />
          </template>
        </div>
      </section>
    </article>
    <template #footer>
      <KitBtn icon="mdi:map-marker-path" @click="emit('open')">
        Открыть день
      </KitBtn>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.day-preview {
  display: grid;
  gap: 16px;
  overflow-wrap: anywhere;
}

.day-title {
  font-size: 1.2rem;
  font-weight: 700;
}

.activity {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  gap: 12px;
  border-top: 1px solid var(--border-secondary-color);
  padding-top: 16px;

  @include media-down(sm) {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  time {
    color: var(--fg-accent-color);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.6;
  }

  h3 {
    margin: 0;
    font-size: 1rem;
  }
}

.details {
  display: grid;
  gap: 8px;
  min-width: 0;
}
</style>
