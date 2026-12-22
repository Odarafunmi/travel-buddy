import { describe, expect, it } from 'vitest'
import { endpointsAreDistinct } from '../src/lib/route-validation'
import type { Place } from '../src/lib/types'

const place = (name: string, lat: number, lng: number): Place => ({ name, lat, lng })

describe('trip endpoints', () => {
  it('rejects the same location entered as both endpoints', () => {
    const ketu = place('Ketu', 6.6018, 3.3936)
    expect(endpointsAreDistinct(ketu, ketu)).toBe(false)
    expect(endpointsAreDistinct(ketu, place('Ketu nearby', 6.60181, 3.39361))).toBe(false)
  })

  it('allows a real nearby journey', () => {
    expect(endpointsAreDistinct(place('Ketu', 6.6018, 3.3936), place('Mile 12', 6.6172, 3.3958))).toBe(true)
  })
})
