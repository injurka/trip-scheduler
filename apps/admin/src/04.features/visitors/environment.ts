import type { VisitorEnvironment } from '@injurka/trip-contract/admin'
import { label } from '~/03.domain/telemetry'

const languages = new Intl.DisplayNames('ru', { type: 'language' })
const countries = new Intl.DisplayNames('ru', { type: 'region' })

export function countryName(code: string) {
  return /^[a-z]{2}$/i.test(code) ? countries.of(code.toUpperCase()) || code : code
}

export function languageName(language?: string | null) {
  if (!language)
    return
  const name = languages.of(language) || language
  return name[0].toUpperCase() + name.slice(1)
}

export function deviceInfo(env: VisitorEnvironment) {
  const platform = label(env.platform)
  const detail = [env.browser, env.os].filter(part => part && part !== 'other').join(' · ')
  const version = env.release && `v${env.release}`
  return {
    mobile: ['android', 'ios', 'mobile-web'].includes(env.platform) || env.os === 'Android' || env.os === 'iOS',
    title: detail || platform,
    subtitle: [detail && !detail.includes(platform) && platform, version].filter(Boolean).join(' · '),
  }
}

export function deviceTime({ timeZone, observedAt }: VisitorEnvironment) {
  if (!timeZone)
    return
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'shortOffset',
    }).format(new Date(observedAt)).replace('GMT', 'UTC')
  }
  catch {
    // Older browsers may not yet support the device's time zone.
    return undefined
  }
}
