import type { MetroRide } from '~/shared/types/models/activity'
import { v4 as uuidv4 } from 'uuid'

export * from '~/components/03.domain/metro/lib/metro-route'

export function createMetroRide(): MetroRide {
  return {
    id: uuidv4(),
    startStation: '',
    endStation: '',
    lineName: '',
    lineNumber: null,
    lineColor: '#808080',
    direction: '',
    stops: 0,
    startStationId: null,
    endStationId: null,
    lineId: null,
  }
}
