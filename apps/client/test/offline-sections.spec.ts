import type { IDatabaseClient, TripDocumentResponse, TripNote } from '../src/shared/services/api/model/types'
import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useDocumentsSection } from '../src/components/04.features/trip-info/trip-sections/documents-section/composables/use-documents-section'
import { useNotesSection } from '../src/components/04.features/trip-info/trip-sections/notes-section/composables/use-notes-section'
import { setDatabaseService } from '../src/plugins/request/lib/service'
import { setForcedOffline } from '../src/shared/lib/connectivity'
import { useOfflineStore } from '../src/shared/store/offline.store'

const getNotes = vi.fn()
const listDocuments = vi.fn()
const savedNote = { id: 'note', tripId: 'trip', type: 'markdown', content: 'Код домофона' } as TripNote
const savedDoc = { id: 'doc', tripId: 'trip', originalName: 'Билет.pdf', metadata: { folderId: null, access: 'private' } } as TripDocumentResponse

beforeEach(() => {
  localStorage.setItem('auth_user', JSON.stringify({ id: 'alice' }))
  vi.stubGlobal('useToast', () => ({ add: vi.fn(), error: vi.fn() }))
  vi.stubGlobal('useConfirm', () => vi.fn())
  setDatabaseService({ notes: { getByTripId: getNotes }, files: { listDocuments } } as unknown as IDatabaseClient)
})

afterEach(() => {
  setForcedOffline(false)
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  localStorage.clear()
})

async function openSections() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] })
  await router.push('/#note-note')
  const pinia = createPinia()
  const offline = useOfflineStore(pinia)
  offline.savedTrips.trip = {
    id: 'trip',
    downloadedByUserId: 'alice',
    data: { id: 'trip' },
    notes: [savedNote],
    documents: [savedDoc],
  } as OfflineTripEntry
  const tripId = ref('trip')
  let notes!: ReturnType<typeof useNotesSection>
  let docs!: ReturnType<typeof useDocumentsSection>
  const wrapper = mount(defineComponent({
    setup() {
      notes = useNotesSection(tripId, false)
      docs = useDocumentsSection({
        section: { id: 'docs', get tripId() { return tripId.value }, type: 'documents', content: { folders: [] } },
        readonly: false,
      }, vi.fn())

      return () => h('div')
    },
  }), { global: { plugins: [pinia, router] } })

  return { notes, docs, wrapper, tripId }
}

it('opens saved notes and documents read-only while waiting, then accepts server changes and deletions', async () => {
  const noteResult = Promise.withResolvers<TripNote[]>()
  const docResult = Promise.withResolvers<TripDocumentResponse[]>()
  getNotes.mockReturnValue(noteResult.promise)
  listDocuments.mockReturnValue(docResult.promise)
  const { notes, docs, wrapper } = await openSections()
  expect(notes.activeNote.value?.content).toBe('Код домофона')
  expect(docs.documents.value[0].originalName).toBe('Билет.pdf')
  expect(notes.readonly.value).toBe(true)
  expect(docs.readonly.value).toBe(true)
  notes.saveContent('note', 'Изменение')
  expect(notes.activeNote.value?.content).toBe('Код домофона')

  noteResult.resolve([{ ...savedNote, content: 'Новый код' }])
  docResult.resolve([])
  await flushPromises()
  expect(notes.activeNote.value?.content).toBe('Новый код')
  expect(docs.documents.value).toEqual([])
  expect(notes.readonly.value).toBe(false)
  expect(docs.readonly.value).toBe(false)
  expect(savedNote.content).toBe('Код домофона')
  wrapper.unmount()
})

it('does not contact the server offline, refreshes on reconnect and leaves later edits intact', async () => {
  setForcedOffline(true)
  getNotes.mockResolvedValue([{ ...savedNote }])
  listDocuments.mockResolvedValue([{ ...savedDoc }])
  const { notes, docs, wrapper, tripId } = await openSections()
  expect(getNotes).not.toHaveBeenCalled()
  expect(listDocuments).not.toHaveBeenCalled()
  expect(notes.activeNote.value?.id).toBe('note')
  expect(docs.documents.value[0].id).toBe('doc')

  setForcedOffline(false)
  await flushPromises()
  notes.activeNote.value!.content = 'Правка'
  docs.documents.value[0].title = 'Правка'
  setForcedOffline(true)
  await flushPromises()
  setForcedOffline(false)
  await flushPromises()
  expect(getNotes).toHaveBeenCalledOnce()
  expect(listDocuments).toHaveBeenCalledOnce()
  expect(notes.activeNote.value?.content).toBe('Правка')
  expect(docs.documents.value[0].title).toBe('Правка')
  setForcedOffline(true)
  tripId.value = 'other'
  await flushPromises()
  expect(notes.notes.value).toEqual([])
  expect(docs.documents.value).toEqual([])
  wrapper.unmount()
})

it('keeps both saved lists readable if a slow connection fails', async () => {
  getNotes.mockRejectedValue(new TypeError('fetch failed'))
  listDocuments.mockRejectedValue(new TypeError('fetch failed'))
  const { notes, docs, wrapper } = await openSections()
  await flushPromises()
  expect(notes.activeNote.value?.content).toBe('Код домофона')
  expect(docs.documents.value[0].originalName).toBe('Билет.pdf')
  expect(notes.readonly.value).toBe(true)
  expect(docs.readonly.value).toBe(true)
  wrapper.unmount()
})
