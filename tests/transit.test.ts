import { describe, expect, test } from 'vitest'
import { planTransit } from '@/lib/transit'
import { inLagos } from '@/lib/lagos'
import type { Network, Place } from '@/lib/types'

const origin: Place = { name: 'Ketu', lat: 6.598, lng: 3.386 }
const destination: Place = { name: 'Ikorodu', lat: 6.619, lng: 3.504 }
const points = [
  { id: 'a', name: 'Ketu', type: 'bus_stop' as const, lat: 6.598, lng: 3.386 },
  { id: 'b', name: 'Mile 12', type: 'bus_stop' as const, lat: 6.605, lng: 3.400 },
  { id: 'c', name: 'Agric', type: 'bus_stop' as const, lat: 6.625, lng: 3.485 },
  { id: 'd', name: 'Ikorodu Garage', type: 'motor_park' as const, lat: 6.619, lng: 3.504 },
]
const leg = (id: string, from: string, to: string, vehicle: 'danfo' | 'keke', trip: string, order: number, state: 'verified' | 'once' | 'old' | 'unconfirmed' = 'verified') => ({ id, from, to, vehicle, trip, order, fare: [200, 300] as [number, number], minutes: 15, state, confirmed: '2026-12-20' })
const sample: Network = { points, legs: [leg('1','a','b','danfo','a',1),leg('2','b','c','keke','b',1),leg('3','c','d','danfo','c',1)] }

describe('public transit routes', () => {
  test('a bus → keke → bus trip displays all three database legs in order', () => {
    const result = planTransit(sample, origin, destination)
    expect(result).not.toBeNull()
    const rides = result!.steps.filter((s) => s.kind === 'ride')
    expect(rides.map((s) => s.leg.vehicle)).toEqual(['danfo', 'keke', 'danfo'])
    expect(rides.map((s) => [s.from.name, s.to.name])).toEqual([['Ketu','Mile 12'],['Mile 12','Agric'],['Agric','Ikorodu Garage']])
    expect(result!.transfers).toBe(2)
    expect(result!.fare).toEqual([600,900])
  })

  test('a destination without a database chain has no fabricated vehicle, stop or fare', () => {
    const result = planTransit({ points, legs: sample.legs.slice(0,1) }, origin, destination)
    expect(result).toBeNull()
  })

  test('outside-Lagos origins and destinations are rejected by the boundary check', () => {
    expect(inLagos([6.598, 3.386])).toBe(true)
    expect(inLagos([6.5, 2.0])).toBe(false)
  })
})
