import type { Ref } from 'vue'
import type { Preferences } from '~/03.domain/preferences'
import { onScopeDispose, shallowRef, watch } from 'vue'

interface Table {
  id: string
  label: string
  headers: string[]
  element: HTMLTableElement
}

export function useTables(root: Ref<HTMLElement | null>, kind: () => string, prefs: Preferences) {
  const tables = shallowRef<Table[]>([])
  let observer: MutationObserver | undefined

  function apply() {
    for (const { id, element } of tables.value) {
      const hidden = prefs.hidden[id] ?? []
      for (const row of element.rows) {
        for (const cell of row.cells)
          cell.classList.toggle('hidden-column', hidden.includes(cell.cellIndex))
      }
    }
  }

  function discover() {
    tables.value = Array.from(root.value?.querySelectorAll('table') ?? []).map((element, index) => {
      const cells = Array.from(element.tHead?.rows[0]?.cells ?? [])
      const labels = cells.map(cell => cell.textContent.trim())
      const heading = element.closest('.card')?.querySelector('h2')?.textContent?.trim() || labels[0]
      // Keep preferences across pages even when an empty column is omitted from controls and CSV.
      const signature = Array.from(labels.join('|')).reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0)
      const headers = labels.map((label, i) => cells[i].hidden ? '' : label)
      return { id: `${kind()}-${index}-${signature}`, label: heading || `Таблица ${index + 1}`, headers, element }
    })
    apply()
  }

  watch(root, (value) => {
    observer?.disconnect()
    discover()
    if (value) {
      observer = new MutationObserver((changes) => {
        const headerChanged = changes.some(change => change.target instanceof Element && change.target.closest('thead'))
        if (headerChanged || changes.some(change => [...change.addedNodes, ...change.removedNodes].some(node =>
          node instanceof Element && (node.matches('table, thead, th') || node.querySelector('table, thead, th'))))) {
          discover()
        }
        else if (changes.some(change => change.target instanceof Element && change.target.closest('table'))) {
          apply()
        }
      })
      observer.observe(value, { childList: true, subtree: true, attributeFilter: ['hidden'] })
    }
  }, { flush: 'post', immediate: true })
  watch(() => prefs.hidden, apply, { deep: true })
  onScopeDispose(() => observer?.disconnect())
  return tables
}
