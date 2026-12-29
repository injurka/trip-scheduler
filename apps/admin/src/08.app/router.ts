import type { InjectionKey } from 'vue'
import type { Page } from '~/06.layouts/navigation'
import { inject, onMounted, onScopeDispose, onUnmounted, provide, ref } from 'vue'
import { pages } from '~/06.layouts/navigation'

export function resolvePage(hash: string): Page {
  const name = hash.slice(1).split('?')[0]
  return Object.hasOwn(pages, name) ? name as Page : 'overview'
}

const traversal: InjectionKey<Set<() => void>> = Symbol('history-traversal')

export function onTraversal(restore: () => void) {
  const handlers = inject(traversal)!
  handlers.add(restore)
  onScopeDispose(() => handlers.delete(restore))
}

export function useRouter() {
  const handlers = new Set<() => void>()
  provide(traversal, handlers)
  function traverse() {
    // Change the route and restore its filters in one Vue update.
    sync()
    for (const restore of handlers)
      restore()
  }
  const page = ref(resolvePage(location.hash))

  function sync() {
    page.value = resolvePage(location.hash)
    document.title = `${pages[page.value].title} · Trip Scheduler`
    window.scrollTo(0, 0)
  }

  function navigate(name: Page) {
    history.pushState({ entry: crypto.randomUUID() }, '', `#${name}`)
    sync()
  }

  function replace(name: Page) {
    history.replaceState(null, '', `#${name}`)
    sync()
  }

  onMounted(() => {
    sync()
    window.addEventListener('popstate', traverse)
  })
  onUnmounted(() => window.removeEventListener('popstate', traverse))

  return { page, navigate, replace }
}
