import { decodePath, distance } from './geo'
import { MinHeap } from './heap'
import type { LatLng, Leg, Network, Place, Point, Preference } from './types'

/**
 * Finds the way between two places using only the legs in the database.
 *
 * Dijkstra over boarding points. A leg is an edge, and so is a short walk between two stops.
 * Every new vehicle adds a cost, and so does every leg that is not fully verified, so a verified
 * trip with fewer changes wins unless the alternative is much better.
 *
 * Nothing here invents data: if no chain of legs joins the two places, the answer is null.
 */

export interface WalkStep {
  kind: 'walk'
  from: Place
  to: Place
  meters: number
  minutes: number
  path: LatLng[]
}

export interface RideStep {
  kind: 'ride'
  leg: Leg
  from: Point
  to: Point
  path: LatLng[]
  /** True when no path has been recorded and the line on the map is straight. */
  straight: boolean
  /** True when this leg continues on the vehicle you are already in. */
  stayOn: boolean
}

export type Step = WalkStep | RideStep

export interface TransitPlan {
  steps: Step[]
  vehicles: number
  transfers: number
  fare: [min: number, max: number]
  minutes: number
  verified: boolean
  /** The oldest of the legs' confirmation dates, or null if any leg has never been confirmed. */
  confirmed: string | null
  test: boolean
}

/** Straight-line limits in metres. */
const MAX_ACCESS = 1500
const MAX_CHANGE = 450
const WALK_ONLY = 900

const STREETS_VS_STRAIGHT = 1.3
const WALK_PER_MINUTE = 75

const COST = {
  // In minutes. A change of vehicle has to save 40 minutes to be worth it.
  fewest: { minute: 1, walkMinute: 1.6, naira: 0, vehicle: 40, once: 8, old: 8, unconfirmed: 16 },
  // In naira. Time only breaks ties.
  cheapest: { minute: 2, walkMinute: 6, naira: 1, vehicle: 30, once: 40, old: 40, unconfirmed: 80 },
}

export const walkMeters = (a: LatLng, b: LatLng) => distance(a, b) * STREETS_VS_STRAIGHT
export const walkMinutes = (meters: number) => meters / WALK_PER_MINUTE
const at = (p: { lat: number; lng: number }): LatLng => [p.lat, p.lng]

interface Label {
  point: number
  leg: Leg | null
  cost: number
  walkedIn: boolean
  prev: Label | null
}

export function planTransit(network: Network, origin: Place, destination: Place, prefer: Preference = 'fewest'): TransitPlan | null {
  const { points, legs } = network
  const cost = COST[prefer]
  const direct = distance(at(origin), at(destination))
  if (direct <= WALK_ONLY) return summarise([walk(origin, destination)])

  const index = new Map(points.map((p, i) => [p.id, i]))
  const outgoing: Leg[][] = points.map(() => [])
  for (const leg of legs) {
    const from = index.get(leg.from)
    if (from !== undefined && index.has(leg.to)) outgoing[from].push(leg)
  }

  const walkCost = (meters: number) => walkMinutes(meters) * cost.walkMinute
  const reach = points.map((p) => distance(at(p), at(destination)))

  const queue = new MinHeap<Label>()
  const settled = new Set<string>()
  // Arriving on a vehicle that goes further is different from arriving any other way: you could stay on.
  const key = (l: Label) => `${l.point}|${l.leg?.trip ? `${l.leg.trip}:${l.leg.order}` : l.walkedIn ? 'w' : ''}`
  const add = (label: Label) => {
    if (!settled.has(key(label))) queue.push(label.cost, label)
  }

  points.forEach((p, i) => {
    const d = distance(at(p), at(origin))
    if (d <= MAX_ACCESS) add({ point: i, leg: null, walkedIn: true, prev: null, cost: walkCost(d * STREETS_VS_STRAIGHT) })
  })

  let best: Label | null = null
  let bestCost = Infinity
  while (queue.size) {
    const { value: label } = queue.pop()!
    if (label.cost >= bestCost) break
    if (settled.has(key(label))) continue
    settled.add(key(label))

    if (label.prev && reach[label.point] <= MAX_ACCESS && label.leg) {
      const total = label.cost + walkCost(reach[label.point] * STREETS_VS_STRAIGHT)
      if (total < bestCost) [best, bestCost] = [label, total]
    }

    for (const leg of outgoing[label.point]) {
      const penalty = leg.state === 'verified' ? 0 : cost[leg.state]
      add({
        point: index.get(leg.to)!,
        leg,
        walkedIn: false,
        prev: label,
        cost: label.cost + leg.minutes * cost.minute + ((leg.fare[0] + leg.fare[1]) / 2) * cost.naira + penalty + (continues(label.leg, leg) ? 0 : cost.vehicle),
      })
    }

    // Change to another stop on foot, but never walk twice in a row.
    if (!label.walkedIn) {
      points.forEach((p, i) => {
        if (i === label.point) return
        const d = distance(at(points[label.point]), at(p))
        if (d <= MAX_CHANGE) add({ point: i, leg: null, walkedIn: true, prev: label, cost: label.cost + walkCost(d * STREETS_VS_STRAIGHT) })
      })
    }
  }
  if (!best) return null

  const steps: Step[] = []
  const chain: Label[] = []
  for (let l: Label | null = best; l; l = l.prev) chain.unshift(l)
  let here: Place = origin
  for (const label of chain) {
    const point = points[label.point]
    if (label.leg) {
      const recorded = label.leg.path ? decodePath(label.leg.path) : []
      const straight = recorded.length < 2
      const before = steps.at(-1)
      steps.push({
        kind: 'ride',
        leg: label.leg,
        from: points[index.get(label.leg.from)!],
        to: point,
        path: straight ? [at(here), at(point)] : recorded,
        straight,
        stayOn: before?.kind === 'ride' && continues(before.leg, label.leg),
      })
    } else {
      steps.push(walk(here, point))
    }
    here = point
  }
  steps.push(walk(here, destination))
  // Standing at the stop already is not a step.
  return summarise(steps.filter((s) => s.kind === 'ride' || s.meters >= 60))
}

function continues(previous: Leg | null, next: Leg): boolean {
  return !!previous?.trip && previous.trip === next.trip && next.order === (previous.order ?? 0) + 1
}

function walk(from: Place, to: Place): WalkStep {
  const meters = walkMeters(at(from), at(to))
  return { kind: 'walk', from, to, meters, minutes: walkMinutes(meters), path: [at(from), at(to)] }
}

export function summarise(steps: Step[]): TransitPlan {
  const rides = steps.filter((s): s is RideStep => s.kind === 'ride')
  const vehicles = rides.filter((r) => !r.stayOn).length
  const dates = rides.map((r) => r.leg.confirmed)
  return {
    steps,
    vehicles,
    transfers: Math.max(0, vehicles - 1),
    fare: rides.reduce<[number, number]>(([lo, hi], r) => [lo + r.leg.fare[0], hi + r.leg.fare[1]], [0, 0]),
    minutes: steps.reduce((t, s) => t + (s.kind === 'walk' ? s.minutes : s.leg.minutes), 0),
    verified: rides.length > 0 && rides.every((r) => r.leg.state === 'verified'),
    confirmed: dates.length && dates.every(Boolean) ? dates.sort()[0]! : null,
    test: rides.some((r) => r.leg.test || r.from.test || r.to.test),
  }
}

/** Why a leg is not fully verified, in words a passenger can act on. */
export function warning(leg: Leg): string | null {
  switch (leg.state) {
    case 'verified':
      return null
    case 'once':
      return 'Confirmed only once. Ask the conductor before you board.'
    case 'old':
      return 'Not confirmed in the last 90 days. The fare or stop may have changed.'
    case 'unconfirmed':
      return 'Not confirmed on the ground yet. Ask before you board.'
  }
}
