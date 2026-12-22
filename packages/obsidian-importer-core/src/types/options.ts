export interface CliOptions {
  dir?: string
  apiUrl: string
  email?: string
  password?: string
  startDate?: string
  useLlm: boolean
  llmModel?: string
  dryRun: boolean
  prepare?: boolean
  apply?: boolean
  planPath?: string
  checkMetro?: boolean
  visibility: 'private' | 'public'
  status: 'planned' | 'draft' | 'completed'
  importTripMeta?: boolean
  importDays?: boolean
  importActivities?: boolean
  importChecklists?: boolean
  importNotes?: boolean
  importSections?: boolean
  importDocuments?: boolean
  uploadImages: boolean
  geocode: boolean
  nonInteractive?: boolean
  plain?: boolean
  tripId?: string
  cityMappingPath?: string
  daysOverwrite?: boolean
  configPath?: string
  validate?: boolean
  cacheStats?: boolean
  clearCache?: 'geocode' | 'llm' | 'images' | 'all'
  reportPath?: string
}
