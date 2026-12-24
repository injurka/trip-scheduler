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
