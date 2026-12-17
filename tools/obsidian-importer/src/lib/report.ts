import type { GeocodeStats } from './geocode'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export interface ImportReportSummary {
  status: 'ok' | 'failed'
  startedAt: string
  finishedAt: string
  tripId?: string
  tripTitle?: string
  days?: { total: number, created: number, updated: number }
  activities?: { total: number, created: number, updated: number, failed: number }
  notes?: number
  images?: { uploaded: number, cached: number, inActivities: number }
  documentsUploaded?: number
  locationsOnMap?: number
  geocode?: GeocodeStats
  llm?: { fromCache: number, generated: number, fallback: number }
  errors: string[]
}

export function writeImportReport(filePath: string, report: ImportReportSummary): string {
  const target = resolve(filePath)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, JSON.stringify(report, null, 2), 'utf-8')
  return target
}
