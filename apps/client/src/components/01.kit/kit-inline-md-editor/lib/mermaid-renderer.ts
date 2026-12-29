import type { RenderOptions as BeautifulMermaidOptions } from 'beautiful-mermaid'
import { renderTimeline } from './timeline'

let mermaid: typeof import('mermaid').default | undefined
const timelines = new Map<string, string>()

/**
 * Read a CSS custom property from :root or the document body.
 * Falls back to the given default if the property isn't set.
 */
function cssProp(name: string, fallback: string): string {
  if (typeof document === 'undefined')
    return fallback

  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim()

  return val || fallback
}

export function getBeautifulMermaidOptions(): BeautifulMermaidOptions {
  const bg = cssProp('--bg-secondary-color', '#121314')
  const fg = cssProp('--fg-primary-color', '#e4e4e4')
  const muted = cssProp('--fg-secondary-color', '#e4e4e4cc')
  const accent = cssProp('--fg-accent-color', '#ff8856')
  const border = cssProp('--border-primary-color', '#353535')
  const surface = cssProp('--bg-tertiary-color', '#151617')
  const line = cssProp('--border-primary-color', '#555555')

  return {
    bg,
    fg,
    line,
    accent,
    muted,
    surface,
    border,
    font: 'Rubik, sans-serif',
    transparent: true,
  }
}

function getMermaidThemeVariables() {
  let context: CanvasRenderingContext2D | null = null

  function readColor(name: string, fallback: string): string {
    const color = cssProp(name, fallback)

    if (/^#[\da-f]{6}$/i.test(color))
      return color

    // Mermaid adjusts theme colors internally and expects sRGB values.
    context ??= document.createElement('canvas').getContext('2d')

    if (!context)
      return fallback

    context.clearRect(
      0,
      0,
      1,
      1,
    )
    context.fillStyle = fallback
    context.fillStyle = color
    context.fillRect(
      0,
      0,
      1,
      1,
    )
    const rgb = context.getImageData(
      0,
      0,
      1,
      1,
    ).data.subarray(0, 3)

    return `#${Array.from(rgb, channel => channel.toString(16).padStart(2, '0')).join('')}`
  }

  const bg = readColor('--bg-primary-color', '#1e1f20')
  const fg = readColor('--fg-primary-color', '#e4e4e4')
  const accent = readColor('--fg-accent-color', '#ff8856')
  const border = readColor('--border-primary-color', '#353535')
  const surface = readColor('--bg-secondary-color', '#121314')
  const surfaceLow = readColor('--bg-tertiary-color', '#151617')
  const red = Number.parseInt(bg.slice(1, 3), 16)
  const green = Number.parseInt(bg.slice(3, 5), 16)
  const blue = Number.parseInt(bg.slice(5, 7), 16)
  const isDark = red * 299 + green * 587 + blue * 114 < 128000

  return {
    darkMode: isDark,
    background: bg,
    // Keep node fills neutral so the primary foreground color remains legible
    // with every application theme. The accent is reserved for connectors.
    primaryColor: surface,
    primaryTextColor: fg,
    primaryBorderColor: accent,
    lineColor: accent,
    secondaryColor: surfaceLow,
    secondaryTextColor: fg,
    secondaryBorderColor: accent,
    tertiaryColor: surface,
    tertiaryTextColor: fg,
    tertiaryBorderColor: accent,
    edgeLabelBackground: surface,
    clusterBkg: surfaceLow,
    clusterBorder: border,
    titleColor: fg,
    nodeTextColor: fg,
    attributeBackgroundColorEven: surface,
    attributeBackgroundColorOdd: surfaceLow,
  }
}

function getMermaidConfig() {
  return {
    startOnLoad: false,
    suppressErrorRendering: true,
    theme: 'base' as const,
    themeVariables: getMermaidThemeVariables(),
    securityLevel: 'loose' as const,
    fontFamily: 'Rubik, sans-serif',
    flowchart: { useMaxWidth: false, htmlLabels: true },
    sequence: { useMaxWidth: false },
    gantt: { useMaxWidth: false },
    journey: { useMaxWidth: false },
    state: { useMaxWidth: false },
    er: { useMaxWidth: false },
    pie: { useMaxWidth: false },
    quadrantChart: { useMaxWidth: false },
    xyChart: { useMaxWidth: false },
    requirement: { useMaxWidth: false },
    mindmap: { useMaxWidth: false },
    timeline: { useMaxWidth: false },
    gitGraph: { useMaxWidth: false },
    c4: { useMaxWidth: false },
    sankey: { useMaxWidth: false },
    block: { useMaxWidth: false },
  }
}

/**
 * Re-initialize mermaid with fresh theme variables.
 * Call this when the app theme (light ⇄ dark) switches.
 */
export function updateMermaidTheme() {
  if (mermaid) {
    mermaid.initialize(getMermaidConfig())
  }
}

function renderCachedTimeline(code: string): string {
  const cached = timelines.get(code)

  if (cached)
    return cached

  const svg = renderTimeline(code)

  if (!svg)
    return ''

  if (timelines.size >= 32)
    timelines.delete(timelines.keys().next().value!)

  timelines.set(code, svg)

  return svg
}

async function renderStandardMermaid(code: string, id: string): Promise<string> {
  if (!mermaid) {
    const library = (await import('mermaid')).default
    library.initialize(getMermaidConfig())
    mermaid = library
  }

  const { svg } = await mermaid.render(id, code)

  return svg
}

export async function renderMermaidDiagram(code: string, id: string): Promise<string> {
  const cleanCode = code.trim()

  if (!cleanCode)
    return ''

  const isMindmap = /^mindmap\b/.test(cleanCode)

  if (!isMindmap) {
    try {
      if (/^timeline\b/.test(cleanCode)) {
        const svg = renderCachedTimeline(cleanCode)

        if (svg)
          return svg
      }

      const { renderMermaidSVG } = await import('beautiful-mermaid')

      return renderMermaidSVG(cleanCode, getBeautifulMermaidOptions())
    }
    catch {
      // Use Mermaid for syntax that beautiful-mermaid does not support.
    }
  }

  try {
    return await renderStandardMermaid(cleanCode, id)
  }
  catch (error) {
    if (isMindmap && mermaid) {
      try {
        const { svg } = await mermaid.render(`${id}-tree`, `---\nconfig:\n  layout: dagre\n---\n${cleanCode}`)

        return svg
      }
      catch {
        // Keep the source available if Mermaid cannot render either layout.
      }
    }

    console.warn('Mermaid render error:', error)

    return ''
  }
}

// ── Theme change watcher ──────────────────────────────────────────
// When data-theme changes on <html>, re-render all visible mermaid
// diagrams so they pick up the new CSS custom property values.
let themeObserver: MutationObserver | null = null

function startMermaidThemeWatcher() {
  if (typeof document === 'undefined' || themeObserver)
    return

  themeObserver = new MutationObserver(() => {
    updateMermaidTheme()
    // Trigger re-render on every visible .mermaid-diagram container
    document.querySelectorAll<HTMLElement>('.mermaid-diagram').forEach((el) => {
      // Find the sibling <pre> that holds the raw code
      const container = el.closest<HTMLElement>('.milkdown-mermaid-container')

      if (!container)
        return

      const pre = container.querySelector<HTMLElement>('.mermaid-raw-code')

      if (!pre || !pre.textContent)
        return

      // Re-render by triggering the editor's update mechanism.
      // Dispatch a custom event that the mermaidView can pick up.
      container.dispatchEvent(new CustomEvent('mermaid-theme-change'))
    })
  })

  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
}

// Auto-start on first import (client-side only)
if (typeof document !== 'undefined') {
  // Defer to avoid racing with Vue theme plugin init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startMermaidThemeWatcher)
  }
  else {
    startMermaidThemeWatcher()
  }
}

// ── Fullscreen diagram viewer with zoom/pan ──────────────────────

function getSvgDimension(viewBoxDimension: number | undefined, attributeDimension: number | undefined, fallback: number): number {
  if (viewBoxDimension && viewBoxDimension > 0)
    return viewBoxDimension

  return attributeDimension || fallback
}

function setupFullscreenOverlay(svgClone: SVGSVGElement) {
  const overlay = document.createElement('div')
  overlay.className = 'mermaid-fullscreen-overlay'
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 10000;
    background-color: var(--bg-primary-color);
    background-image: radial-gradient(var(--border-primary-color) 1.25px, transparent 1.25px);
    background-size: 24px 24px;
    display: flex; align-items: center; justify-content: center;
    cursor: grab;
    user-select: none;
  `

  const viewer = document.createElement('div')
  viewer.style.cssText = `
    position: relative; width: 100vw; height: 100dvh;
    overflow: hidden;
    touch-action: none;
  `
  overlay.appendChild(viewer)

  // Clone the SVG so we don't mess with the original
  const svgView = svgClone.cloneNode(true) as SVGSVGElement
  // Get natural SVG dimensions
  const vb = svgView.viewBox?.baseVal
  const svgW = getSvgDimension(vb?.width, svgClone.width?.baseVal?.value, 800)
  const svgH = getSvgDimension(vb?.height, svgClone.height?.baseVal?.value, 600)

  // Calculate initial fit: fill available space while preserving aspect ratio
  const winW = window.innerWidth * 0.85
  const winH = window.innerHeight * 0.85
  const fitScale = Math.min(winW / svgW, winH / svgH, 1.5)
  const state = {
    scale: fitScale,
    translateX: (window.innerWidth - svgW * fitScale) / 2,
    translateY: (window.innerHeight - svgH * fitScale) / 2,
  }

  svgView.setAttribute('width', String(svgW))
  svgView.setAttribute('height', String(svgH))
  svgView.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    transition: none;
    pointer-events: none;
    user-select: none;
    will-change: transform;
  `
  viewer.appendChild(svgView)

  function applyTransform() {
    svgView.style.transform = `translate3d(${state.translateX}px, ${state.translateY}px, 0) scale(${state.scale})`
  }

  applyTransform()

  function zoomAt(cx: number, cy: number, factor: number) {
    const newScale = Math.max(Math.min(0.1, fitScale), Math.min(10, state.scale * factor))
    state.translateX = cx - (cx - state.translateX) * (newScale / state.scale)
    state.translateY = cy - (cy - state.translateY) * (newScale / state.scale)
    state.scale = newScale
    applyTransform()
  }

  const pointers = new Map<number, PointerEvent>()

  const onPointerMove = (e: PointerEvent) => {
    const previous = pointers.get(e.pointerId)

    if (!previous)
      return

    pointers.set(e.pointerId, e)
    const other = Array.from(pointers.values()).find(pointer => pointer.pointerId !== e.pointerId)
    const dx = e.clientX - previous.clientX
    const dy = e.clientY - previous.clientY

    if (!other) {
      state.translateX += dx
      state.translateY += dy
      applyTransform()

      return
    }

    // Move the old midpoint to the new one before scaling around it.
    state.translateX += dx / 2
    state.translateY += dy / 2
    const before = Math.hypot(previous.clientX - other.clientX, previous.clientY - other.clientY)
    const after = Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY)
    zoomAt((e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2, before && after ? after / before : 1)
  }

  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId)

    if (!pointers.size)
      overlay.style.cursor = 'grab'
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeOverlay()
    }
  }

  function closeOverlay() {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    window.removeEventListener('keydown', onKeyDown)

    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay)
    }
  }

  // ── Close button ──
  const closeBtn = document.createElement('button')
  closeBtn.innerHTML = '✕'
  closeBtn.dataset.kitTooltip = 'Закрыть (Esc)'
  closeBtn.setAttribute('aria-label', 'Закрыть')
  closeBtn.style.cssText = `
    position: fixed; top: calc(var(--safe-area-inset-top, 0px) + 16px); right: calc(var(--safe-area-inset-right, 0px) + 16px); z-index: 10001;
    width: 40px; height: 40px; border-radius: 50%;
    border: 1px solid var(--border-secondary-color);
    background: var(--bg-secondary-color);
    color: var(--fg-primary-color);
    font-size: 1.2rem; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    transition: background 0.2s, border-color 0.2s, transform 0.1s;
  `
  closeBtn.addEventListener('mouseenter', () => {
    closeBtn.style.background = 'var(--bg-tertiary-color)'
    closeBtn.style.borderColor = 'var(--border-primary-color)'
  })
  closeBtn.addEventListener('mouseleave', () => {
    closeBtn.style.background = 'var(--bg-secondary-color)'
    closeBtn.style.borderColor = 'var(--border-secondary-color)'
  })
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    closeOverlay()
  })
  overlay.appendChild(closeBtn)

  // ── Zoom controls ──
  const zoomIn = document.createElement('button')
  zoomIn.innerHTML = '＋'
  zoomIn.dataset.kitTooltip = 'Приблизить'
  zoomIn.setAttribute('aria-label', 'Приблизить')

  const zoomOut = document.createElement('button')
  zoomOut.innerHTML = '−'
  zoomOut.dataset.kitTooltip = 'Отдалить'
  zoomOut.setAttribute('aria-label', 'Отдалить')

  const resetBtn = document.createElement('button')
  resetBtn.innerHTML = '⟲'
  resetBtn.dataset.kitTooltip = 'Сбросить масштаб'
  resetBtn.setAttribute('aria-label', 'Сбросить масштаб')

  const controls = [zoomOut, resetBtn, zoomIn]
  controls.forEach((btn) => {
    btn.style.cssText = `
      width: 36px; height: 36px; border-radius: 50%; border: none;
      background: transparent; color: var(--fg-primary-color);
      font-size: 1.1rem; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      transition: background 0.2s, transform 0.1s;
    `
    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'var(--bg-tertiary-color)'
    })
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'transparent'
    })
  })

  const controlsContainer = document.createElement('div')
  controlsContainer.style.cssText = `
    position: fixed; bottom: calc(var(--safe-area-inset-bottom, 0px) + 24px); left: 50%; transform: translateX(-50%);
    z-index: 10001; display: flex; gap: 6px;
    background: var(--bg-secondary-color);
    border: 1px solid var(--border-secondary-color);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
    padding: 6px 8px; border-radius: 999px;
  `
  controlsContainer.appendChild(zoomOut)
  controlsContainer.appendChild(resetBtn)
  controlsContainer.appendChild(zoomIn)
  overlay.appendChild(controlsContainer)

  zoomIn.addEventListener('click', () => {
    zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.3)
  })
  zoomOut.addEventListener('click', () => {
    zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1 / 1.3)
  })
  resetBtn.addEventListener('click', () => {
    state.scale = fitScale
    state.translateX = (window.innerWidth - svgW * fitScale) / 2
    state.translateY = (window.innerHeight - svgH * fitScale) / 2
    applyTransform()
  })

  // ── Mouse wheel zoom ──
  overlay.addEventListener('wheel', (e) => {
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.85 : 1.18
    zoomAt(e.clientX, e.clientY, factor)
  }, { passive: false })

  // ── Unified pointer drag pan ──
  // Pointer Events avoid Android's compatibility mouse events fighting with
  // touch events while a diagram is being moved or pinched.
  overlay.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button'))
      return

    if (pointers.size >= 2)
      return

    pointers.set(e.pointerId, e)
    overlay.style.cursor = 'grabbing'
    overlay.setPointerCapture(e.pointerId)
  })

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('keydown', onKeyDown)

  document.body.appendChild(overlay)
}

export function addFullscreenButton(container: HTMLElement, getSvg: () => SVGSVGElement | null) {
  const btn = document.createElement('button')
  btn.className = 'mermaid-fullscreen-btn'
  btn.innerHTML = '⛶'
  btn.dataset.kitTooltip = 'Открыть на весь экран'
  btn.setAttribute('aria-label', 'Открыть на весь экран')
  btn.style.cssText = `
    position: absolute; right: 8px; bottom: 8px; z-index: 10;
    width: 32px; height: 32px; border-radius: 8px;
    border: 1px solid var(--border-secondary-color, rgba(255,255,255,0.1));
    background: var(--bg-tertiary-color, rgba(0,0,0,0.35));
    color: var(--fg-secondary-color, #ccc);
    font-size: 1.1rem; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    opacity: 0; transition: opacity 0.2s, background 0.2s, border-color 0.2s;
  `
  container.style.position = 'relative'
  container.appendChild(btn)

  const isTouchDevice = window.matchMedia('(hover: none), (pointer: coarse)').matches

  if (isTouchDevice)
    btn.style.opacity = '1'

  container.addEventListener('mouseenter', () => btn.style.opacity = '1')
  container.addEventListener('mouseleave', () => {
    if (!isTouchDevice && !btn.dataset.keep)
      btn.style.opacity = '0'
  })
  btn.addEventListener('mouseenter', () => {
    btn.dataset.keep = '1'
    btn.style.opacity = '1'
  })
  btn.addEventListener('mouseleave', () => {
    delete btn.dataset.keep

    if (!isTouchDevice)
      btn.style.opacity = '0'
  })

  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const svg = getSvg()

    if (svg)
      setupFullscreenOverlay(svg)
  })
}
