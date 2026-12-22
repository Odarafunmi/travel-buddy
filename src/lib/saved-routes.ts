import type { Place, Preference, TravelMode } from './types'

export const SAVED_ROUTES_KEY = 'travel-buddy:saved-routes:v1'
export const MAX_SAVED_ROUTES = 30

export interface SavedRoute {
  id: string
  origin: Place
  destination: Place
  mode: TravelMode
  preference: Preference
  savedAt: string
}

export function parseSavedRoutes(raw: string | null): SavedRoute[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value.filter(isSavedRoute).slice(0, MAX_SAVED_ROUTES)
  } catch {
    return []
  }
}

function isPlace(value: unknown): value is Place {
  if (!value || typeof value !== 'object') return false
  const place = value as Partial<Place>
  return typeof place.name === 'string' && place.name.length > 0 &&
    typeof place.lat === 'number' && Number.isFinite(place.lat) &&
    typeof place.lng === 'number' && Number.isFinite(place.lng)
}

function isSavedRoute(value: unknown): value is SavedRoute {
  if (!value || typeof value !== 'object') return false
  const route = value as Partial<SavedRoute>
  return typeof route.id === 'string' && isPlace(route.origin) && isPlace(route.destination) &&
    (route.mode === 'transit' || route.mode === 'drive') &&
    (route.preference === 'fewest' || route.preference === 'cheapest') &&
    typeof route.savedAt === 'string'
}
