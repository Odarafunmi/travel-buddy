import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createDatabase, rpc } from '../tools/local-db.mjs'
import type { PGlite } from '@electric-sql/pglite'
import { planTransit } from '@/lib/transit'
import type { Network } from '@/lib/types'

let db: PGlite
let network: Network
beforeAll(async () => {
  db = await createDatabase({ seed: true })
  network = await rpc<Network>(db, 'network')
}, 60_000)
afterAll(async () => { await db.close() })

describe('rider-contributed Lagos corridor preview', () => {
  test('the Ketu notes remain explicitly test-only and include the supplied destinations', () => {
    expect(network.points).toHaveLength(6)
    expect(network.points.every((point) => point.test)).toBe(true)
    expect(network.legs).toHaveLength(6)
    expect(network.legs.every((leg) => leg.test)).toBe(true)
    expect(network.legs.map((leg) => leg.to).length).toBe(6)
  })

  test('Ketu to Mile 12 keeps the rider-described fare and bus-size options as unverified notes', () => {
    const ketu = network.points.find((point) => point.name.startsWith('Ketu'))!
    const mile12 = network.points.find((point) => point.name.startsWith('Mile 12'))!
    const result = planTransit(network, ketu, mile12)
    const ride = result?.steps.find((step) => step.kind === 'ride')
    expect(result?.test).toBe(true)
    expect(ride?.kind === 'ride' && ride.leg.fare).toEqual([300, 300])
    expect(ride?.kind === 'ride' && ride.leg.notes).toContain('8-seat and 18-seat')
    expect(ride?.kind === 'ride' && ride.leg.notes).toContain('flyover')
  })

  test('the Ketu to Ikorodu note preserves both reported choices without claiming verification', () => {
    const ketu = network.points.find((point) => point.name.startsWith('Ketu'))!
    const ikorodu = network.points.find((point) => point.name.startsWith('Ikorodu'))!
    const result = planTransit(network, ketu, ikorodu)
    const ride = result?.steps.find((step) => step.kind === 'ride')
    expect(result?.test).toBe(true)
    expect(ride?.kind === 'ride' && ride.leg.fare).toEqual([500, 500])
    expect(ride?.kind === 'ride' && ride.leg.vehicle).toBe('brt')
    const alternatives = network.legs.filter((leg) => leg.from === ketu.id && leg.to === ikorodu.id)
    expect(alternatives.map((leg) => leg.vehicle).sort()).toEqual(['brt', 'yellow_bus'])
    expect(alternatives.find((leg) => leg.vehicle === 'brt')?.fare).toEqual([500, 500])
    expect(alternatives.find((leg) => leg.vehicle === 'brt')?.notes).toContain('red BRT')
    expect(ride?.kind === 'ride' && ride.leg.state).toBe('unconfirmed')
  })

  test('Ketu to Allen uses only the supplied Ojota transfer and keke leg', () => {
    const ketu = network.points.find((point) => point.name.startsWith('Ketu'))!
    const allen = network.points.find((point) => point.name.startsWith('Allen'))!
    const result = planTransit(network, ketu, allen)
    const rides = result?.steps.filter((step) => step.kind === 'ride') ?? []
    expect(rides.map((step) => step.kind === 'ride' && [step.from.name, step.to.name])).toEqual([
      ['Ketu bus stop (test area)', 'Ojota junction (test area)'],
      ['Ojota junction (test area)', 'Allen area (approximate test area)'],
    ])
    expect(result?.fare).toEqual([700, 800])
    expect(result?.test).toBe(true)
  })
})
