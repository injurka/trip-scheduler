import type { Page } from '~/06.layouts/navigation'
import { onMounted, onUnmounted, ref } from 'vue'
import { pages } from '~/06.layouts/navigation'

export function resolvePage(hash: string): Page {
  const name = hash.slice(1).split('?')[0]
  return Object.hasOwn(pages, name) ? name as Page : 'overview'
}

export function useRouter() {
  const page = ref(resolvePage(location.hash))

  function sync() {
    page.value = resolvePage(location.hash)
    document.title = `${pages[page.value].title} · Trip Scheduler`
    window.scrollTo(0, 0)
  }

  function navigate(name: Page) {
    location.hash = name
    sync()
  }

  function replace(name: Page) {
    history.replaceState(null, '', `#${name}`)
    sync()
  }

  onMounted(() => {
    sync()
    window.addEventListener('hashchange', sync)
  })
  onUnmounted(() => window.removeEventListener('hashchange', sync))

  return { page, navigate, replace }
}
