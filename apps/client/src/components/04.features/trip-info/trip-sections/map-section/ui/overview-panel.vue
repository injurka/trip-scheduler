<script setup lang="ts">
import type { overviewStops } from '../lib/views'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { km } from '../lib/journey'

interface Props {
  stops: ReturnType<typeof overviewStops>
  days: number
  distance: number
  estimated: number
  selected?: string
  busy: boolean
  error: boolean
}
const props = defineProps<Props>()
const emit = defineEmits<{ focus: [id: string], reset: [], download: [] }>()
const plural = new Intl.PluralRules('ru')
const duration = computed(() => {
  const form = plural.select(props.days)

  return `${props.days} ${form === 'one' ? 'день' : form === 'few' ? 'дня' : 'дней'}`
})
</script>

<template>
  <section class="overview" aria-label="Обзор путешествия">
    <header>
      <div>
        <h3>Маршрут поездки</h3>
        <span>{{ duration }} · {{ estimated ? '≈ ' : '' }}{{ km(distance) }}</span>
      </div>
      <KitBtn
        v-if="selected"
        variant="text"
        color="secondary"
        size="sm"
        icon="mdi:fit-to-screen-outline"
        data-kit-tooltip="Весь маршрут"
        aria-label="Весь маршрут"
        @click="emit('reset')"
      />
      <KitBtn
        size="sm"
        variant="text"
        color="secondary"
        icon="mdi:download"
        data-kit-tooltip="Сохранить карту в PNG"
        aria-label="Сохранить карту в PNG"
        :disabled="busy || !stops.length"
        @click="emit('download')"
      />
    </header>
    <p v-if="error" role="alert">
      Не удалось сохранить карту
    </p>
    <p v-if="!stops.length">
      В плане пока нет мест с координатами.
    </p>
    <ol>
      <li v-for="stop in stops" :key="stop.id">
        <div v-if="stop.transfers.length" class="transfers">
          {{ stop.transfers.length === 1 ? 'Пересадка' : 'Пересадки' }} · {{ stop.transfers.join(' → ') }}
        </div>
        <KitBtn
          class="visit"
          color="secondary"
          variant="text"
          size="sm"
          :aria-pressed="selected === stop.id"
          :aria-label="selected === stop.id ? 'Показать весь маршрут' : `Показать на карте · ${stop.name}`"
          data-kit-tooltip
          @click="selected === stop.id ? emit('reset') : emit('focus', stop.id)"
        >
          <span class="dot" />
          <span class="name">{{ stop.name }}</span>
          <span class="days">{{ stop.first === stop.last ? `День ${stop.first}` : `Дни ${stop.first}–${stop.last}` }}</span>
        </KitBtn>
      </li>
    </ol>
    <small v-if="estimated">По схеме и прямой ≈ {{ km(estimated) }}</small>
  </section>
</template>

<style scoped lang="scss">
.overview {
  color: var(--fg-primary-color);
  font-size: 0.83rem;
  padding: 0 2px 6px;
}
header {
  display: flex;
  align-items: center;
  > div {
    flex: 1;
  }
  padding: 6px 4px 12px 8px;
  border-bottom: 1px solid var(--border-secondary-color);
}
h3 {
  font-size: 1rem;
  line-height: 1.4;
  margin: 0 0 3px;
}
header span,
.days,
small {
  color: var(--fg-secondary-color);
  font-variant-numeric: tabular-nums;
}
ol {
  list-style: none;
  padding: 0;
  margin: 6px 0;
}
li {
  position: relative;
  &:not(:only-child)::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 15px;
    width: 2px;
    background: var(--border-primary-color);
  }
  &:first-child::before {
    top: 20px;
  }
  &:last-child::before {
    bottom: 20px;
  }
  &:first-child .dot,
  &:last-child .dot {
    border-color: var(--fg-accent-color);
  }
  &:last-child .dot {
    background: var(--fg-accent-color);
  }
}
.transfers {
  padding: 2px 8px 3px 34px;
  color: var(--fg-secondary-color);
  font-size: 0.76rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.visit.kit-btn {
  width: 100%;
  min-height: 40px;
  height: auto;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--r-s);
  color: inherit;
  font-weight: 500;
  :deep(.kit-btn-content) {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    align-items: center;
    width: 100%;
    gap: 10px;
    text-align: left;
  }
  &:hover,
  &:focus-visible {
    background: var(--bg-primary-color);
  }
  &[aria-pressed='true'] {
    background: color-mix(in srgb, var(--fg-accent-color) 10%, transparent);
    .dot {
      border-color: var(--fg-accent-color);
      background: var(--fg-accent-color);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--fg-accent-color) 18%, transparent);
    }
  }
}
.dot {
  justify-self: center;
  width: 10px;
  height: 10px;
  background: var(--bg-secondary-color);
  border: 2px solid var(--fg-secondary-color);
  border-radius: 50%;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.days {
  font-size: 0.76rem;
  font-weight: 400;
  white-space: nowrap;
}
small {
  display: block;
  padding: 8px;
  line-height: 1.45;
}
</style>
