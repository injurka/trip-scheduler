<script setup lang="ts">
import type { VisitorPlace } from '@injurka/trip-contract/admin'
import fit from '@iconify-icons/mdi/fit-to-screen-outline'
import minus from '@iconify-icons/mdi/minus'
import plus from '@iconify-icons/mdi/plus'
import { Icon } from '@iconify/vue'
import { computed, onMounted, onUnmounted, ref, useId, useTemplateRef, watch } from 'vue'
import { KitButton, vTooltip } from '~/02.kit'
import { countryName } from './environment'
import { mapLayout, mapPoint, world } from './map-layout'

const props = defineProps<{ history: VisitorPlace[], selected: number }>()
const emit = defineEmits<{ select: [index: number] }>()
const landId = useId()
const panel = useTemplateRef('panel')
const zoom = ref(0)
const ratio = ref(2)
const current = computed(() => props.history[props.selected])
const selectedPoint = computed(() => mapPoint(current.value))
const countries = computed(() => new Set(props.history.map(place => place.countryCode)))
const markers = computed(() => {
  const seen = new Set<string>()
  return props.history.flatMap((place, index) => {
    const point = mapPoint(place)
    if (!point || seen.has(point.key))
      return []
    seen.add(point.key)
    const label = point.city ? place.city! : countryName(place.countryCode)
    return [{ ...point, index, label }]
  })
})
const view = computed(() => mapLayout(markers.value, selectedPoint.value, ratio.value, zoom.value))
const visible = computed(() => markers.value.flatMap((point) => {
  const pos = view.value.position(point)
  return pos ? [{ ...point, ...pos, active: selectedPoint.value?.key === point.key }] : []
}))
const active = computed(() => visible.value.find(p => p.active))
let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (width && height)
      ratio.value = width / height
  })
  observer.observe(panel.value!)
})
onUnmounted(() => observer.disconnect())
watch(() => props.history, () => {
  zoom.value = 0
})
</script>

<template>
  <div role="group" aria-label="Карта посещений">
    <div ref="panel" class="atlas">
      <svg :viewBox="view.box" preserveAspectRatio="none" aria-hidden="true">
        <g :id="landId">
          <path
            v-for="(country, code) in world" :key="code" :d="country.path"
            :class="{ visited: countries.has(code), selected: current.countryCode === code }"
          />
        </g>
        <use v-if="view.repeat" :href="`#${landId}`" x="360" />
      </svg>
      <button
        v-for="pin in visible" :key="pin.key" v-tooltip="pin.active ? undefined : pin.label" class="pin"
        :class="{ active: pin.active, country: !pin.city }" :style="{ left: pin.left, top: pin.top }"
        :aria-label="`На карте · ${pin.label}`" :aria-pressed="pin.active"
        @click="emit('select', pin.index)"
      />
      <span
        v-if="active" class="caption" :class="{ below: active.below }" aria-live="polite"
        :style="{ top: active.top, left: `clamp(84px, ${active.left}, 100% - 84px)` }"
      >{{ active.label }}</span>
    </div>
    <div class="tools">
      <small>
        <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> ·
        <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>
      </small>
      <KitButton v-tooltip icon-only aria-label="Приблизить место" :disabled="!active || view.width <= 5" @click="zoom++">
        <Icon :icon="plus" />
      </KitButton>
      <KitButton v-tooltip icon-only aria-label="Отдалить карту" :disabled="view.width >= 360" @click="zoom--">
        <Icon :icon="minus" />
      </KitButton>
      <KitButton v-tooltip icon-only aria-label="Показать все места" :disabled="zoom === 0" @click="zoom = 0">
        <Icon :icon="fit" />
      </KitButton>
    </div>
  </div>
</template>

<style scoped>
.atlas {
  position: relative; overflow: hidden; isolation: isolate;
  aspect-ratio: 2.15; min-height: 210px; max-height: 340px; width: 100%; border-radius: 12px;
  background-color: color-mix(in srgb, var(--blue) 17%, var(--surface));
  background-image: linear-gradient(to right, var(--grid) 1px, transparent 1px), linear-gradient(to bottom, var(--grid) 1px, transparent 1px);
  --grid: color-mix(in srgb, var(--blue) 9%, transparent);
  background-size: 38px 38px;
  box-shadow: inset 0 0 0 1px var(--line);
}
.atlas > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
path { fill: color-mix(in srgb, var(--muted) 13%, var(--surface)); fill-rule: evenodd; stroke: var(--surface); stroke-width: .8; vector-effect: non-scaling-stroke; }
path.visited { fill: color-mix(in srgb, var(--accent) 32%, var(--surface)); }
path.selected { fill: color-mix(in srgb, var(--accent) 53%, var(--surface)); }
.pin { position: absolute; width: 28px; height: 28px; translate: -50% -50%; border-radius: 50%; }
.pin::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--link); border: 2px solid var(--surface); box-shadow: 0 1px 5px var(--overlay); }
.pin.active, .pin:focus-visible { z-index: 1; }
.pin.active::before, .pin:hover::before { width: 12px; height: 12px; background: var(--ink); border-width: 3px; box-shadow: 0 0 0 6px color-mix(in srgb, var(--ink) 15%, transparent); }
.pin.country::before { border: 2px dashed var(--ink); background: var(--surface); }
.caption {
  z-index: 2; pointer-events: none; position: absolute; translate: -50% calc(-100% - 17px);
  background: var(--ink); color: var(--surface); font-weight: 600; font-size: 12px; padding: 5px 10px;
  border-radius: 8px; max-width: 156px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.caption.below { translate: -50% 17px; }
.tools { margin-top: 8px; display: flex; align-items: center; gap: 4px; --control-height: 34px; }
.tools small { margin-right: auto; font-size: 11px; }
.tools a { color: inherit; text-underline-offset: 3px; }
.tools button { color: var(--ink); border-color: var(--line); }
.tools button:disabled { opacity: 1; color: var(--field-line); }
</style>
