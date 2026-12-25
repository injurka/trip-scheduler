import type { DefineComponent } from 'vue'
import type { DocumentFile, DocumentFolder } from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/models/types'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { KitDropdown } from '../src/renderer/components/01.kit/kit-dropdown'
import { useDocumentFolders } from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/composables/use-document-folders'
import Header from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/partials/documents-header.vue'
import Tree from '../src/renderer/components/04.features/trip-info/trip-sections/documents-section/ui/partials/documents-tree.vue'

const error = vi.hoisted(() => vi.fn())
vi.mock('~/shared/composables/use-confirm', () => ({ useConfirm: () => async () => true }))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: () => ({ error }) }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))
const folders: DocumentFolder[] = [{ id: 'a', name: 'Азия' }, { id: 'b', name: 'Тайвань', parentId: 'a' }, { id: 'c', name: 'Билеты', parentId: 'b' }]
const file: DocumentFile = {
  id: 'doc',
  folderId: 'b',
  title: 'Билет.pdf',
  originalName: 'ticket.pdf',
  url: '/a.pdf',
  sizeBytes: 100,
  createdAt: '2026-11-11',
  access: 'private',
}
beforeEach(() => {
  error.mockClear()
  localStorage.clear()
})
async function setup(readonly = false, fail = false) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] })
  await router.push('/?folder=b')
  await router.isReady()
  const docs = ref<DocumentFile[]>([{ ...file }])
  const update = vi.fn(async (doc: DocumentFile) => {
    if (!fail)
      docs.value = [doc]
  })
  const emit = vi.fn()
  let api!: ReturnType<typeof useDocumentFolders>
  const wrapper = mount(defineComponent({
    setup() {
      api = useDocumentFolders(
        { section: { id: 's', tripId: 't', type: 'documents', content: { folders } }, readonly },
        emit,
        docs,
        ref(''),
        ref('all'),
        ref(false),
        update,
      )

      return () => h('div')
    },
  }), { global: { plugins: [router] } })

  return {
    api,
    docs,
    wrapper,
    emit,
    update,
  }
}
it('creates nested folders and gives complete breadcrumbs', async () => {
  const { api, wrapper, emit } = await setup()
  expect(api.breadcrumbs.value.map(f => f.name)).toEqual(['Все документы', 'Азия', 'Тайвань'])
  expect(api.visibleFolders.value.map(f => f.id)).toEqual(['c'])
  await api.addFolder('Отели')
  expect(api.folders.value.at(-1)?.parentId).toBe('b')
  expect(emit).toHaveBeenCalled()
  wrapper.unmount()
})
it('rejects cycles and blocks all folder edits in readonly mode', async () => {
  const editable = await setup()
  editable.api.updateFolder({ ...folders[0], parentId: 'c' })
  expect(error).toHaveBeenCalled()
  expect(editable.api.folders.value[0].parentId).toBeUndefined()
  editable.wrapper.unmount()
  const locked = await setup(true)
  await locked.api.addFolder('No')
  locked.api.renameFolder(folders[1], 'No')
  await locked.api.deleteFolder('b')
  expect(locked.emit).not.toHaveBeenCalled()
  locked.wrapper.unmount()
})
it('deleting a folder preserves children and files at its parent', async () => {
  const { api, docs, wrapper } = await setup()
  await api.deleteFolder('b')
  expect(docs.value[0].folderId).toBe('a')
  expect(api.folders.value.find(f => f.id === 'c')?.parentId).toBe('a')
  expect(api.currentFolderId.value).toBe('a')
  wrapper.unmount()
})
it('keeps the folder if a document move fails', async () => {
  const { api, wrapper, emit } = await setup(false, true)
  await api.deleteFolder('b')
  expect(api.folders.value.some(f => f.id === 'b')).toBe(true)
  expect(emit).not.toHaveBeenCalled()
  wrapper.unmount()
})
it('opens ancestors, searches nested files and keeps selection accessible', async () => {
  const wrapper = mount(Tree, {
    props: {
      folders,
      documents: [file],
      currentFolderId: 'b',
      selectedDocumentId: 'doc',
      readonly: false,
      storageKey: 's',
    },
  })
  expect(wrapper.text()).toContain('Билет.pdf')
  expect(wrapper.find('[aria-current="true"]').text()).toContain('Билет.pdf')
  await wrapper.get('input[type=search]').setValue('Билет.pdf')
  expect(wrapper.text()).toContain('Азия')
  await wrapper.findAll('button').find(b => b.text().includes('Билет.pdf'))!.trigger('click')
  expect(wrapper.emitted('selectDocument')?.[0]).toEqual([file])
  await flushPromises()
  wrapper.unmount()
})

it('keeps long deep names in single tree entries, hides empty expand controls and searches original file names', async () => {
  const deepFolders = Array.from({ length: 10 }, (_, i) => ({ id: `folder-${i}`, parentId: i ? `folder-${i - 1}` : null, name: `Очень длинное название папки ${i}` }))
  const wrapper = mount(Tree, {
    props: {
      folders: deepFolders,
      documents: [{ ...file, folderId: 'folder-8' }],
      currentFolderId: 'folder-9',
      readonly: true,
      storageKey: 'deep',
    },
  })
  const deepest = wrapper.get('.tree-row:last-child .tree-entry')
  expect(deepest.attributes('data-kit-tooltip')).toBeDefined()
  expect(deepest.attributes('aria-label')).toBe('Билет.pdf')
  expect(wrapper.findAll('.tree-row').every(row => Number((row.element as HTMLElement).style.getPropertyValue('--tree-depth')) <= 6)).toBe(true)
  const emptyFolder = wrapper.findAll('.tree-row').find(row => row.text() === deepFolders[9].name)!
  expect(emptyFolder.find('.tree-expand').exists()).toBe(false)
  await wrapper.get('input[type=search]').setValue('ticket.pdf')
  expect(wrapper.text()).toContain('Билет.pdf')
  expect(wrapper.text()).not.toContain(deepFolders[9].name)
  await wrapper.get('[aria-label="Очистить поиск"]').trigger('click')
  expect((wrapper.get('input[type=search]').element as HTMLInputElement).value).toBe('')
  expect(wrapper.find('[aria-label="Настроить текущую папку"]').exists()).toBe(false)
  wrapper.unmount()
})

it('allows creating, renaming and moving folders from compact contextual controls', async () => {
  const wrapper = mount(Tree, {
    props: {
      folders,
      documents: [file],
      currentFolderId: 'b',
      readonly: false,
      storageKey: 'edit',
      compact: true,
    },
  })
  await wrapper.get('[aria-label="Создать папку в текущей папке"]').trigger('click')
  await wrapper.get('[aria-label="Название новой папки"]').setValue('Ваучеры')
  await wrapper.get('form').trigger('submit')
  expect(wrapper.emitted('createFolder')).toEqual([['Ваучеры']])
  expect(wrapper.find('.tree-editor').exists()).toBe(false)
  await wrapper.get('[aria-label="Настроить текущую папку"]').trigger('click')
  expect(wrapper.find('select option[value="c"]').exists()).toBe(false)
  await wrapper.get('form input').setValue('Малайзия')
  await wrapper.get('form select').setValue('')
  await wrapper.get('form').trigger('submit')
  expect(wrapper.emitted('updateFolder')).toEqual([[{ ...folders[1], name: 'Малайзия', parentId: null }]])
  await wrapper.get('[aria-label="Настроить текущую папку"]').trigger('click')
  await wrapper.get('[aria-label="Удалить папку"]').trigger('click')
  expect(wrapper.emitted('deleteFolder')).toEqual([['b']])
  await wrapper.setProps({ currentFolderId: 'c' })
  expect(wrapper.find('.tree-editor').exists()).toBe(false)
  wrapper.unmount()
})

const breadcrumbs = [{ id: null, name: 'Все документы' }, ...folders, { id: 'd', name: 'Очень длинное название папки с документами отеля' }]
function renderHeader(compact: boolean, readonly = false) {
  return mount(Header, {
    props: {
      breadcrumbs,
      totalStats: { count: 8, sizeBytes: 120000, favoritesCount: 0 },
      isSelectionMode: false,
      hasDocuments: true,
      canAddFolder: true,
      readonly,
      isUploading: false,
      uploadProgress: { current: 0, total: 0 },
      compact,
      explorerOpen: false,
    },
  })
}
it('keeps only the root, nearest parent and current title visible on desktop with access to intermediate folders', async () => {
  const wrapper = renderHeader(false)
  expect(wrapper.findAll('.breadcrumbs > .crumb').length).toBe(4)
  expect(wrapper.get('.current-crumb').attributes('data-kit-tooltip')).toBe(breadcrumbs.map(crumb => crumb.name).join(' / '))
  expect(wrapper.getComponent(KitDropdown as unknown as DefineComponent<{ items: { label: string }[] }>).props('items').map(item => item.label)).toEqual(['Азия', 'Тайвань'])
  await wrapper.get('.parent-crumb').trigger('click')
  expect(wrapper.emitted('selectCrumb')).toEqual([['c']])
  await wrapper.get('.explorer-btn').trigger('click')
  expect(wrapper.emitted('toggleExplorer')).toHaveLength(1)
  await wrapper.get('.folder-action').trigger('click')
  expect(wrapper.emitted('addFolder')).toHaveLength(1)
  wrapper.unmount()
})
it('uses one truncated current path with every ancestor in the compact menu and accessible icon actions', async () => {
  const wrapper = renderHeader(true)
  expect(wrapper.get('.section-header').classes()).toContain('is-compact')
  expect(wrapper.find('.parent-crumb').exists()).toBe(false)
  const menu = wrapper.getComponent(KitDropdown as unknown as DefineComponent<{ items: { label: string }[] }>)
  expect(menu.props('items').map(item => item.label)).toEqual(['Все документы', 'Азия', 'Тайвань', 'Билеты'])
  menu.vm.$emit('update:modelValue', '')
  expect(wrapper.emitted('selectCrumb')).toEqual([[null]])
  expect(wrapper.get('.upload-action').attributes('aria-label')).toBe('Загрузить файлы')
  await wrapper.get('.upload-action').trigger('click')
  expect(wrapper.emitted('openUpload')).toHaveLength(1)
  await wrapper.setProps({ isUploading: true, uploadProgress: { current: 2, total: 6 }, isSelectionMode: true })
  expect(wrapper.get('.upload-action').attributes('disabled')).toBeDefined()
  expect(wrapper.get('.upload-action').attributes('aria-label')).toBe('Загрузка 2/6')
  expect(wrapper.get('.mode-btn').attributes('aria-pressed')).toBe('true')
  await wrapper.setProps({ readonly: true })
  expect(wrapper.find('.header-right').exists()).toBe(false)
  expect(wrapper.find('.explorer-btn').exists()).toBe(true)
  wrapper.unmount()
})
