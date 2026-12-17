import type { DocumentFile, DocumentFolder } from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/models/types'
import { mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import DocumentsSection from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/documents-section.vue'

const width = ref(1080)
const currentFolderId = ref<string | null>('a')
const folders = ref<DocumentFolder[]>([{ id: 'a', name: 'Отели' }, { id: 'b', name: 'Сингапур', parentId: 'a' }])
const file: DocumentFile = {
  id: 'doc',
  folderId: 'a',
  url: '/voucher.pdf',
  title: 'Ваучер',
  originalName: 'voucher.pdf',
  sizeBytes: 100,
  createdAt: '2026-12-17',
  access: 'private',
}
const documents = ref([file])
const isAddingFolder = ref(false)
const openFile = vi.fn()

vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()

  return {
    ...actual,
    useElementSize: () => ({ width, height: ref(800) }),
    useMediaQuery: () => ref(false),
    useDropZone: () => ({ isOverDropZone: ref(false) }),
    useFileDialog: () => ({ open: openFile, onChange: () => {}, reset: () => {} }),
  }
})
vi.mock('~/shared/lib/connectivity', () => ({ useConnectivity: () => ({ isOnline: ref(true) }) }))
vi.mock('~/shared/store/offline.store', () => ({ useOfflineStore: () => ({ savedTrips: {} }) }))
vi.mock('~/shared/lib/url', () => ({ resolveApiUrl: (url: string) => url }))
vi.mock('~/components/01.kit/kit-image-viewer', () => ({ KitImageViewer: { render: () => null }, useImageViewer: () => ({ isOpen: ref(false), currentIndex: ref(0), open: vi.fn() }) }))
vi.mock('~/components/01.kit/kit-drawer', () => ({
  KitDrawer: defineComponent({
    props: { open: Boolean },
    setup(props, { slots }) {
      return () => props.open && h('div', { class: 'test-drawer' }, slots.default?.())
    },
  }),
}))
vi.mock('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/document-edit-dialog.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/document-item.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/document-preview-dialog.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/partials/index.ts', async () => ({
  DocumentsHeader: (await import('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/partials/documents-header.vue')).default,
  DocumentsBulkBar: { render: () => null },
  DocumentsDropzoneOverlay: { render: () => null },
  DocumentsFoldersGrid: { render: () => null },
  DocumentsToolbar: { render: () => null },
  DocumentsViewBar: { render: () => null },
}))
vi.mock('../src/renderer/components/04.features/trip-info/trip-sections/documents-section/composables/use-documents-section', () => ({
  useDocumentsSection: () => ({
    isUploading: ref(false),
    uploadProgress: ref({ current: 0, total: 0 }),
    isFetching: ref(false),
    breadcrumbs: computed(() => [{ id: null, name: 'Все документы' }, ...folders.value.filter(f => f.id === currentFolderId.value)]),
    visibleFolders: computed(() => folders.value.filter(f => (f.parentId ?? null) === currentFolderId.value)),
    filteredDocuments: computed(() => documents.value.filter(d => d.folderId === currentFolderId.value)),
    folderStats: ref(new Map()),
    totalStats: ref({ count: 1, sizeBytes: 100, favoritesCount: 0 }),
    searchQuery: ref(''),
    selectedCategory: ref('all'),
    onlyFavorites: ref(false),
    sortOption: ref('date_desc'),
    viewMode: ref('grid'),
    sortOptions: ref([]),
    categoryCounts: ref(new Map()),
    selectedDocIds: ref(new Set()),
    isSelectionMode: ref(false),
    addFolder: vi.fn(),
    deleteFolder: vi.fn(),
    renameFolder: vi.fn(),
    updateFolder: vi.fn(),
    uploadFiles: vi.fn(),
    deleteDocument: vi.fn(),
    updateDocument: vi.fn(),
    toggleFavorite: vi.fn(),
    moveDocument: vi.fn(),
    toggleDocSelection: vi.fn(),
    selectAll: vi.fn(),
    clearSelection: vi.fn(),
    exitSelectionMode: vi.fn(),
    deleteSelectedDocs: vi.fn(),
    moveSelectedDocs: vi.fn(),
    setCurrentFolder: (id: string | null) => { currentFolderId.value = id },
    currentFolderId,
    currentFolder: computed(() => folders.value.find(f => f.id === currentFolderId.value)),
    folders,
    documents,
    isAddingFolder,
    resetFilters: vi.fn(),
  }),
}))

beforeEach(() => {
  width.value = 1080
  currentFolderId.value = 'a'
  isAddingFolder.value = false
  localStorage.clear()
  openFile.mockClear()
})
function render() {
  return mount(DocumentsSection, {
    props: { section: { id: 'layout', tripId: 'trip', type: 'documents', content: { folders: folders.value } }, readonly: false },
    global: { stubs: { DialogTitle: true } },
  })
}

it('switches between a desktop sidebar and a single compact drawer based on the section width', async () => {
  const wrapper = render()
  expect(wrapper.find('.documents-sidebar').exists()).toBe(true)
  expect(wrapper.findAll('.documents-tree')).toHaveLength(1)
  await wrapper.get('.explorer-btn').trigger('click')
  expect(wrapper.find('.documents-sidebar').exists()).toBe(false)
  expect(wrapper.get('.documents-workspace').classes()).not.toContain('has-sidebar')
  await wrapper.get('.explorer-btn').trigger('click')
  expect(wrapper.find('.documents-sidebar').exists()).toBe(true)

  for (const compactWidth of [839, 768, 390, 320]) {
    width.value = compactWidth
    await nextTick()
    expect(wrapper.find('.documents-sidebar').exists()).toBe(false)
    expect(wrapper.get('.section-header').classes()).toContain('is-compact')
  }

  await wrapper.get('.explorer-btn').trigger('click')
  expect(wrapper.find('.test-drawer').exists()).toBe(true)
  expect(wrapper.findAll('.documents-tree')).toHaveLength(1)
  await wrapper.get('.test-drawer .tree-file').trigger('click')
  expect(wrapper.find('.test-drawer').exists()).toBe(false)
  expect(wrapper.find('.document-reader').exists()).toBe(true)
  await wrapper.get('[aria-label="Вернуться к папке"]').trigger('click')
  expect(wrapper.find('.document-reader').exists()).toBe(false)
  await wrapper.get('.explorer-btn').trigger('click')
  width.value = 840
  await nextTick()
  expect(wrapper.find('.test-drawer').exists()).toBe(false)
  expect(wrapper.find('.documents-sidebar').exists()).toBe(true)
  expect(wrapper.findAll('.documents-tree')).toHaveLength(1)
  wrapper.unmount()
})

it('closes the inline viewer when navigating via the breadcrumb or browser folder state', async () => {
  const wrapper = render()
  await wrapper.get('.documents-sidebar .tree-file').trigger('click')
  expect(wrapper.find('.document-reader').exists()).toBe(true)
  await wrapper.get('.root-crumb').trigger('click')
  expect(currentFolderId.value).toBeNull()
  expect(wrapper.find('.document-reader').exists()).toBe(false)
  currentFolderId.value = 'a'
  await nextTick()
  await wrapper.get('.tree-file').trigger('click')
  currentFolderId.value = 'b'
  await nextTick()
  expect(wrapper.find('.document-reader').exists()).toBe(false)
  currentFolderId.value = 'a'
  await nextTick()
  await wrapper.get('.tree-file').trigger('click')
  await wrapper.get('.folder-action').trigger('click')
  expect(wrapper.find('.document-reader').exists()).toBe(false)
  expect(isAddingFolder.value).toBe(true)
  wrapper.unmount()
})
