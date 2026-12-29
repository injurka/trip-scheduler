<script setup lang="ts">
import type { VisitorPlace, VisitorProfile } from '@injurka/trip-contract/admin'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { countryName } from '~/04.features/visitors/environment'
import VisitMap from '~/04.features/visitors/visit-map.vue'

const props = defineProps<{ geography: NonNullable<VisitorProfile['geography']> }>()
const history = computed(() => props.geography.history)
const selected = ref(0)
const timeline = useTemplateRef('timeline')
const countries = computed(() => new Set(history.value.map(p => p.countryCode)).size)
const cities = computed(() => new Set(history.value.filter(p => p.city).map(p => `${p.countryCode}:${p.city}`)).size)
const current = computed(() => history.value[selected.value])

function interval(place: VisitorPlace) {
  const start = date(place.firstSeen).slice(0, 11)
  const end = date(place.observedAt).slice(0, 11)
  if (start === end)
    return end
  return start.slice(0, 5) === end.slice(0, 5) ? `${start}–${end.slice(6)}` : `${start} — ${end}`
}

function selectOnMap(index: number) {
  selected.value = index
  const list = timeline.value
  const row = list?.children[index]
  if (list && row)
    list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - 4
}

watch(history, (places, previous) => {
  if (selected.value === 0)
    return
  const last = previous[selected.value]
  selected.value = Math.max(0, places.findIndex(p => p.countryCode === last?.countryCode && p.city === last.city && p.firstSeen === last.firstSeen))
})
</script>

<template>
  <section class="geography card" aria-label="География посещений">
    <div class="heading">
      <h2>География посещений</h2>
      <small>Страны <b>{{ countries }}</b> · Города <b>{{ cities }}</b></small>
    </div>
    <div class="layout">
      <VisitMap :history="history" :selected="selected" @select="selectOnMap" />
      <div class="history">
        <div class="title">
          <strong>История мест</strong>
          <small>Время в UTC</small>
        </div>
        <ol ref="timeline" aria-label="История мест">
          <li v-for="(place, index) in history" :key="index">
            <button type="button" :aria-pressed="index === selected" @click="selected = index">
              <span>
                <b>{{ place.city || countryName(place.countryCode) }}</b>
                <span v-if="place.city"> · {{ countryName(place.countryCode) }}</span>
                <small>{{ interval(place) }}</small>
              </span>
              <span v-if="!index" class="latest">Последнее</span>
            </button>
          </li>
        </ol>
        <small v-if="geography.more">Показаны последние {{ history.length }} записей. Сократите период, чтобы увидеть более ранние.</small>
        <small v-if="!current.center" class="fallback">Для этой отметки на карте показана только страна.</small>
        <small class="note">Место определено по IP. VPN и мобильная сеть могут влиять на точность.</small>
      </div>
    </div>
  </section>
</template>

<style scoped>
.geography { container-type: inline-size; }
.heading { min-height: 0; margin-bottom: 14px; }
.heading b { color: var(--ink); margin-inline: 3px; }
.layout { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(310px, 1fr); gap: 20px; }
.history { display: flex; flex-direction: column; min-width: 0; }
.title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 12px; margin: 0 4px 7px; }
ol { list-style: none; flex: 1 1 0; min-height: 118px; margin: 0; padding: 2px 4px; overflow-y: auto; scrollbar-width: thin; }
li { position: relative; }
li:not(:last-child)::after { content: ''; position: absolute; width: 1px; background: var(--field-line); left: 16px; top: 33px; height: calc(100% - 14px); }
button {
  width: 100%; text-align: left; justify-content: space-between; color: var(--muted);
  font-size: 13px; padding: 10px 10px 10px 34px; border-radius: 10px; overflow-wrap: anywhere;
}
button::before {
  content: ''; position: absolute; left: 12px; top: 21px; width: 9px; height: 9px;
  background: var(--surface); border-radius: 50%; border: 2px solid var(--field-line);
}
button b { color: var(--ink); font-size: 14px; }
button small { margin-top: 2px; }
button:hover { background: var(--surface-soft); }
button[aria-pressed=true] { background: var(--accent-soft); }
button[aria-pressed=true] b, .latest { color: var(--link); }
button[aria-pressed=true]::before { background: var(--link); border-color: var(--link); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 15%, transparent); }
button:focus-visible { outline-offset: -2px; }
.latest { font-size: 11px; font-weight: 580; }
.fallback { margin-top: 6px; }
.note { margin-top: 10px; }
@container (max-width: 740px) {
  .layout { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  ol { flex: auto; min-height: 0; max-height: 242px; }
  .heading { gap: 4px 10px; }
  .history button { padding-right: 6px; }
  .note { font-size: 11px; }
}
</style>
