<script setup lang="ts">
import { Icon } from '@iconify/vue'
import KitSparkline from './sparkline.vue'

export interface Tile {
  title: string
  value: string
  detail: string
  icon?: { body: string }
  color?: string
  sparkline?: readonly (number | null)[]
  comparison?: { label: string, change: string, tone?: 'positive' | 'negative' }
  action?: () => void
}
defineProps<{ items: Tile[] }>()
</script>

<template>
  <div class="tiles">
    <component
      :is="item.action ? 'button' : 'article'" v-for="item in items" :key="item.title"
      class="card tile" :class="item.color" :type="item.action ? 'button' : undefined"
      @click="item.action?.()"
    >
      <div class="tile-label">
        <span v-if="item.icon" class="tile-icon"><Icon :icon="item.icon" /></span>{{ item.title }}
      </div>
      <div class="tile-value">
        <strong :key="item.value">{{ item.value }}</strong>
        <KitSparkline v-if="item.sparkline && item.sparkline.length > 1" :label="`Динамика показателя «${item.title}»`" :values="item.sparkline" />
      </div>
      <p>{{ item.detail }}</p>
      <small v-if="item.comparison" class="comparison">
        <b :class="item.comparison.tone">{{ item.comparison.change }}</b>
        {{ item.comparison.label }}
      </small>
    </component>
  </div>
</template>

<style scoped>
.tiles { display: grid; gap: var(--gap); grid-template-columns: repeat(4, minmax(0, 1fr)); }
.tile {
  --tone: var(--accent);
  --wash: color-mix(in srgb, var(--tone) 12%, var(--surface));
  padding: 18px 20px;
  background-image: radial-gradient(ellipse 85% 130% at 112% -28%, var(--wash), transparent);
  overflow-wrap: anywhere;
}
button.tile { display: block; text-align: left; }
button.tile:hover { border-color: var(--tone); }
button.tile .tile-label::after { content: '↗'; margin-left: auto; color: var(--link); }
.blue { --tone: var(--blue); }
.sand { --tone: var(--sand); }
.plum { --tone: var(--plum); }
.tile-label { display: flex; gap: 10px; align-items: center; font-weight: 550; color: var(--ink); }
.tile-icon {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  height: 34px;
  width: 34px;
  border-radius: 11px;
  color: var(--tone);
  background: var(--wash);
}
.tile-value, .comparison { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 9px; }
.tile-value { margin: 12px 0 4px; justify-content: space-between; }
.tile-value .spark { color: var(--tone); flex: 1 1 40px; max-width: 40%; }
.comparison { margin-top: 9px; }
.comparison b { background: var(--surface-soft); border-radius: 6px; padding: 2px 6px; }
.comparison .positive { --change: var(--success); color: var(--link); }
.comparison .negative { --change: var(--danger); color: var(--danger-text); }
.comparison :is(.positive, .negative) {
  background: color-mix(in srgb, var(--change) 9%, var(--surface));
}
.tile strong {
  display: block;
  min-width: 0;
  font-size: clamp(24px, 2.3vw, 36px);
  line-height: 1.18;
  letter-spacing: -.045em;
  font-weight: 650;
}
@media (prefers-reduced-motion: no-preference) {
  .tile strong { animation: metric-in .26s var(--ease); }
  @keyframes metric-in {
    from { opacity: .4; transform: translateY(3px); }
  }
}
@media (max-width: 1190px) {
  .tile { padding: 14px; }
  .tile p { font-size: 12px; }
}
@media (max-width: 770px) {
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .tile.card { padding: 14px; }
  .tile-label { gap: 6px; font-size: 13px; }
  .tile-icon { width: 28px; height: 28px; border-radius: 9px; }
  .tile-label svg { font-size: 17px; }
  .tile-value { margin-top: 9px; }
  .tile strong { font-size: clamp(20px, 6vw, 24px); }
}
@media (max-width: 365px) {
  .tile.card { padding: 12px; }
  .tile-label { font-size: 12px; }
  .tile-icon { width: 23px; height: 23px; border-radius: 7px; }
  .tile-label svg { font-size: 15px; }
}
</style>
