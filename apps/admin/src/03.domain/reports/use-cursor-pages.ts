import { computed, ref } from 'vue'

// A shared link identifies the first visible batch, not its absolute page number.
export function useCursorPages() {
  const anchor = ref<number>()
  const cursors = ref<number[]>([])
  const cursor = computed(() => cursors.value.at(-1) ?? anchor.value)
  const fromLink = computed(() => anchor.value !== undefined)
  const page = computed(() => cursors.value.length + 1)

  function reset(start?: number) {
    anchor.value = start
    cursors.value = []
  }

  function next(id: number) {
    cursors.value.push(id)
  }

  function previous() {
    cursors.value.pop()
  }

  return { cursor, fromLink, page, reset, next, previous }
}
