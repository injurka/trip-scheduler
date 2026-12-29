<script setup lang="ts">
import type { GalleryDayOption } from '../composables/use-memories-view'
import { Icon } from '@iconify/vue'

interface Props {
  hasFilters: boolean
  hasUndated: boolean
  previousDay?: GalleryDayOption
  nextDay?: GalleryDayOption
  count: number
  total: number
  canResume: boolean
}

defineProps<Props>()
defineEmits<{ reset: [], resume: [] }>()
const day = defineModel<string>('day', { required: true })
const rating = defineModel<number>('rating', { required: true })
const video = defineModel<boolean>('video', { required: true })
const comments = defineModel<boolean>('comments', { required: true })
const location = defineModel<boolean>('location', { required: true })
</script>

<template>
  <div class="quick-filters" role="group" aria-label="Быстрые фильтры">
    <button type="button" :aria-pressed="!hasFilters" @click="$emit('reset')">
      Все
    </button>
    <button
      type="button"
      aria-label="4 и выше"
      :aria-pressed="rating === 4"
      @click="rating = rating === 4 ? 0 : 4"
    >
      <Icon icon="mdi:star" /> <span class="rating-long">4 и выше</span><span class="rating-short">4+</span>
    </button>
    <button type="button" :aria-pressed="rating === 5" @click="rating = rating === 5 ? 0 : 5">
      <Icon icon="mdi:star" /> Только 5
    </button>
    <button type="button" :aria-pressed="video" @click="video = !video">
      <Icon icon="mdi:video-outline" /> Видео
    </button>
    <button type="button" :aria-pressed="comments" @click="comments = !comments">
      <Icon icon="mdi:comment-text-outline" /> С комментариями
    </button>
    <button type="button" :aria-pressed="location" @click="location = !location">
      <Icon icon="mdi:map-marker-outline" /> С геопозицией
    </button>
    <button
      v-if="hasUndated || day === 'no-date'"
      type="button"
      :aria-pressed="day === 'no-date'"
      @click="day = day === 'no-date' ? 'all' : 'no-date'"
    >
      <Icon icon="mdi:calendar-question-outline" /> Без даты
    </button>
    <div class="filter-results">
      <span role="status">{{ hasFilters ? `${count} из ${total}` : `Всего ${total}` }}</span>
      <button
        v-if="hasFilters && count"
        type="button"
        class="reset"
        aria-label="Сбросить фильтры"
        data-kit-tooltip="Сбросить фильтры"
        @click="$emit('reset')"
      >
        <Icon icon="mdi:close" />
        <span v-if="!previousDay && !nextDay && !canResume">Сбросить</span>
      </button>
      <template v-if="previousDay || nextDay">
        <button
          type="button"
          aria-label="Предыдущий день"
          data-kit-tooltip="Предыдущий день"
          :disabled="!previousDay"
          @click="previousDay && (day = previousDay.value)"
        >
          <Icon icon="mdi:chevron-left" />
        </button>
        <button
          type="button"
          aria-label="Следующий день"
          data-kit-tooltip="Следующий день"
          :disabled="!nextDay"
          @click="nextDay && (day = nextDay.value)"
        >
          <Icon icon="mdi:chevron-right" />
        </button>
      </template>
      <button
        v-if="canResume"
        type="button"
        class="resume"
        aria-label="Вернуться к последнему кадру"
        data-kit-tooltip="Вернуться к последнему кадру"
        @click="$emit('resume')"
      >
        <Icon icon="mdi:history" /> <span>Продолжить</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.rating-short {
  display: none;
}

.quick-filters,
.filter-results {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-filters button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 10px;
  min-height: 32px;
  background: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full);
  font: inherit;
  font-weight: 500;
  font-size: 0.8rem;
  cursor: pointer;

  svg {
    font-size: 1rem;
    color: var(--fg-secondary-color);
  }

  &:hover:not(:disabled) {
    border-color: var(--fg-accent-color);
  }

  &[aria-pressed='true'] {
    background: color-mix(in srgb, var(--fg-accent-color) 12%, var(--bg-primary-color));
    border-color: color-mix(in srgb, var(--fg-accent-color) 55%, transparent);

    svg {
      color: var(--fg-accent-color);
    }
  }
}

.filter-results {
  // Reserve the same space for counts and actions before and after filtering.
  container: results / inline-size;
  flex: 1 0 14.5rem;
  justify-content: flex-end;
  gap: 3px;
  min-height: 32px;
  font-size: 0.8rem;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--fg-secondary-color);

  button {
    min-width: 32px;
    padding: 0;
    background: transparent;
    border-color: transparent;

    &:disabled {
      cursor: default;
      opacity: 0.4;
    }
  }

  .reset {
    padding-inline: 5px;

    &,
    svg {
      color: var(--fg-accent-color);
    }
  }

  .resume {
    padding-inline: 8px;
    background: var(--bg-secondary-color);
    border-color: var(--border-secondary-color);
  }
}

@container results (max-width: 340px) {
  .filter-results .resume {
    padding-inline: 0;

    span {
      display: none;
    }
  }
}

@container gallery (max-width: 990px) {
  .quick-filters {
    gap: 4px;

    > button {
      font-size: 0.75rem;
      padding-inline: 6px;
      gap: 4px;
    }
  }
}

@container gallery (max-width: 862px) {
  .rating-short {
    display: inline;
  }

  .rating-long {
    display: none;
  }

  .filter-results {
    flex-basis: 100%;

    [role='status'] {
      margin-right: auto;
    }
  }
}
</style>
