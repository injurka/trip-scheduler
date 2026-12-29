import { CategoryScale, Chart, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js'

// Canvas needs resolved colors rather than CSS custom property references.
export function chartPalette(canvas: HTMLCanvasElement) {
  const styles = getComputedStyle(canvas)
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim()
  const surface = color('surface')
  const font = { family: 'Onest Variable, system-ui, sans-serif', size: 11 }
  return {
    accent: color('accent'),
    blue: color('blue'),
    danger: color('danger'),
    surface,
    ticks: { color: color('muted'), font, padding: 6 },
    grid: { color: color('line') },
    tooltip: {
      backgroundColor: color('ink'),
      titleColor: surface,
      bodyColor: surface,
      multiKeyBackground: surface,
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
  }
}

export type ChartPalette = ReturnType<typeof chartPalette>

// Vue moves the same canvas between the page and a fullscreen panel. Its parent
// stays intact, even when Chart.js would consider the canvas detached.
const sizes = new WeakMap<Chart, ResizeObserver>()
Chart.register(CategoryScale, LinearScale, LineController, PointElement, LineElement, Filler, Tooltip, {
  id: 'panelSize',
  afterInit(chart) {
    const parent = chart.canvas.parentElement
    if (!parent || chart.options.responsive)
      return
    const resize = () => {
      if (parent.clientWidth && parent.clientHeight && chart.canvas)
        chart.resize(parent.clientWidth, parent.clientHeight)
    }
    const observer = new ResizeObserver(resize)
    sizes.set(chart, observer)
    observer.observe(parent)
    resize()
  },
  beforeDestroy(chart) {
    sizes.get(chart)?.disconnect()
    sizes.delete(chart)
  },
})

export { Chart }
