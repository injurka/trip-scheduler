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

// Цены AIHubMix на 2026-12-14, $ за 1M токенов (вход / выход).
export const AIHUBMIX_MODELS: Array<{ title: string, value: string }> = [
  { title: '⚡ Google Gemini 3.8 Flash (рекомендуется) · $0.75 вход / $3.75 выход за 1M', value: 'gemini-3.8-flash' },
  { title: '🪶 Google Gemini 3.1 Flash Lite (экономная) · $0.25 вход / $1.50 выход за 1M', value: 'gemini-3.1-flash-lite' },
  { title: '🧠 OpenAI GPT 6 Luna (самая дешёвая) · $0.10 вход / $0.50 выход за 1M', value: 'gpt-6-luna' },
  { title: '🤖 OpenAI GPT 6.1 Terra (баланс) · $1 вход / $5 выход за 1M', value: 'gpt-6.1-terra' },
  { title: '🚀 OpenAI GPT 6.2 Sol (максимальное качество) · $2 вход / $10 выход за 1M', value: 'gpt-6.2-sol' },
  { title: '🛸 DeepSeek V4 Flash (быстрая MoE) · $0.142 вход / $0.284 выход за 1M', value: 'deepseek-v4-flash-0731' },
  { title: '🐋 DeepSeek V4 Pro (рассуждения) · $0.69 вход / $2.08 выход за 1M', value: 'deepseek-v4-pro-0813' },
  { title: '🌀 Qwen3.8 Flash (дешёвая) · $0.11 вход / $0.38 выход за 1M', value: 'qwen3.8-flash' },
  { title: '🎩 Claude Haiku 5.5 (точный JSON) · $0.10 вход / $0.50 выход за 1M', value: 'claude-haiku-5-5' },
  { title: '🔀 AIHubMix Auto Router (авто-выбор; тариф выбранной модели)', value: 'auto' },
  { title: '✍️ Ввести другое название модели вручную...', value: 'custom' },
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
