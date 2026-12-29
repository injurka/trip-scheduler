import type { InjectionKey } from 'vue'
import { computed, inject, onScopeDispose, provide, ref, watch } from 'vue'
import { preferencesFor } from '~/00.infrastructure'
import { palettes } from '~/01.shared/theme'

export type Theme = keyof typeof palettes | 'system'

function createTheme() {
  // The login screen only needs a mode. Never expose the previous account's filters.
  const storage = preferencesFor('appearance')
  const saved = storage.read()
  const selected = ref<Theme>(saved === 'system' || saved === 'light' || saved === 'dark' ? saved : 'system')
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const dark = ref(media.matches)
  function update() {
    dark.value = media.matches
  }
  const resolved = computed(() => selected.value === 'system' ? dark.value ? 'dark' : 'light' : selected.value)
  let chosenAtLogin = false

  watch(resolved, (key) => {
    const root = document.documentElement
    for (const [name, value] of Object.entries(palettes[key]))
      root.style.setProperty(`--${name}`, value)
    root.dataset.theme = key
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', palettes[key]['bg-primary-color'])
  }, { immediate: true, flush: 'sync' })
  watch(selected, value => storage.save(value))
  media.addEventListener('change', update)
  onScopeDispose(() => media.removeEventListener('change', update))

  const loginTheme = computed({
    get: () => selected.value,
    set(value: Theme) {
      selected.value = value
      chosenAtLogin = true
    },
  })

  function connect(stored?: Theme) {
    if (!chosenAtLogin && stored)
      selected.value = stored
    chosenAtLogin = false
    return selected
  }

  return { loginTheme, connect }
}

const key: InjectionKey<ReturnType<typeof createTheme>> = Symbol('adminTheme')
export function provideTheme() {
  const theme = createTheme()
  provide(key, theme)
  return theme.loginTheme
}

export function useAccountTheme(stored?: Theme) {
  return inject(key)!.connect(stored)
}
