import type { z } from 'zod'
import type { ActivitySectionSchema } from '../src/modules/activity/activity.schemas'

interface ActivitySectionBase {
  id: string
  isAttached?: boolean
  title?: string
  icon?: string
  color?: string
}

export type SeasonalityLevel = 'low' | 'medium' | 'high' | 'peak'

export interface CityWeatherData {
  city: string
  tempAverage: number | null
  tempMin: number | null
  tempMax: number | null
  feelsLike?: number | null
  rainyDays?: number | null
  precipitationProbability?: number | null
  precipitationType?: string | null
  windSpeed?: number | null
  windDescription?: string | null
  seasonality?: SeasonalityLevel | null
  seasonalityDescription?: string | null
  daylight?: string | null
  daylightDescription?: string | null
  clothingRecommendation?: string | null
  summary?: string | null
  updatedAt: string
}

export type TripWeatherData = Record<string, CityWeatherData>
export type TripWeatherByPlaceId = Record<string, CityWeatherData>

export interface DayMetaInfo {
  id: string
  title: string
  subtitle?: string | null
  icon?: string | null
  color?: string | null
  content?: string | null
}

interface ActivitySectionText extends ActivitySectionBase {
  type: 'description'
  text: string
}

interface ActivitySectionGallery extends ActivitySectionBase {
  type: 'gallery'
  imageUrls: string[]
}

type ActivitySectionGeolocation = Extract<z.infer<typeof ActivitySectionSchema>, { type: 'geolocation' }>

interface MetroRide {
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

interface ActivitySectionMetro extends ActivitySectionBase {
  type: 'metro'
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

export interface ActivitySectionBus extends ActivitySectionBase {
  type: 'bus'
  rides: BusRide[]
}

interface ActivitySectionBooking extends ActivitySectionBase {
  type: 'booking'
  bookingId: string
}

export type ActivitySection = ActivitySectionText | ActivitySectionGallery | ActivitySectionGeolocation | ActivitySectionMetro | ActivitySectionBus | ActivitySectionBooking

export type PostElementBlock
  = | PostContentBlockText
    | PostContentBlockGallery
    | PostContentBlockLocation
    | PostContentBlockRoute

type PostContentBlockType = 'markdown' | 'image' | 'gallery' | 'location' | 'route'

interface PostContentBlockBase {
  id: string
  type: PostContentBlockType
}
interface PostContentBlockText extends PostContentBlockBase {
  type: 'markdown'
  text: string
}
interface PostContentBlockImage extends PostContentBlockBase {
  type: 'image'
  imageId: string
  caption?: string
  viewMode?: 'default' | 'full-width'
}
interface PostContentBlockGallery extends PostContentBlockBase {
  type: 'gallery'
  imageIds: string[]
  displayType?: 'grid' | 'panorama' | 'masonry' | 'slider'
}
interface MapPoint {
  lat: number
  lng: number
  label?: string
  address?: string
  color?: string
}
interface MapRoute {
  points: MapPoint[]
  color?: string
  title?: string
}
interface PostContentBlockLocation extends PostContentBlockBase {
  type: 'location'
  location: MapPoint
}
interface PostContentBlockRoute extends PostContentBlockBase {
  type: 'route'
  route: MapRoute
}
export type PostElementContent
  = | PostContentBlockText
    | PostContentBlockImage
    | PostContentBlockGallery
    | PostContentBlockLocation
    | PostContentBlockRoute

export interface PostStatsDetail {
  activityTrack?: [number, number][][] | null
  coverMediaIds?: string[]
  views: number
  duration: number
}
