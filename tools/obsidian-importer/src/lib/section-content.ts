import type { BookingSectionContent, ChecklistSectionContent, DocumentsSectionContent, FinancesSectionContent } from '../types'
import type { DocumentFolderInfo } from '../types/documents'
import { isRecord } from './value-guards'

export type ImportSectionContent = Partial<BookingSectionContent & ChecklistSectionContent & DocumentsSectionContent & FinancesSectionContent>

export function readDocumentFolders(content: unknown): DocumentFolderInfo[] {
  if (!isRecord(content) || !Array.isArray(content.folders))
    return []
  return content.folders.filter((folder): folder is DocumentFolderInfo =>
    isRecord(folder) && typeof folder.id === 'string' && typeof folder.name === 'string')
}

/**
 * Merge by (parent, name), not by globally unique names. Remap local IDs to
 * existing server IDs so a manually created root can be reused by its children.
 */
export function mergeDocumentFolders(existing: DocumentFolderInfo[], incoming: DocumentFolderInfo[]) {
  const folders = [...existing]
  const idMap = new Map<string, string>()
  const pending = new Map(incoming.map(folder => [folder.id, folder]))
  while (pending.size) {
    let progressed = false
    for (const [id, folder] of pending) {
      if (folder.parentId && !idMap.has(folder.parentId))
        continue
      const parentId = folder.parentId ? idMap.get(folder.parentId)! : null
      const match = folders.find(item => (item.parentId ?? null) === parentId && item.name.trim().toLowerCase() === folder.name.trim().toLowerCase())
      if (match) {
        idMap.set(id, match.id)
      }
      else {
        if (folders.some(item => item.id === id))
          throw new Error(`Конфликт идентификатора папки документов: ${folder.name}`)
        folders.push({ ...folder, parentId })
        idMap.set(id, id)
      }
      pending.delete(id)
      progressed = true
    }
    if (!progressed)
      throw new Error('В дереве импортируемых документов отсутствует родитель или есть цикл')
  }
  return { folders, idMap }
}
