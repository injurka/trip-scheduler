import type { ClientEvent } from '@injurka/trip-contract/telemetry'
import type { InjectionKey } from 'vue'
import type { Reporter, Screen } from './reporter'
import { validate } from 'uuid'
import { inject, watchPostEffect } from 'vue'
import { telemetryOwner } from './identity'

type ContentScreen = Extract<ClientEvent, { name: 'content.view' }>['screen']
type Section = Extract<ClientEvent, { name: 'content.section' }>['screen']
export type ContentSection = { screen: 'day', dayId: string, memories: boolean }
  | { screen: Exclude<Section, 'day' | 'memories'> }

interface Collector {
  current: () => Screen
  report: Pick<Reporter, 'record'>
  getHeaders: () => Record<string, string>
}

export const contentCollector: InjectionKey<Collector> = Symbol('content-telemetry')

function sameDay(previous: ContentSection | undefined, dayId: string) {
  return previous?.screen === 'day' && previous.dayId === dayId ? previous : undefined
}

function recordSection(
  record: Reporter['record'],
  contentId: string,
  section: ContentSection,
  previous?: ContentSection,
) {
  if (section.screen !== 'day') {
    if (previous?.screen !== section.screen)
      record({ name: 'content.section', screen: section.screen, contentId })

    return
  }

  if (validate(section.dayId)) {
    const prior = sameDay(previous, section.dayId)

    if (!prior)
      record({ name: 'content.section', screen: 'day', contentId, dayId: section.dayId })

    if (section.memories && !prior?.memories)
      record({ name: 'content.section', screen: 'memories', contentId })
  }
}

// The app remounts its layout when the viewer changes. A delayed model must still
// belong to the viewer who opened the screen. A renewed session of that viewer is fine.
export function useContentView(screen: ContentScreen, loadedId: () => string | undefined, selection?: (tripId: string) => ContentSection | undefined) {
  const collector = inject(contentCollector, null)

  if (!collector)
    return

  const { current, getHeaders, report } = collector
  const owner = telemetryOwner(getHeaders())

  if (!owner)
    return

  let lastId: string | undefined
  let previous: ContentSection | undefined

  watchPostEffect(() => {
    if (current() !== screen)
      return

    const contentId = loadedId()

    if (!contentId || !validate(contentId))
      return

    const section = selection?.(contentId)
    const headers = getHeaders()

    if (telemetryOwner(headers) !== owner)
      return

    const session = headers['x-session-id']

    if (lastId !== contentId) {
      report.record({ name: 'content.view', screen, contentId }, session)
      lastId = contentId
      previous = undefined
    }

    if (!section)
      return

    recordSection(
      event => report.record(event, session),
      contentId,
      section,
      previous,
    )
    previous = section
  })
}
