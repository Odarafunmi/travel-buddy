/** A position as [latitude, longitude]. */
export type LatLng = readonly [lat: number, lng: number]

export type Vehicle = 'yellow_bus' | 'danfo' | 'korope' | 'brt' | 'keke' | 'train' | 'ferry'
export type PointType = 'bus_stop' | 'brt_station' | 'motor_park' | 'keke_park' | 'train_station' | 'jetty'

/**
 * verified     confirmed on the ground on two different days, the last within 90 days
 * once         confirmed on one day only
 * old          last confirmed more than 90 days ago
 * unconfirmed  never confirmed on the ground
 */
export type LegState = 'verified' | 'once' | 'old' | 'unconfirmed'

export interface Point {
  id: string
  name: string
  local?: string[]
  lat: number
  lng: number
  type: PointType
  landmark?: string
  photo?: string
  test?: boolean
  draft?: boolean
}

/** One ride, one direction. */
export interface Leg {
  id: string
  from: string
  to: string
  vehicle: Vehicle
  call?: string
  fare: [min: number, max: number]
  minutes: number
  /** Encoded polyline. */
  path?: string
  notes?: string
  trip?: string
  order?: number
  state: LegState
  confirmed?: string
  test?: boolean
  draft?: boolean
}

export interface Network {
  points: Point[]
  legs: Leg[]
}

/** Somewhere a trip can start or end. */
export interface Place {
  name: string
  lat: number
  lng: number
  detail?: string
}

export type TravelMode = 'transit' | 'drive'
export type Preference = 'fewest' | 'cheapest'

export const VEHICLES: Record<Vehicle, { name: string; plural: string }> = {
  yellow_bus: { name: 'Yellow bus', plural: 'yellow buses' },
  danfo: { name: 'Danfo', plural: 'danfos' },
  korope: { name: 'Korope', plural: 'koropes' },
  brt: { name: 'BRT', plural: 'BRT buses' },
  keke: { name: 'Keke', plural: 'kekes' },
  train: { name: 'Train', plural: 'trains' },
  ferry: { name: 'Ferry', plural: 'ferries' },
}
export const VEHICLE_KEYS = Object.keys(VEHICLES) as Vehicle[]

export const POINT_TYPES: Record<PointType, string> = {
  bus_stop: 'Bus stop',
  brt_station: 'BRT station',
  motor_park: 'Motor park',
  keke_park: 'Keke park',
  train_station: 'Train station',
  jetty: 'Jetty',
}
