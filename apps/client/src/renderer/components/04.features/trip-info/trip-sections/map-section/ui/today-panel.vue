<script setup lang="ts">
import type { Row } from '../lib/journey'
import type { todayPlan } from '../lib/views'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { openExternalUrl } from '~/shared/lib/opener'
import { describe, minutes } from '../lib/journey'
import { ordered } from '../lib/segments'

interface Props {
  schedule: ReturnType<typeof todayPlan>
  rows: Row[]
  now: Date
}
const props = defineProps<Props>()
const emit = defineEmits<{ focus: [row: Row], plan: [] }>()
const arrived = ref(new Set<string>())
const cards = computed(() => [props.schedule.current, props.schedule.next].flatMap((activity, index) => {
  if (!activity)
    return []

  const row = props.rows.find(r => r.activity.id === activity.activity.id)
  const first = row && ordered(row)[0]
  const target = first && ('coordinates' in first ? first.coordinates : first.points[0]?.coordinates)
  const delta = index ? activity.start - props.now.getTime() : activity.end - props.now.getTime()

  return [{
    activity,
    row,
    target,
    label: index ? 'Далее' : 'Сейчас',
    time: (index ? 'Через ' : 'Осталось ') + minutes(Math.ceil(delta / 60000)),
  }]
}))
function toggleArrival(id: string) {
  if (!arrived.value.delete(id))
    arrived.value.add(id)
}
function directions([lng, lat]: [number, number]) {
  void openExternalUrl(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <section class="today">
    <strong>Сегодня · местное время</strong>
    <div v-for="{ activity: r, row, target, label, time } in cards" :key="r.activity.id" class="card">
      <small>{{ label }} · {{ r.activity.startTime }}–{{ r.activity.endTime }} · {{ r.zone }}</small>
      <strong>{{ r.activity.title }}</strong>
      <span>{{ time }}</span>
      <template v-if="row">
        <small v-for="t in row.routes" :key="t.id">{{ describe(t) }}</small>
        <KitBtn variant="tonal" size="sm" @click="emit('focus', row)">
          Показать на карте
        </KitBtn>
        <KitBtn
          v-if="target && !arrived.has(r.activity.id)"
          variant="text"
          size="sm"
          @click="directions(target)"
        >
          К началу в Google Maps
        </KitBtn>
        <KitBtn
          v-if="target"
          variant="text"
          size="sm"
          :aria-pressed="arrived.has(r.activity.id)"
          @click="toggleArrival(r.activity.id)"
        >
          {{ arrived.has(r.activity.id) ? 'На месте · отменить' : 'Я на месте' }}
        </KitBtn>
        <small v-if="arrived.has(r.activity.id)">Отметка действует до выхода из режима.</small>
      </template>
    </div>
    <span v-if="!schedule.today.length">На сегодня в этой поездке ничего не запланировано.</span>
    <span v-else-if="!cards.length">На сегодня больше нет предстоящих активностей.</span>
    <KitBtn
      v-if="!cards.length"
      size="sm"
      variant="tonal"
      @click="emit('plan')"
    >
      Открыть план
    </KitBtn>
  </section>
</template>

<style scoped lang="scss">
.today,
.card {
  display: grid;
  gap: 8px;
  padding: 10px;
  font-size: 0.85rem;
  background: var(--bg-primary-color);
  border-radius: var(--r-m);
}
.card {
  border-left: 3px solid var(--primary-color);
}
</style>
