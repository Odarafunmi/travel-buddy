import { distance } from './geo'
import type { Place } from './types'

/** Below this distance, a route is more likely to be a duplicate endpoint than a journey. */
export const MIN_TRIP_DISTANCE_METERS = 20

export function endpointsAreDistinct(origin: Place, destination: Place): boolean {
  return distance([origin.lat, origin.lng], [destination.lat, destination.lng]) >= MIN_TRIP_DISTANCE_METERS
}
