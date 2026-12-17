export type GeocodeProviderName = 'photon' | 'nominatim'

export interface GeocodingConfig {
  photonTimeoutMs: number
  nominatimTimeoutMs: number
  maxDistanceKm: number
  negativeCacheTtlDays: number
  concurrency: number
  retries: number
  retryDelayMs: number
  nominatimMinIntervalMs: number
  providerOrder: GeocodeProviderName[]
  photonApiUrl: string
  photonReverseUrl: string
  nominatimSearchUrl: string
  nominatimReverseUrl: string
  countryCode?: string
  contactEmail?: string
  userAgent?: string
  reverseGeocode: boolean
}

export interface ImporterConfig {
  defaultModel: string
  models: Array<{ title: string, value: string }>
  mainCurrency: string
  exchangeRates: Record<string, number>
  defaultSections: Array<{ type: string, title: string, icon: string }>
  batchSize: number
  llmTimeoutMs: number
  geocoding: GeocodingConfig
}
