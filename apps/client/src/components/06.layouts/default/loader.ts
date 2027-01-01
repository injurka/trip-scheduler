import type { Component } from 'vue'

let layout: Component | undefined

// Reuse the resolved component without another asynchronous import after navigation.
export async function loadDefaultLayout() {
  if (!layout)
    layout = (await import('./ui/layout.vue')).default

  return layout
}
