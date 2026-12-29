<script setup lang="ts">
import type { Row } from '../lib/journey'
import type { MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { Icon } from '@iconify/vue'
import { activityTagLabels } from '~/components/03.domain/trip-info/lib/helpers'
import { lazyComponent } from '~/shared/lib/lazy-component'
import DescriptionSection from '../../../trip-plan/ui/sections/description-section.vue'
import { km, lengthOf, line, mode, modes } from '../lib/journey'

interface Props {
  row: Row
  item: MapPoint | MapRoute
}

const props = defineProps<Props>()
const GallerySection = lazyComponent(() => import('../../../gallery-section/ui/gallery-section.vue'))
const BusSection = lazyComponent(() => import('../../../trip-plan/ui/sections/bus-section.vue'))
const MetroSection = lazyComponent(() => import('../../../trip-plan/ui/sections/metro-section.vue'))
const BookingSection = lazyComponent(() => import('../../../trip-plan/ui/sections/booking-section.vue'))

const activity = computed(() => props.row.activity)
const sections = computed(() => activity.value.sections?.filter(section => section.type !== 'geolocation'))
const details = computed(() => {
  const { item, row } = props
  const tag = activityTagLabels[row.activity.tag ?? 'activity']

  if ('coordinates' in item)
    return [tag, row.city].filter(Boolean).join(' · ')

  const distance = item.distance || lengthOf(line(item))

  return [modes[mode(item)], distance && km(distance), row.city].filter(Boolean).join(' · ')
})
</script>

<template>
  <aside class="activity-preview" aria-label="Текущая активность" tabindex="0">
    <header>
      <small><Icon :icon="row.icon" />{{ details }}</small>
      <h3>{{ activity.title }}</h3>
      <time>{{ [activity.startTime, activity.endTime].filter(Boolean).join('–') }}</time>
    </header>
    <section v-for="section in sections" :key="section.id">
      <h4 v-if="section.title">
        <Icon v-if="section.icon" :icon="section.icon" />
        {{ section.title }}
      </h4>
      <DescriptionSection v-if="section.type === 'description'" :section="section" readonly />
      <GallerySection v-else-if="section.type === 'gallery'" :section="section" readonly />
      <BusSection v-else-if="section.type === 'bus'" :section="section" readonly />
      <MetroSection
        v-else-if="section.type === 'metro'"
        :section="section"
        readonly
        hide-map
      />
      <BookingSection v-else-if="section.type === 'booking'" :section="section" readonly />
    </section>
  </aside>
</template>

<style scoped lang="scss">
.activity-preview {
  position: absolute;
  z-index: 25;
  top: 12px;
  left: 12px;
  width: min(420px, calc(50% - 36px));
  max-height: calc(100% - 24px);
  box-sizing: border-box;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  overflow-wrap: anywhere;
  padding: 16px;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-l);

  @media (max-width: 1280px) {
    max-height: calc(100% - 220px);
  }
  @media (max-width: 768px), (max-height: 480px) {
    width: min(420px, calc(100% - 72px));
    max-height: calc(45% - 12px);
    padding: 12px;
  }
}
section {
  margin-top: 14px;
}
small,
h4 {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--fg-accent-color);
}
h3 {
  margin: 4px 0;
  font-size: 1.125rem;
  line-height: 1.3;
}
h4 {
  margin: 0 0 6px;
  font-size: 0.9rem;
}
time {
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}
</style>
