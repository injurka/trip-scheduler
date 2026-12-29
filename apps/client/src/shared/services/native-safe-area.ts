import { addPluginListener } from '@tauri-apps/api/core'

const edges = ['top', 'right', 'bottom', 'left'] as const
type Insets = Record<typeof edges[number], number>

/**
 * Android reports physical pixels. Keep the public CSS variables under stylesheet
 * control so the keyboard can still suppress the bottom inset.
 */
export function bindNativeSafeArea() {
  const root = document.documentElement
  let latest: Insets | undefined
  let disposed = false

  function apply() {
    if (!latest || disposed)
      return

    const ratio = window.devicePixelRatio || 1

    for (const edge of edges)
      root.style.setProperty(`--native-safe-area-inset-${edge}`, `${latest[edge] / ratio}px`)
  }

  const listener = addPluginListener<Insets>('tracking', 'safeAreaChanged', (insets) => {
    if (!edges.every(edge => Number.isFinite(insets?.[edge]) && insets[edge] >= 0))
      return

    latest = insets
    apply()
  }).catch((error) => {
    console.warn('[Safe area] Android insets unavailable, using CSS env()', error)
  })

  window.addEventListener('resize', apply)

  return () => {
    disposed = true
    window.removeEventListener('resize', apply)
    void listener.then(handle => handle?.unregister())

    for (const edge of edges)
      root.style.removeProperty(`--native-safe-area-inset-${edge}`)
  }
}
