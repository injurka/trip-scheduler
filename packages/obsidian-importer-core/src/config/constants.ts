export const DEFAULT_TRIP_SECTIONS: Array<{ type: string, title: string, icon: string }> = [
  {
    type: 'bookings',
    title: 'Бронирования',
    icon: 'mdi:book-multiple-outline',
  },
  {
    type: 'checklist',
    title: 'Чек-листы',
    icon: 'mdi:format-list-checks',
  },
  {
    type: 'finances',
    title: 'Финансы',
    icon: 'mdi:cash-multiple',
  },
  {
    type: 'memories',
    title: 'Галерея воспоминаний',
    icon: 'mdi:image-filter-hdr',
  },
  {
    type: 'notes',
    title: 'Заметки',
    icon: 'mdi:note-edit-outline',
  },
  {
    type: 'documents',
    title: 'Документы',
    icon: 'mdi:file-document-multiple-outline',
  },
]

// Базовые цены AIHubMix на 2026-12-28 без акций, $ за 1M токенов.
export const AIHUBMIX_MODELS: Array<{ title: string, value: string }> = [
  { title: '⚡ Gemini 3.1 Flash Lite (рекомендуется) · $0.25 вход / $1.50 выход за 1M', value: 'gemini-3.1-flash-lite' },
  { title: '💎 Gemini 3.8 Flash (подробные описания) · $0.75 вход / $3.75 выход за 1M', value: 'gemini-3.8-flash' },
  { title: '🎩 Claude Haiku 5.5 (экономичная) · $0.10 вход / $0.50 выход за 1M', value: 'claude-haiku-5-5' },
  { title: '🐋 DeepSeek V4.1 Flash (экспериментальная) · $0.16 вход / $0.65 выход за 1M', value: 'deepseek-v4.1-flash-1214' },
  { title: '🌀 Qwen3.8 Flash (экспериментальная) · $0.11 вход / $0.38 выход за 1M', value: 'qwen3.8-flash' },
  { title: '✍️ Ввести идентификатор модели вручную…', value: 'custom' },
]

export const DEFAULT_AIHUBMIX_MODEL = 'gemini-3.1-flash-lite'

export const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
  TWD: 2.6,
  USD: 90.0,
  EUR: 100.0,
  CNY: 12.5,
  JPY: 0.65,
  KRW: 0.07,
  SGD: 70.0,
}

export const DEFAULT_GEOCODING_SETTINGS = {
  photonTimeoutMs: 2500,
  nominatimTimeoutMs: 3000,
  maxDistanceKm: 1000,
  negativeCacheTtlDays: 30,
  concurrency: 4,
  retries: 1,
  retryDelayMs: 250,
  nominatimMinIntervalMs: 1100,
  providerOrder: ['photon', 'nominatim'] as Array<'photon' | 'nominatim'>,
  photonApiUrl: 'https://photon.komoot.io/api/',
  photonReverseUrl: 'https://photon.komoot.io/reverse',
  nominatimSearchUrl: 'https://nominatim.openstreetmap.org/search',
  nominatimReverseUrl: 'https://nominatim.openstreetmap.org/reverse',
  reverseGeocode: true,
}
