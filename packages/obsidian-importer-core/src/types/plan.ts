import type { ActivityPayload, DayMetaInfo } from '.'
import type { GeocodeStats } from '../lib/geocode'
import type { BookingSectionContent } from './booking'
import type { ChecklistSectionContent } from './checklist'
import type { DocumentFolderInfo, ParsedDocumentFile } from './documents'
import type { FinancesSectionContent } from './finances'

export interface ImportPlanModules {
  tripMeta: boolean
  days: boolean
  activities: boolean
  checklists: boolean
  notes: boolean
  sections: boolean
  documents: boolean
}

export interface ImportPlanOptions {
  useLlm: boolean
  llmModel?: string
  geocode: boolean
  uploadImages: boolean
}

export interface ImportPlanTrip {
  title: string
  shareSlug?: string
  description: string
  descriptionShort: string
  cities: string[]
  tags: string[]
  startDate: string
  endDate: string
  cover?: string
  coverImagePath?: string
  coverUrl?: string
  cityIds?: string[]
  status: 'planned' | 'draft' | 'completed'
  visibility: 'private' | 'public'
}

export interface ImportPlanDay {
  dayNumber: number
  date: string
  title: string
  description: string
  meta: DayMetaInfo[]
  note: string
  activities: ActivityPayload[]
}

export interface ImportPlanNoteFile {
  title: string
  content: string
}

export interface ImportPlanNoteFolder {
  folderName: string
  files: ImportPlanNoteFile[]
}

export interface ImportPlanSections {
  bookings?: BookingSectionContent
  checklist?: ChecklistSectionContent
  finances?: FinancesSectionContent
  documentFolders: DocumentFolderInfo[]
}

export interface ImportPlanLlmStats {
  fromCache: number
  generated: number
  fallback: number
}

export interface ImportPlanStats {
  activities: number
  locations: number
  galleryImages: number
  bookingPhotos: number
  llm: ImportPlanLlmStats
  geocode?: GeocodeStats
}

/**
 * Полностью подготовленный импорт: всё, что можно посчитать без записи
 * в Trip Scheduler (LLM-разметка, геокодинг, секции, медиа-ссылки, заметки,
 * документы). Применяется отдельным шагом без повторных LLM и геокода.
 */
export interface ImportPlan {
  version: 1
  createdAt: string
  sourceDir: string
  trip: ImportPlanTrip
  modules: ImportPlanModules
  options: ImportPlanOptions
  sections: ImportPlanSections
  days: ImportPlanDay[]
  notes: {
    folders: ImportPlanNoteFolder[]
    rootNotes: ImportPlanNoteFile[]
  }
  documents: ParsedDocumentFile[]
  stats: ImportPlanStats
}
