import { computed, ref } from 'vue'

export interface CursorSnapshot {
  anchor?: number
  focus?: number
  cursors: number[]
}

// A shared link identifies the first visible batch, not its absolute page number.
export function useCursorPages() {
  const anchor = ref<number>()
  const initialEvent = ref<number>()
  const cursors = ref<number[]>([])
  const cursor = computed(() => cursors.value.at(-1) ?? anchor.value)
  const focus = computed(() => cursor.value === undefined ? initialEvent.value : undefined)
  const fromLink = computed(() => anchor.value !== undefined || initialEvent.value !== undefined)
  const page = computed(() => cursors.value.length + 1)

  function reset(start?: number, event?: number) {
    initialEvent.value = event
    anchor.value = start
    cursors.value = []
  }

  function next(id: number) {
    cursors.value.push(id)
  }

  function previous() {
    cursors.value.pop()
  }

  function snapshot(): CursorSnapshot {
    return { anchor: anchor.value, focus: initialEvent.value, cursors: [...cursors.value] }
  }

  function resume(state: CursorSnapshot) {
    anchor.value = state.anchor
    initialEvent.value = state.focus
    cursors.value = [...state.cursors]
  }

  return { cursor, focus, fromLink, page, reset, next, previous, snapshot, resume }
}
