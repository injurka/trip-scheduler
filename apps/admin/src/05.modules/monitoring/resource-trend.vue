<script setup lang="ts">
import type { InfrastructureMetrics, InfrastructureReport } from '@injurka/trip-contract/admin'
import type { Chart } from 'chart.js'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitDisclosure, KitEmptyState, KitSelect } from '~/02.kit'
import { resources, resourceValue } from '~/03.domain/monitoring/resources'
import { useViewOption } from '~/03.domain/preferences/view-options'

const props = defineProps<{ report: InfrastructureReport }>()
const keys = Object.keys(resources) as (keyof InfrastructureMetrics)[]
const options = keys.map(value => ({ value, label: resources[value].name }))
const key = useViewOption<keyof InfrastructureMetrics>('metric', props.report.latest?.rps === null ? 'rssBytes' : 'rps', keys)
const points = computed(() => props.report.trend.map(row => row[key.value]))
const hasValues = computed(() => points.value.some(value => value !== null))
const canvas = ref<HTMLCanvasElement>()
const plugin = shallowRef<typeof import('~/00.plugins/chart')>()
const failed = ref(false)
let chart: Chart<'line'> | undefined

function draw() {
  chart?.destroy()
  chart = undefined
  if (!canvas.value || !plugin.value)
    return
  const palette = plugin.value.chartPalette(canvas.value)
  const { intervalMinutes } = props.report
  const labels = props.report.trend.map(({ time }) => {
    const value = date(time)
    if (intervalMinutes < 60)
      return value.slice(6, 11)
    return value.slice(0, intervalMinutes < 1440 ? 11 : 5)
  })
  chart = new plugin.value.Chart<'line'>(canvas.value, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: resources[key.value].name,
        data: points.value,
        borderColor: palette.accent,
        backgroundColor: palette.accent,
        pointHoverBackgroundColor: palette.accent,
        pointHoverBorderColor: palette.surface,
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 5,
      }],
    },
    options: {
      responsive: false,
      maintainAspectRatio: false,
      animation: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        tooltip: { ...palette.tooltip, callbacks: { label: item => resourceValue(key.value, item.parsed.y) } },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { ...palette.ticks, maxRotation: 0, maxTicksLimit: 7 } },
        y: { grid: palette.grid, border: { display: false }, ticks: { ...palette.ticks, maxTicksLimit: 6, callback: value => resourceValue(key.value, Number(value)) } },
      },
    },
  })
}

const theme = new MutationObserver(draw)
onMounted(async () => {
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] })
  try {
    plugin.value = await import('~/00.plugins/chart')
  }
  catch {
    failed.value = true
  }
})
watch([canvas, points, plugin], draw, { flush: 'post' })
onUnmounted(() => {
  theme.disconnect()
  chart?.destroy()
})
</script>

<template>
  <div class="heading">
    <KitSelect v-model="key" label="Показатель инфраструктуры" :options="options" />
    <small>{{ resources[key].method }} за {{ report.intervalMinutes }} мин · UTC</small>
  </div>
  <KitEmptyState v-if="!hasValues">
    По этому показателю пока нет замеров
  </KitEmptyState>
  <template v-else>
    <div class="plot canvas">
      <KitEmptyState v-if="failed">
        График недоступен. Замеры приведены в таблице.
      </KitEmptyState>
      <canvas v-else-if="plugin" ref="canvas" :aria-label="resources[key].name" role="img" />
      <div v-else class="skeleton" role="status" aria-label="Загружаем график" />
    </div>
    <KitDisclosure label="Данные графика">
      <div class="table-wrap" role="region" aria-label="Данные графика" tabindex="0">
        <table>
          <thead><tr><th>Начало интервала, UTC</th><th>{{ resources[key].name }}</th></tr></thead>
          <tbody>
            <tr v-for="row in report.trend" :key="row.time">
              <td>{{ date(row.time) }}</td>
              <td>{{ resourceValue(key, row[key]) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </KitDisclosure>
  </template>
</template>

<style scoped>
.plot { min-height: 210px; height: clamp(210px, 30vh, 360px); position: relative; overflow: clip; margin-bottom: 10px; }
.plot > canvas, .plot > .skeleton { position: absolute; inset: 0; }
.table-wrap { max-height: 240px; }
th { position: sticky; top: 0; }
</style>
