import type { Ref } from 'vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'

export function useNoteNavigation(files: Ref<readonly { id: string }[]>) {
  const route = useRoute()
  const router = useRouter()
  const folderId = computed(() => typeof route.query.folder === 'string' ? route.query.folder : null)
  const activeNoteId = computed(() => {
    const id = route.hash.startsWith('#note-') ? route.hash.slice(6) : ''

    return id && files.value.some(file => file.id === id) ? id : null
  })

  function location(id: string) {
    return { path: route.path, query: route.query, hash: id ? `#note-${id}` : '' }
  }

  async function navigateToNote(id: string) {
    // The command palette closes in the same tick as its select event.
    await waitForDialogHistory()

    if (activeNoteId.value !== id && files.value.some(file => file.id === id))
      await router.push(location(id))
  }

  function browseFolder(id: string | null) {
    return router.push({ ...location(''), query: { ...route.query, folder: id ?? undefined } })
  }

  return {
    activeNoteId,
    folderId,
    browseFolder,
    navigateToNote,
    noteHref: (id: string) => router.resolve(location(id)).href,
    clearNote: () => router.replace(location('')),
  }
}
