import type { DayMetaInfo as DayMetaDto } from '@injurka/trip-contract/day-meta'
import type { ActivitySectionGeolocation } from '~/components/03.domain/trip-info/geolocation-section/models/types'

export const EActivityTag = {
  TRANSPORT: 'transport',
  WALK: 'walk',
  FOOD: 'food',
  ATTRACTION: 'attraction',
  RELAX: 'relax',
  ACTIVITY: 'activity',
} as const
export type EActivityTag = typeof EActivityTag[keyof typeof EActivityTag]

export const EActivitySectionType = {
  DESCRIPTION: 'description',
  GALLERY: 'gallery',
  GEOLOCATION: 'geolocation',
  METRO: 'metro',
  BUS: 'bus',
  BOOKING: 'booking',
} as const
export type EActivitySectionType = typeof EActivitySectionType[keyof typeof EActivitySectionType]

export interface ActivitySection {
  id: string
  type: EActivitySectionType
  isAttached?: boolean
  title?: string
  icon?: string
}

export interface ActivitySectionText extends ActivitySection {
  type: typeof EActivitySectionType.DESCRIPTION
  text: string
}

export interface ActivitySectionGallery extends ActivitySection {
  type: typeof EActivitySectionType.GALLERY
  imageUrls: string[]
}

export interface MetroRide {
  id: string
  startStationId: string | null
  startStation: string
  endStationId: string | null
  endStation: string
  lineId: string | null
  lineName: string
  lineNumber: string | null
  lineColor: string
  direction: string
  stops: number
}

export interface ActivitySectionMetro extends ActivitySection {
  type: typeof EActivitySectionType.METRO
  mode: 'free' | 'city'
  systemId: string | null
  showMap?: boolean
  rides: MetroRide[]
}

export interface BusRide {
  id: string
  from: string
  to: string
  route: string
  code: string | null
  color: string
  operator: string | null
  direction: string
  stops: number
  walk: string | null
  links?: string[]
}

export interface ActivitySectionBus extends ActivitySection {
  type: typeof EActivitySectionType.BUS
  rides: BusRide[]
}

export interface ActivitySectionBooking extends ActivitySection {
  type: typeof EActivitySectionType.BOOKING
  bookingId: string
}

export type ActivitySections = (ActivitySectionText | ActivitySectionGallery | ActivitySectionGeolocation | ActivitySectionMetro | ActivitySectionBus | ActivitySectionBooking)[]

export interface Activity {
  id: string
  dayId: string
  title: string
  timeZone?: string | null
  cityId?: string | null
  startTime: string
  endTime: string
  //
  sections?: ActivitySections
  tag?: EActivityTag
  status: EActivityStatus
  explanation?: string
}

export const EActivityStatus = {
  NONE: 'none',
  COMPLETED: 'completed',
  SKIPPED: 'skipped',
} as const
export type EActivityStatus = typeof EActivityStatus[keyof typeof EActivityStatus]

export type DayMetaInfo = { [K in keyof DayMetaDto]: Exclude<DayMetaDto[K], null> }
export interface Day {
  id: string
  tripId: string
  date: string | null
  title: string
  description: string
  activities: Activity[]
  note?: string | null
  meta?: DayMetaInfo[]
}
