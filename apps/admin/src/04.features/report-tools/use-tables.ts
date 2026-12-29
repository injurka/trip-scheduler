import type { Ref } from 'vue'
import type { Preferences } from '~/03.domain/preferences'
import { onScopeDispose, shallowRef, watch } from 'vue'

interface Table {
  id: string
  label: string
  headers: string[]
  element: HTMLTableElement
  collapsed: boolean
}

// Older preferences used the DOM position. Recover them once by matching
// the same header list, even if an optional table has appeared above it.
function migrateColumns(prefs: Preferences, kind: string, id: string, labels: string[]) {
  if (prefs.hidden[id])
    return
  const signature = Array.from(labels.join('|')).reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0)
  const legacy = Object.keys(prefs.hidden).find(key => key.startsWith(`${kind}-`) && key.endsWith(`-${signature}`))
  if (legacy)
    prefs.hidden[id] = [...prefs.hidden[legacy]]
}

export function defaultTable(tables: Table[]) {
  return tables.find(table => table.element.hasAttribute('data-table-primary'))
    ?? tables.find(table => !table.collapsed)
    ?? tables[0]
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
      const heading = element.getAttribute('aria-label') || element.closest('.card')?.querySelector('h2')?.textContent?.trim() || labels[0]
      const id = `${kind()}-${element.dataset.tableId || index}`
      migrateColumns(prefs, kind(), id, labels)
      const headers = labels.map((label, i) => cells[i].hidden ? '' : label)
      // The application itself is inert while the export dialog is open.
      const collapsed = !!root.value?.contains(element.closest('[inert]'))
      return { id, label: heading || `Таблица ${index + 1}`, headers, element, collapsed }
    })
    apply()
  }

  watch(root, (value) => {
    observer?.disconnect()
    discover()
    if (value) {
      observer = new MutationObserver((changes) => {
        const headerChanged = changes.some(change => change.type === 'attributes'
          || (change.target instanceof Element ? change.target : change.target.parentElement)?.closest('thead'))
        if (headerChanged || changes.some(change => [...change.addedNodes, ...change.removedNodes].some(node =>
          node instanceof Element && (node.matches('table, thead, th') || node.querySelector('table, thead, th'))))) {
          discover()
        }
        else if (changes.some(change => change.target instanceof Element && change.target.closest('table'))) {
          apply()
        }
      })
      observer.observe(value, { childList: true, characterData: true, subtree: true, attributeFilter: ['hidden', 'data-table-id', 'inert'] })
    }
  }, { flush: 'post', immediate: true })
  watch(() => prefs.hidden, apply, { deep: true })
  onScopeDispose(() => observer?.disconnect())
  return tables
}
