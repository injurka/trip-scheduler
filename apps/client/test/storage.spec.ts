import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useStorageModule } from '../src/renderer/components/05.modules/account/storage/composables/use-storage'

const rows = Array.from({ length: 49 }, (_, index) => ({
  id: String(index),
  trip: { id: 'a', title: 'Пенанг' },
  originalName: `file${index}.jpg`,
  placement: ['notes', 'documents', 'memories', 'route'][index % 4],
  sizeBytes: index * 1024 * 1024,
  createdAt: new Date(index).toISOString(),
}))
const decrement = vi.fn()
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ decrementStorageUsage: decrement }) }))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('~/plugins/request', () => ({
  useRequestStatus: vi.fn(),
  useRequestError: vi.fn(),
  useRequest: ({ key, onSuccess, onError }: { key: string, onSuccess: (files: typeof rows) => void, onError: () => void }) =>
    key === 'storage:delete-file:1' ? onError() : onSuccess(rows),
}))

async function setup(query: string) {
  const app = createApp({})
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: {} }] })
  app.use(router)
  await router.push(`/?${query}`)
  const storage = app.runWithContext(useStorageModule)
  await storage.fetchFiles()
  await flushPromises()

  return storage
}

describe('storage', () => {
  it('includes all sections and searches trip names with size limits', async () => {
    const storage = await setup('search=пенанг&sizeMax=1')
    expect(storage.sections.value).toHaveLength(4)
    expect(storage.storageByPlacement.value.datasets[0].data.reduce((a, b) => a + b)).toBe(storage.totalStorageUsed.value)
    expect(storage.paginatedFiles.value.map(file => file.id)).toEqual(['1', '0'])
    storage.filters.placement = 'documents'
    await flushPromises()
    expect(storage.paginatedFiles.value.map(file => file.id)).toEqual(['1'])
  })

  it('returns to page one after changing the page size', async () => {
    const storage = await setup('page=3')
    expect(storage.paginatedFiles.value).toHaveLength(1)
    storage.itemsPerPage.value = 48
    await flushPromises()
    expect(storage.currentPage.value).toBe(1)
    expect(storage.paginatedFiles.value).toHaveLength(48)
  })

  it('clamps pages on load and after deletion and keeps failed deletions', async () => {
    const storage = await setup('page=99&limit=0&sortKey=sizeBytes&sortOrder=asc')
    expect(storage.currentPage.value).toBe(3)
    await storage.deleteFile('48')
    await flushPromises()
    expect(storage.currentPage.value).toBe(2)
    await storage.deleteFile('1')
    expect(storage.files.value).toHaveLength(48)
    expect(decrement).toHaveBeenCalledTimes(1)
  })
})
