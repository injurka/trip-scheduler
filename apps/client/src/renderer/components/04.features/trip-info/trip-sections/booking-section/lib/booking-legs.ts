import type { Booking, BookingSectionContent, LocationCoords } from '../models/types'
import type { TransportLeg, TransportStop } from '~/components/03.domain/trip-info/lib/transport-leg'
import type { TripSection } from '~/shared/types/models/trip'
import { BOOKING_KINDS } from '../models/booking-kinds'

function stop(
  name?: string,
  location?: LocationCoords,
  airport?: string,
  city?: string,
): TransportStop {
  return {
    name: name || city || '',
    coordinates: location && [location.lon, location.lat],
    airport,
    city,
  }
}

// Only transport endpoints belong in a shareable map. Never copy booking details.
export function bookingLegs(sections: TripSection[]): TransportLeg[] {
  const legs: TransportLeg[] = []

  for (const section of sections) {
    if (section.type !== 'bookings')
      continue

    const content = section.content as BookingSectionContent | undefined

    for (const booking of content?.bookings ?? [])
      appendBooking(legs, booking)
  }

  return legs
}

function appendBooking(legs: TransportLeg[], booking: Booking) {
  const { id, type, data } = booking

  if (type === 'flight') {
    for (const [index, segment] of (data.segments ?? []).entries()) {
      legs.push({
        id: `${id}:${index}`,
        date: segment.departureDateTime,
        label: 'Перелёт',
        mode: 'transit',
        color: '#2374cf',
        from: stop(
          segment.departureAirport,
          segment.departureAirportLocation,
          segment.departureAirport,
          segment.departureCity,
        ),
        to: stop(
          segment.arrivalAirport,
          segment.arrivalAirportLocation,
          segment.arrivalAirport,
          segment.arrivalCity,
        ),
      })
    }
  }
  else if (type === 'train') {
    legs.push({
      id,
      date: data.departureDateTime,
      label: 'Поезд',
      mode: 'transit',
      from: stop(data.departureStation, data.departureStationLocation),
      to: stop(data.arrivalStation, data.arrivalStationLocation),
    })
  }
  else if (type === 'car' || type === 'other') {
    appendTransfer(legs, booking)
  }
}

function appendTransfer(legs: TransportLeg[], { id, type, data }: Extract<Booking, { type: 'car' | 'other' }>) {
  const label = BOOKING_KINDS[type]?.find(item => item.value === data.kind)?.label ?? 'Переезд'

  if (type === 'car') {
    legs.push({
      id,
      date: data.pickupDateTime,
      label,
      mode: data.kind === 'bus' ? 'transit' : 'car',
      from: stop(data.pickupLocation, data.pickupCoords),
      to: stop(data.dropoffLocation, data.dropoffCoords),
    })
  }
  else {
    legs.push({
      id,
      date: data.startDateTime,
      label,
      mode: data.kind === 'bike' ? 'bike' : data.kind === 'pedestrian' ? 'foot' : 'transit',
      from: stop(data.startLocation, data.startCoords),
      to: stop(data.endLocation, data.endCoords),
    })
  }
}
