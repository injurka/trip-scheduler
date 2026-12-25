import type { CarKind, OtherKind } from './booking-kinds'

export type { CarKind, OtherKind } from './booking-kinds'

/**
 * Базовая структура для любого типа бронирования.
 */
export interface BookingBase {
  reservationStatus?: 'planned' | 'action' | 'confirmed'
  id: string
  icon: string
  title: string
}

/**
 * Интерфейс для хранения географических координат.
 */
export interface LocationCoords {
  lat: number
  lon: number
}

/**
 * Тип данных для одного сегмента авиаперелета.
 */
export interface FlightSegment {
  departureCity?: string
  departureCityId?: string
  arrivalCity?: string
  arrivalCityId?: string
  departureAirport?: string // IATA code
  arrivalAirport?: string // IATA code
  departureAirportLocation?: LocationCoords
  arrivalAirportLocation?: LocationCoords
  departureDateTime?: string // ISO 8601 format, e.g., '2025-10-18T22:40:00'
  arrivalDateTime?: string // ISO 8601 format, e.g., '2025-10-19T11:35:00'
  departureTimeZone?: string // Timezone offset, e.g., "+03:00"
  arrivalTimeZone?: string // Timezone offset, e.g., "+08:00"
  flightNumber?: string
  airline?: string
  airlineIataCode?: string
  aircraft?: string
  terminalDeparture?: string
  terminalArrival?: string
  seat?: string
}

export interface FlightSegmentRange {
  start: number
  end: number
}

/**
 * Тип данных для авиаперелета. Теперь включает массив сегментов.
 */
export interface FlightData {
  bookingReference?: string
  notes?: string
  segments: FlightSegment[]
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

/**
 * Тип данных для бронирования отеля.
 */
export interface HotelData {
  hotelName?: string
  address?: string
  location?: LocationCoords
  checkInDate?: string // YYYY-MM-DD
  checkOutDate?: string // YYYY-MM-DD
  plannedCheckInDate?: string // YYYY-MM-DD, local date of arrival at the hotel
  checkInTime?: string // HH:mm, local planned check-in time
  roomType?: string
  guests?: string
  confirmationNumber?: string
  phone?: string
  email?: string
  website?: string
  notes?: string
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

/**
 * Тип данных для билета на поезд.
 */
export interface TrainData {
  departureStation?: string
  arrivalStation?: string
  departureStationLocation?: LocationCoords
  arrivalStationLocation?: LocationCoords
  departureDateTime?: string // ISO 8601 format
  arrivalDateTime?: string // ISO 8601 format
  departureTimeZone?: string // Timezone offset, e.g., "+03:00"
  arrivalTimeZone?: string // Timezone offset, e.g., "+03:00"
  trainNumber?: string
  carriage?: string
  seat?: string
  departurePlatform?: string
  arrivalPlatform?: string
  bookingReference?: string
  notes?: string
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

/**
 * Тип данных для билета на достопримечательность/мероприятие.
 */
export interface AttractionData {
  attractionName?: string
  address?: string
  location?: LocationCoords
  dateTime?: string // ISO 8601 format
  ticketType?: string
  guests?: string
  bookingReference?: string
  notes?: string
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

/**
 * Тип данных для аренды авто / трансфера / поездки на автомобиле.
 */
export interface CarData {
  /**
   * Пометка: такси, трансфер, аренда, личное авто, авто с водителем и т. п.
   */
  kind?: CarKind
  company?: string // Прокатная компания или перевозчик
  carModel?: string // Модель/марка авто
  carType?: string // Класс авто (SUV, Седан, Минивэн)
  pickupLocation?: string
  pickupCoords?: LocationCoords
  dropoffLocation?: string
  dropoffCoords?: LocationCoords
  pickupDateTime?: string // ISO 8601 format
  plannedTiming?: string // Local travel estimate shown on the route card
  dropoffDateTime?: string // ISO 8601 format
  pickupTimeZone?: string
  dropoffTimeZone?: string
  confirmationNumber?: string // Номер брони/ваучера
  phone?: string
  email?: string
  notes?: string
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

/**
 * Тип данных для «прочего» перемещения, которое не является ни перелетом,
 * ни поездом, ни автомобилем: паром, канатная дорога, электровелосипед,
 * пеший переход, перевозка багажа и т. п.
 */
export interface OtherData {
  /**
   * Пометка: паром, катер, канатная дорога, велосипед, пеший переход и т. п.
   */
  kind?: OtherKind
  name?: string // Что это за перемещение
  startLocation?: string // Место отправления
  endLocation?: string // Место прибытия
  startCoords?: LocationCoords
  endCoords?: LocationCoords
  startDateTime?: string // ISO 8601 format
  plannedTiming?: string // Local travel estimate shown on the route card
  endDateTime?: string // ISO 8601 format
  startTimeZone?: string // Timezone offset, e.g., "+03:00"
  endTimeZone?: string // Timezone offset, e.g., "+03:00"
  bookingReference?: string
  notes?: string
  sourceUrl?: string
  photos?: string[]
  imageUrls?: string[]
}

export type Booking
  = | (BookingBase & { type: 'flight', data: FlightData })
    | (BookingBase & { type: 'hotel', data: HotelData })
    | (BookingBase & { type: 'train', data: TrainData })
    | (BookingBase & { type: 'car', data: CarData })
    | (BookingBase & { type: 'attraction', data: AttractionData })
    | (BookingBase & { type: 'other', data: OtherData })

export type BookingType = Booking['type']

export interface BookingSectionContent {
  bookings: Booking[]
}
