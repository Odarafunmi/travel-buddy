import { describe, expect, it } from 'vitest'
import { parseNetworkCache } from '../src/lib/network-cache'
import { MAX_SAVED_ROUTES, parseSavedRoutes } from '../src/lib/saved-routes'

describe('local route caches', () => {
  it('rejects malformed or invalid cached transit data', () => {
    expect(parseNetworkCache(null)).toBeNull()
    expect(parseNetworkCache('{oops')).toBeNull()
    expect(parseNetworkCache(JSON.stringify({ points: [], legs: 'not-an-array' }))).toBeNull()
    expect(parseNetworkCache(JSON.stringify({ points: [], legs: [] }))).toEqual({ points: [], legs: [] })
  })

  it('loads only valid saved routes and tolerates corrupted storage', () => {
    const route = { id: 'r-1', origin: { name: 'Ketu', lat: 6.6, lng: 3.39 }, destination: { name: 'Mile 12', lat: 6.62, lng: 3.4 }, mode: 'transit', preference: 'fewest', savedAt: '2026-12-22' }
    expect(parseSavedRoutes('corrupt')).toEqual([])
    expect(parseSavedRoutes(JSON.stringify([route, { ...route, id: 2 }, null]))).toEqual([route])
    expect(parseSavedRoutes(JSON.stringify(Array.from({ length: 35 }, (_, i) => ({ ...route, id: `r-${i}` })))))
      .toHaveLength(MAX_SAVED_ROUTES)
  })
})
