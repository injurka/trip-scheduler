import type { AlertMetric } from '@injurka/trip-contract/admin'

const titles: Record<AlertMetric, string> = {
  errorPercent: 'Ошибки API, %',
  p95Ms: 'p95 API, мс',
  dropped: 'Потеряно событий',
  connectionPercent: 'Соединения PostgreSQL, %',
  newErrorVisitors: 'Новая ошибка, посетителей',
  dailyUsd: 'Оценка расходов ИИ за сутки, USD',
}

export function telegramConfig(env: Record<string, string | undefined> = process.env) {
  const token = env.ADMIN_TELEGRAM_BOT_TOKEN
  const chatId = env.ADMIN_TELEGRAM_CHAT_ID
  if (env.ADMIN_TELEGRAM_ENABLED !== 'true' || !token || !chatId
    || !/^\d{5,20}:[\w-]{25,80}$/.test(token) || !/^-?\d{1,20}$/.test(chatId)) {
    return null
  }
  return { token, chatId }
}

type TelegramConfig = NonNullable<ReturnType<typeof telegramConfig>>
interface Notification { metric: AlertMetric, value: number, threshold: number }

export async function sendAlerts(config: TelegramConfig, alerts: Notification[], request: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  const rows = alerts.map(a => `${titles[a.metric]} — ${a.value.toLocaleString('ru-RU', { maximumFractionDigits: 6 })} ≥ ${a.threshold}`)
  try {
    const response = await request(`https://api.telegram.org/bot${config.token}/sendMessage`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: config.chatId, text: ['Trip Scheduler', ...rows].join('\n') }),
    })
    return response.ok && (await response.json() as { ok?: boolean }).ok === true
  }
  catch {
    // Network exceptions can include the bot URL and token.
    return false
  }
}
