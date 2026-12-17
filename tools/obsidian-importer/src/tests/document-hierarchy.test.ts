import type { ImportDocument, Transport } from '../lib/transport'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, spyOn, test } from 'bun:test'
import { ApiClient } from '../lib/api-client'
import { findExistingDocument, getPrivateDocumentPaths, prepareDocumentFolders, resolveDocumentFolderId } from '../lib/document-import'
import { buildImageIndex } from '../lib/image-indexer'
import { resolveImageFromIndex } from '../lib/image-uploader'
import { importTripFolderCore } from '../lib/import-trip'
import { mergeDocumentFolders, readDocumentFolders } from '../lib/section-content'
import { parseObsidianDocuments } from '../parsers/document'

test('nested document tree preserves full path, inherited access and stable IDs', () => {
  const root = mkdtempSync(join(tmpdir(), 'nested-docs-'))
  try {
    const scope = join(root, '00 - Файлы и документы', 'PrivateDocument')
    const entries = ['Отели/Сингапур/Ваучеры', 'Отели/Пенанг/Ваучеры', 'Отели/Пенанг/Ваучеры/public', 'Отели/Пенанг/Пустая']
    for (const entry of entries)
      mkdirSync(join(scope, entry), { recursive: true })
    for (const entry of entries.slice(0, 3))
      writeFileSync(join(scope, entry, 'details.pdf'), '%PDF-test')
    writeFileSync(join(scope, entries[0]!, '.hidden'), 'ignore')
    const { documents, documentsContent: { folders } } = parseObsidianDocuments(root)
    expect(folders).toHaveLength(6)
    expect(documents).toHaveLength(3)
    const [singapore, penang] = ['Сингапур', 'Пенанг'].map(name => folders.find(f => f.name === name)!)
    const vouchers = folders.filter(f => f.name === 'Ваучеры')
    expect(vouchers).toHaveLength(2)
    expect(vouchers.map(f => f.parentId).sort()).toEqual([singapore.id, penang.id].sort())
    expect(vouchers[0]!.id).not.toBe(vouchers[1]!.id)
    expect(documents.filter(d => d.access === 'private')).toHaveLength(2)
    expect(documents.filter(d => d.access === 'public')).toHaveLength(1)
    expect(documents.every(d => d.category === 'lodging')).toBeTrue()
    for (const doc of documents) {
      expect(doc.folderId).toBe(vouchers.find(f => f.parentId === (doc.folderPath[1] === 'Сингапур' ? singapore.id : penang.id))!.id)
    }
    expect(parseObsidianDocuments(scope).documentsContent.folders).toEqual(folders)
  }
  finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('merging remaps parents and reuses only folders in the correct branch', () => {
  const existing = [{ id: 'remote-root', name: 'Отели', color: 'green' }, { id: 'remote-a', name: 'Ваучеры', parentId: 'remote-root' }]
  const incoming = [{ id: 'b', name: 'Ваучеры', parentId: 'a' }, { id: 'a', name: 'Пенанг', parentId: 'root' }, { id: 'root', name: 'Отели', parentId: null }]
  const { folders, idMap } = mergeDocumentFolders(existing, incoming)
  expect(folders).toHaveLength(4)
  expect(idMap.get('root')).toBe('remote-root')
  expect(folders.find(f => f.id === 'a')?.parentId).toBe('remote-root')
  expect(folders.find(f => f.id === 'b')?.parentId).toBe('a')
  expect(folders[0]?.color).toBe('green')
  expect(mergeDocumentFolders(folders, incoming).folders).toEqual(folders)
  expect(() => mergeDocumentFolders([], [{ id: 'a', name: 'A', parentId: 'missing' }])).toThrow()
})

test('documents-only preparation persists tree and repeated uploads identify full location', async () => {
  const incoming = [{ id: 'root', name: 'Отели' }, { id: 'a', name: 'A', parentId: 'root' }, { id: 'b', name: 'B', parentId: 'root' }]
  let content: unknown = { folders: [{ id: 'remote-root', name: 'Отели' }] }
  let writes = 0
  const transport = {
    getTripDetails: async () => ({ sections: [{ id: 'sec', type: 'documents', content }] }),
    updateTripSection: async (_id: string, value: { content?: unknown }) => {
      content = value.content
      writes++
    },
  } as unknown as Transport
  const map = await prepareDocumentFolders(transport, 'trip', incoming)
  expect(readDocumentFolders(content)).toHaveLength(3)
  expect(map.get('root')).toBe('remote-root')
  await prepareDocumentFolders(transport, 'trip', incoming)
  expect(writes).toBe(1)
  const doc = { title: 'details', fileName: 'details.pdf', filePath: '/A/details.pdf', folderName: 'A', folderPath: ['Отели', 'A'], folderId: 'a', category: 'lodging' as const, access: 'private' as const, sizeBytes: 10 }
  const other = { ...doc, folderName: 'B', folderId: 'b', folderPath: ['Отели', 'B'] }
  function remote(id: string, folderId: string): ImportDocument {
    return { id, tripId: 'trip', url: id, originalName: doc.fileName, sizeBytes: 10, metadata: { folderId, access: 'private' } }
  }
  const id = resolveDocumentFolderId(doc, map)
  expect(id).toBe('a')
  expect(findExistingDocument(doc, id, [doc, other], [remote('second', 'b'), remote('first', 'a')])?.id).toBe('first')
  expect(findExistingDocument(doc, id, [doc], [remote('legacy', 'remote-root')])?.id).toBe('legacy')
  expect(findExistingDocument(doc, id, [doc, other], [remote('legacy', 'remote-root')])).toBeUndefined()
  expect(findExistingDocument({ ...doc, access: 'public' }, id, [{ ...doc, access: 'public' }], [remote('private', 'a')])).toBeUndefined()
  expect(() => findExistingDocument(doc, id, [doc, { ...doc, filePath: '/duplicate/details.pdf' }], [])).toThrow('Несколько исходных документов')
  expect(() => resolveDocumentFolderId(doc, new Map())).toThrow()
})

test('document list failures must never be treated as an empty collection', async () => {
  const fetchMock = spyOn(globalThis, 'fetch')
  const client = new ApiClient('https://example.test')
  try {
    fetchMock.mockResolvedValueOnce(Response.json({ result: { data: [] } }))
    expect(await client.listDocuments('trip')).toEqual([])
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'Forbidden' }, { status: 403 }))
    await expect(client.listDocuments('trip')).rejects.toThrow('Forbidden')
    fetchMock.mockResolvedValueOnce(Response.json({ result: {} }))
    await expect(client.listDocuments('trip')).rejects.toThrow('некорректный список')
  }
  finally {
    fetchMock.mockRestore()
  }
})

test('private document images are not resolved as ordinary gallery or booking photos', () => {
  const root = mkdtempSync(join(tmpdir(), 'trip-doc-photos-'))
  try {
    const mediaRoot = join(root, '00 - Файлы и документы')
    const privateFolder = join(mediaRoot, 'PrivateDocument', 'Отели')
    mkdirSync(privateFolder, { recursive: true })
    const privatePath = join(privateFolder, 'voucher.png')
    writeFileSync(privatePath, 'private')
    const publicPath = join(mediaRoot, 'hotel.png')
    writeFileSync(publicPath, 'public')
    const { documents } = parseObsidianDocuments(root)
    const privatePaths = getPrivateDocumentPaths(documents)
    const index = buildImageIndex(root, privatePaths)
    expect(resolveImageFromIndex('voucher.png', index)).toBeUndefined()
    expect(resolveImageFromIndex('00 - Файлы и документы/PrivateDocument/Отели/voucher.png', index)).toBeUndefined()
    expect(resolveImageFromIndex('hotel.png', index)).toBe(publicPath)
    expect(() => getPrivateDocumentPaths(documents, privatePath)).toThrow('Личный документ')
  }
  finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('programmatic import uploads nested documents and migrates legacy flat files without duplicates', async () => {
  const root = mkdtempSync(join(tmpdir(), 'nested-doc-import-'))
  try {
    writeFileSync(join(root, 'Trip.md'), '# Trip\n\n## Краткое описание\n\nDocument hierarchy test.')
    const scope = join(root, '00 - Файлы и документы', 'PrivateDocument', 'Отели')
    for (const dir of ['A/Ваучеры', 'B/Ваучеры']) {
      mkdirSync(join(scope, dir), { recursive: true })
      writeFileSync(join(scope, dir, 'details.pdf'), '%PDF-test')
    }
    writeFileSync(join(scope, 'A', 'legacy.pdf'), '%PDF-test')
    let content: unknown = { folders: [{ id: 'remote-root', name: 'Отели' }] }
    const records: ImportDocument[] = [{ id: 'legacy', tripId: 'trip', originalName: 'legacy.pdf', url: 'legacy-url', sizeBytes: 9, metadata: { folderId: 'remote-root', access: 'private' } }]
    let uploads = 0
    const transport = {
      createTrip: async () => ({ id: 'trip', title: 'Trip' }),
      getTripDetails: async () => ({ sections: [{ id: 'sec', type: 'documents', content }] }),
      updateTripSection: async (_id: string, value: { content?: unknown }) => { content = value.content },
      listDocuments: async () => records,
      updateDocumentMeta: async (id: string, metadata: ImportDocument['metadata']) => { records.find(item => item.id === id)!.metadata = metadata },
      uploadImage: async (_tripId: string, filePath: string, placement: string, metadata: ImportDocument['metadata']) => {
        expect(placement).toBe('documents')
        expect(readDocumentFolders(content).some(folder => folder.id === metadata?.folderId)).toBeTrue()
        const id = `upload-${++uploads}`
        records.push({ id, tripId: 'trip', originalName: basename(filePath), url: id, sizeBytes: 9, metadata })
        return id
      },
    } as unknown as Transport
    const options = { importTripMeta: false, importDays: false, importActivities: false, importNotes: false, importSections: false, uploadImages: false, useLlm: false, geocode: false, startDate: '2027-01-01' }
    await importTripFolderCore(root, transport, options)
    expect(uploads).toBe(2)
    expect(records).toHaveLength(3)
    expect(records[0]!.metadata?.folderId).not.toBe('remote-root')
    expect(records[1]!.metadata?.folderId).not.toBe(records[2]!.metadata?.folderId)
    expect(records.every(item => item.metadata?.access === 'private')).toBeTrue()
    await importTripFolderCore(root, transport, options)
    expect(uploads).toBe(2)
  }
  finally {
    rmSync(root, { force: true, recursive: true })
  }
})
