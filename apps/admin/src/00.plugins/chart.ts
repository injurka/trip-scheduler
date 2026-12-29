import { CategoryScale, Chart, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js'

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
