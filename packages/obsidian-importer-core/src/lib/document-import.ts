import type { DocumentFolderInfo, ParsedDocumentFile } from '../types/documents'
import type { ImportDocument, Transport } from './transport'
import { resolve } from '#platform'
import { DEFAULT_TRIP_SECTIONS } from '../config/constants'
import { mergeDocumentFolders, readDocumentFolders } from './section-content'
import { isRecord } from './value-guards'

/** Documents-only imports must persist the tree too, before any file upload. */
export async function prepareDocumentFolders(transport: Transport, tripId: string, incoming: DocumentFolderInfo[]) {
  const details = await transport.getTripDetails(tripId)
  if (!Array.isArray(details?.sections))
    throw new Error('Не удалось получить разделы путешествия для импорта документов')
  const section = details.sections.find(item => item.type === 'documents')
  const existing = readDocumentFolders(section?.content)
  const { folders, idMap } = mergeDocumentFolders(existing, incoming)
  if (section) {
    if (folders.length !== existing.length)
      await transport.updateTripSection(section.id, { content: { ...(isRecord(section.content) ? section.content : {}), folders } })
  }
  else {
    const defaults = DEFAULT_TRIP_SECTIONS.find(item => item.type === 'documents')!
    await transport.createTripSection({ tripId, ...defaults, content: { folders } })
  }
  return idMap
}

export function resolveDocumentFolderId(doc: ParsedDocumentFile, idMap: Map<string, string>): string | null {
  if (!doc.folderId)
    return null
  const actual = idMap.get(doc.folderId)
  if (!actual)
    throw new Error(`Папка не сохранена: ${doc.folderPath.join(' / ')}`)
  return actual
}

/**
 * Exact location + access first. Only migrate old flat uploads by basename
 * when that basename is unambiguous in both the vault and the remote trip.
 */
export function findExistingDocument(doc: ParsedDocumentFile, folderId: string | null, incoming: ParsedDocumentFile[], existing: ImportDocument[]): ImportDocument | undefined {
  if (incoming.filter(item => item.fileName === doc.fileName && item.folderId === doc.folderId && item.access === doc.access).length > 1)
    throw new Error(`Несколько исходных документов с одинаковым путём: ${doc.folderPath.join(' / ')} / ${doc.fileName}`)
  const sameName = existing.filter(item => item.originalName === doc.fileName)
  const exact = sameName.filter(item => (item.metadata?.folderId ?? null) === folderId && item.metadata?.access === doc.access)
  if (exact.length === 1)
    return exact[0]
  if (exact.length > 1)
    throw new Error(`Несколько загруженных документов с одинаковым путём: ${doc.fileName}`)
  // Never publish an existing private file solely because a new public file
  // happens to share its basename. Upload the explicitly public source instead.
  if (sameName.length === 1 && incoming.filter(item => item.fileName === doc.fileName).length === 1 && (doc.access === 'private' || sameName[0]?.metadata?.access === 'public'))
    return sameName[0]
  return undefined
}

export function getPrivateDocumentPaths(documents: ParsedDocumentFile[] = [], coverImagePath?: string): Set<string> {
  const paths = new Set(documents.filter(doc => doc.access === 'private').map(doc => resolve(doc.filePath)))
  if (coverImagePath && paths.has(resolve(coverImagePath)))
    throw new Error('Личный документ нельзя использовать как обложку путешествия')
  return paths
}
