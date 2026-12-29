<script setup lang="ts">
import type { Overview } from '@injurka/trip-contract/admin'
import type { Chart, ChartData } from 'chart.js'
import table from '@iconify-icons/mdi/table-large'
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { KitDisclosure, KitEmptyState, KitExpand, KitSelect } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'

const props = defineProps<{ rows: Overview['trend'], hourly: boolean }>()

const modes = {
  people: [['users', 'Аккаунты', '#16847c'], ['guests', 'Гости', '#737bd8']],
  sessions: [['views', 'Просмотры', '#16847c'], ['sessions', 'Сессии', '#737bd8']],
  api: [['requests', 'Запросы', '#16847c'], ['errors', 'Все ошибки', '#d65745']],
} as const
const options = [
  { value: 'people', label: 'Посетители' },
  { value: 'sessions', label: 'Активность' },
  { value: 'api', label: 'Нагрузка' },
] as const
const selected = useViewOption<keyof typeof modes>('trend', 'people', options.map(item => item.value))
const canvas = ref<HTMLCanvasElement>()
const chartModule = shallowRef<typeof import('~/00.plugins/chart')>()
const failed = ref(false)
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
let chart: Chart<'line'> | undefined

function chartData(): ChartData<'line'> {
  const small = props.rows.length <= 14
  return {
    labels: props.rows.map(({ time }) => props.hourly ? time.slice(11, 16) : `${time.slice(8, 10)}.${time.slice(5, 7)}`),
    datasets: modes[selected.value].map(([key, title, color]) => ({
      label: title,
      data: props.rows.map(row => row[key]),
      borderColor: color,
      borderWidth: 2.5,
      cubicInterpolationMode: 'monotone',
      pointBackgroundColor: '#ffffff',
      pointRadius: small ? 3.5 : 0,
      pointHoverRadius: 5,
      pointHitRadius: 8,
      fill: true,
      backgroundColor({ chart }) {
        const fill = chart.ctx.createLinearGradient(0, 0, 0, chart.height)
        fill.addColorStop(0, `${color}29`)
        fill.addColorStop(1, `${color}00`)
        return fill
      },
    })),
  }
}

function draw(animate = false) {
  if (!canvas.value || !chartModule.value) {
    chart?.destroy()
    chart = undefined
    return
  }

  const animation = motion.matches ? false : { duration: 380, easing: 'easeOutCubic' as const }
  if (chart) {
    chart.data = chartData()
    chart.options.animation = animation
    chart.update(animate ? 'default' : 'none')
    return
  }

  const font = { family: 'Onest Variable, system-ui, sans-serif', size: 11 }
  const palette = getComputedStyle(canvas.value)
  const ticks = { color: palette.getPropertyValue('--muted'), font, padding: 6 }
  chart = new chartModule.value.Chart<'line'>(canvas.value, {
    type: 'line',
    data: chartData(),
    options: {
      locale: 'ru-RU',
      responsive: false,
      maintainAspectRatio: false,
      animation,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        tooltip: {
          backgroundColor: '#132339f5',
          cornerRadius: 10,
          padding: 12,
          boxPadding: 5,
          boxWidth: 9,
          boxHeight: 9,
          titleFont: { ...font, size: 12, weight: 600 },
          bodyFont: { ...font, size: 13 },
          titleMarginBottom: 8,
          bodySpacing: 6,
          displayColors: true,
        },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { ...ticks, maxRotation: 0, maxTicksLimit: 8, autoSkipPadding: 18 } },
        y: { beginAtZero: true, suggestedMax: 1, ticks: { ...ticks, precision: 0, maxTicksLimit: 6 }, border: { display: false }, grid: { color: palette.getPropertyValue('--line') } },
      },
    },
  })
}

function updateMotion() {
  chart?.stop()
  draw()
}

const theme = new MutationObserver(() => {
  chart?.destroy()
  chart = undefined
  draw()
})
onMounted(async () => {
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] })
  motion.addEventListener('change', updateMotion)
  try {
    chartModule.value = await import('~/00.plugins/chart')
  }
  catch {
    failed.value = true
  }
})
watch([chartModule, selected, () => props.rows, () => props.hourly], ([, mode], [, previous]) => draw(mode !== previous), { flush: 'post' })
onUnmounted(() => {
  theme.disconnect()
  motion.removeEventListener('change', updateMotion)
  chart?.destroy()
})
</script>

<template>
  <section class="card trend">
    <KitExpand title="Динамика">
      <div class="heading">
        <h2 class="trend-title">
          Динамика
        </h2>
        <KitSelect v-model="selected" compact label="Показатели графика" :options="options" />
      </div>
      <div class="legend">
        <span v-for="[key, title, color] in modes[selected]" :key="key"><i :style="{ backgroundColor: color }" />{{ title }}</span>
        <small>{{ hourly ? 'По часам' : 'По дням' }} · UTC</small>
      </div>
      <div class="canvas">
        <KitEmptyState v-if="!rows.length">
          За этот период данных нет
        </KitEmptyState>
        <KitEmptyState v-else-if="failed" role="alert">
          Не удалось загрузить график. Значения доступны в таблице ниже.
        </KitEmptyState>
        <canvas v-else-if="chartModule" ref="canvas" aria-label="Динамика показателей" role="img" />
        <div v-else class="skeleton" role="status">
          <span class="sr-only">Загрузка графика…</span>
        </div>
      </div>
      <KitDisclosure label="Данные графика" :icon="table">
        <div class="table-wrap" aria-label="Данные графика" role="region" tabindex="0">
          <table>
            <thead>
              <tr>
                <th>Дата, UTC</th><th v-for="[key, title] in modes[selected]" :key="key">
                  {{ title }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.time">
                <td>{{ row.time.slice(0, hourly ? 16 : 10).replace('T', ' ') }}</td>
                <td v-for="[key] in modes[selected]" :key="key">
                  {{ row[key] }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </KitDisclosure>
    </KitExpand>
  </section>
</template>

<style scoped>
.trend :deep(.expand:not(.full) .bar) { position: absolute; top: 2px; right: 0; z-index: 1; }
.trend .heading { padding-right: 38px; }
.expand.full .trend-title { display: none; }
.trend { display: flex; flex-direction: column; }
.legend, .legend span { display: flex; align-items: center; gap: 7px; color: var(--muted); font-size: 12px; }
.legend { gap: 6px 18px; flex-wrap: wrap; font-weight: 500; }
.legend i { width: 9px; height: 9px; border-radius: 50%; }
.legend small { margin-left: auto; font-weight: 400; }
.canvas { position: relative; overflow: clip; margin: 18px 0 12px; flex: 1; min-height: 204px; }
.canvas > canvas, .skeleton { position: absolute; inset: 0; }
.table-wrap { margin-top: 10px; max-height: 200px; border: 1px solid var(--line); border-radius: var(--control-radius); }
.table-wrap:focus-visible { outline-offset: -2px; }
.table-wrap th { position: sticky; top: 0; }
.table-wrap td, .table-wrap th { padding: 9px 12px; }
.table-wrap :is(td, th):not(:first-child) { text-align: right; }
@media (max-width: 770px) {
  .canvas { min-height: 188px; }
}
@media (max-width: 520px) {
  .legend { column-gap: 10px; }
}
</style>
