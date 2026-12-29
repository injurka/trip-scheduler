<script setup lang="ts">
import left from '@iconify-icons/mdi/chevron-left'
import right from '@iconify-icons/mdi/chevron-right'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import KitButton from './button.vue'

const props = defineProps<{ initial?: { from: string, to: string }, max: string, limit: number }>()
const emit = defineEmits<{ apply: [value: { from: string, to: string }] }>()
const from = ref(props.initial?.from ?? '')
const to = ref(props.initial?.to ?? '')
const anchor = ref(props.initial?.to ?? props.max)
const day = 86400000
const first = computed(() => new Date(`${anchor.value.slice(0, 7)}-01T00:00:00Z`))
const month = computed(() => first.value.toLocaleString('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
const dates = computed(() => {
  const offset = (first.value.getUTCDay() + 6) % 7
  return Array.from({ length: 42 }, (_, i) => new Date(first.value.getTime() + (i - offset) * day).toISOString().slice(0, 10))
})
function change(by: number) {
  const next = new Date(first.value)
  next.setUTCMonth(next.getUTCMonth() + by)
  anchor.value = next.toISOString().slice(0, 10)
}
function select(date: string) {
  if (!from.value || to.value) {
    from.value = date
    to.value = ''
  }
  else {
    to.value = date < from.value ? from.value : date
    if (date < from.value)
      from.value = date
  }
}
function outside(date: string) {
  return date < '2000-01-01' || date > props.max || Boolean(from.value && !to.value && Math.abs(Date.parse(date) - Date.parse(from.value)) >= props.limit * day)
}
const display = (date: string) => date ? date.split('-').reverse().join('.') : '…'
</script>

<template>
  <div class="calendar">
    <div class="month">
      <KitButton icon-only variant="ghost" aria-label="Предыдущий месяц" :disabled="anchor <= '2000-01-31'" @click="change(-1)">
        <Icon :icon="left" />
      </KitButton>
      <strong aria-live="polite">{{ month }}</strong>
      <KitButton icon-only variant="ghost" aria-label="Следующий месяц" :disabled="anchor.slice(0, 7) >= max.slice(0, 7)" @click="change(1)">
        <Icon :icon="right" />
      </KitButton>
    </div>
    <div class="grid">
      <small v-for="name in ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']" :key="name">{{ name }}</small>
      <button
        v-for="date in dates" :key="date" type="button" :disabled="outside(date) || date < '2000-01-01'"
        :class="{ adjacent: date.slice(0, 7) !== anchor.slice(0, 7), between: date > from && date < to, today: date === max }"
        :aria-label="display(date)" :aria-pressed="date === from || date === to" @click="select(date)"
      >
        {{ Number(date.slice(-2)) }}
      </button>
    </div>
    <p>Выберите начало и конец периода в UTC, до {{ limit }} дней включительно. Для одного дня нажмите на дату дважды.</p>
    <footer>
      <strong aria-live="polite">{{ display(from) }} — {{ display(to) }}</strong>
      <KitButton variant="primary" :disabled="!to" @click="emit('apply', { from, to })">
        Применить
      </KitButton>
    </footer>
  </div>
</template>

<style scoped>
.month, footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.month { background: var(--surface-soft); border-radius: 12px; }
.month strong::first-letter { text-transform: uppercase; }
.grid { display: grid; grid-template-columns: repeat(7, 1fr); row-gap: 4px; text-align: center; margin: 14px 0; }
.grid button { height: 40px; border-radius: 9px; font-size: 13px; font-weight: 540; }
.grid button:not(:disabled):hover, .between { background: var(--accent-soft); color: var(--link); }
.grid .between { border-radius: 0; }
.grid button.today { box-shadow: inset 0 0 0 1px var(--accent); }
.grid .adjacent { color: var(--muted); }
.grid button:disabled { opacity: .31; }
.grid button[aria-pressed=true] { color: var(--on-accent); background: var(--action); }
footer { margin-top: 16px; font-size: 13px; flex-wrap: wrap; }
</style>
