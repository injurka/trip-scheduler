import type { TelemetryBatch } from '@injurka/trip-contract/telemetry'
import { languageSchema, releaseSchema, timeZoneSchema } from '@injurka/trip-contract/telemetry'
import { isTauri } from '~/shared/lib/env'

function family<T extends string>(ua: string, rules: [RegExp, T][]): T | 'other' {
  return rules.find(([pattern]) => pattern.test(ua))?.[1] ?? 'other'
}

type Environment = Required<Pick<TelemetryBatch, 'os' | 'browser'>> & Pick<TelemetryBatch, 'release'>

export function clientEnvironment(ua: string, version?: string): Environment {
  const os = family(ua, [
    [/Android/i, 'Android'],
    [/iPhone|iPad|iPod/i, 'iOS'],
    [/Windows/i, 'Windows'],
    [/CrOS/i, 'ChromeOS'],
    [/Macintosh|Mac OS/i, 'macOS'],
    [/Linux/i, 'Linux'],
  ])
  const browser = isTauri
    ? 'WebView'
    : family(ua, [
        [/; wv\)/i, 'WebView'],
        [/Edg(?:e|A|iOS)?\//i, 'Edge'],
        [/OPR\/|Opera/i, 'Opera'],
        [/SamsungBrowser/i, 'Samsung'],
        [/Firefox|FxiOS/i, 'Firefox'],
        [/Chrome|Chromium|CriOS/i, 'Chrome'],
        [/Safari/i, 'Safari'],
      ])

  return { os, browser, release: version ? releaseSchema.safeParse(version).data : undefined }
}

export const environment = clientEnvironment(typeof navigator === 'undefined' ? '' : navigator.userAgent, typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : undefined)

type BatchEnvironment = Omit<TelemetryBatch, 'events'>

// Travellers can change their device settings while the app stays open.
export function batchEnvironment(platform: TelemetryBatch['platform']): BatchEnvironment {
  const current: BatchEnvironment = { ...environment, platform }

  try {
    current.timeZone = timeZoneSchema.safeParse(new Intl.DateTimeFormat().resolvedOptions().timeZone).data
  }
  catch { /* Older webviews may lack time zone data. */ }

  try {
    current.language = languageSchema.safeParse(new Intl.Locale(navigator.language).language).data
  }
  catch { /* Language information may be unavailable. */ }

  return current
}

export function sameEnvironment(a: BatchEnvironment, b: BatchEnvironment) {
  return a.platform === b.platform && a.release === b.release && a.os === b.os
    && a.browser === b.browser && a.timeZone === b.timeZone && a.language === b.language
}

export function safeStack(error: unknown): string | undefined {
  try {
    if (!(error instanceof Error) || typeof error.stack !== 'string')
      return

    const frames: string[] = []

    for (const line of error.stack.slice(0, 8192).split('\n')) {
      // Chrome/V8: "at fn (…:line:col)", Firefox/Safari: "fn@…:line:col".
      if (!/^\s*at\s/.test(line) && !line.includes('@'))
        continue

      const match = /\.([cm]?js|ts|vue|wasm)(?:[?#][^\s)]*)?:(\d{1,8}):(\d{1,8})\)?$/.exec(line)

      if (match) {
        const extension = match[1].replace(/^[cm]js$/, 'js')
        frames.push(`${extension}:${match[2]}:${match[3]}`)
      }

      if (frames.length === 5)
        break
    }

    return frames.join('\n') || undefined
  }
  catch {
    // An error may expose a throwing stack getter.
  }
}
