import 'server-only'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { distance, encodePath, simplifyPath } from './geo'
import { MinHeap } from './heap'
import type { LatLng } from './types'

/**
 * Road routes from OpenStreetMap, used when Google Maps is not connected.
 * It knows nothing about traffic, and its source has no one-way information, so results are
 * always presented as an estimate.
 */

export interface RoadRoute {
  path: string
  meters: number
  minutes: number
  /** The main roads used, in order. */
  via: string[]
}

type Kind = 'drive' | 'walk'

interface Graph {
  lat: Float64Array
  lng: Float64Array
  /** Edges leaving node n are first[n] … first[n + 1]. */
  first: Int32Array
  to: Int32Array
  edge: Int32Array
  meters: Float32Array
  speed: Uint8Array
  name: Int32Array
  names: string[]
  grid: Map<number, number[]>
}

const CELL = 0.005
const cell = (lat: number, lng: number) => Math.floor(lat / CELL) * 100000 + Math.floor(lng / CELL)

let cached: Graph | undefined

function graph(): Graph {
  if (cached) return cached
  const file = JSON.parse(readFileSync(join(process.cwd(), 'data/road-graph.json'), 'utf8')) as {
    speeds: number[]
    names: string[]
    nodes: number[]
    edges: number[]
  }
  const n = file.nodes.length / 2
  const m = file.edges.length / 4
  const lat = new Float64Array(n)
  const lng = new Float64Array(n)
  const grid = new Map<number, number[]>()
  for (let i = 0, y = 0, x = 0; i < n; i++) {
    y += file.nodes[2 * i]
    x += file.nodes[2 * i + 1]
    lat[i] = y / 1e5
    lng[i] = x / 1e5
    const c = cell(lat[i], lng[i])
    const bucket = grid.get(c)
    if (bucket) bucket.push(i)
    else grid.set(c, [i])
  }
  const a = new Int32Array(m)
  const b = new Int32Array(m)
  const meters = new Float32Array(m)
  const speed = new Uint8Array(m)
  const name = new Int32Array(m)
  const first = new Int32Array(n + 1)
  for (let i = 0, from = 0; i < m; i++) {
    from += file.edges[4 * i]
    a[i] = from
    b[i] = from + file.edges[4 * i + 1]
    speed[i] = file.speeds[file.edges[4 * i + 2]]
    name[i] = file.edges[4 * i + 3]
    meters[i] = distance([lat[a[i]], lng[a[i]]], [lat[b[i]], lng[b[i]]])
    first[a[i] + 1]++
    first[b[i] + 1]++
  }
  for (let i = 0; i < n; i++) first[i + 1] += first[i]
  const fill = first.slice()
  const to = new Int32Array(2 * m)
  const edge = new Int32Array(2 * m)
  for (let i = 0; i < m; i++) {
    to[fill[a[i]]] = b[i]
    edge[fill[a[i]]++] = i
    to[fill[b[i]]] = a[i]
    edge[fill[b[i]]++] = i
  }
  return (cached = { lat, lng, first, to, edge, meters, speed, name, names: file.names, grid })
}

function nearestNode(g: Graph, [y, x]: LatLng): { node: number; off: number } | null {
  let best = -1
  let off = Infinity
  for (let ring = 0; ring < 14; ring++) {
    // One more ring after the first hit, because a neighbour cell can hold a closer node.
    if (best >= 0 && off < (ring - 1) * CELL * 110000) break
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dy), Math.abs(dx)) !== ring) continue
        for (const n of g.grid.get(cell(y + dy * CELL, x + dx * CELL)) ?? []) {
          const d = distance([y, x], [g.lat[n], g.lng[n]])
          if (d < off) [best, off] = [n, d]
        }
      }
  }
  return best < 0 ? null : { node: best, off }
}

const WALK_SPEED = 4.5
const FASTEST = 62
/** On foot you can step from one carriageway to the other, or use a footbridge. */
const CROSSING = 45

interface Hop {
  to: number
  /** -1 when crossing on foot. */
  edge: number
}

/** A* over the road graph. `avoid` makes the given edges slower, which is how alternatives are found. */
function search(g: Graph, start: number, goal: number, kind: Kind, avoid?: Set<number>): Hop[] | null {
  const n = g.lat.length
  const time = new Float64Array(n).fill(Infinity)
  /** The half-edge used to arrive, or the node crossed from, stored as -2 - node. */
  const via = new Int32Array(n).fill(-1)
  const done = new Uint8Array(n)
  const top = kind === 'walk' ? WALK_SPEED : FASTEST
  const end: LatLng = [g.lat[goal], g.lng[goal]]
  const left = (i: number) => distance([g.lat[i], g.lng[i]], end) / 1000 / top
  const queue = new MinHeap<number>()
  time[start] = 0
  queue.push(left(start), start)
  while (queue.size) {
    const here = queue.pop()!.value
    if (here === goal) break
    if (done[here]) continue
    done[here] = 1
    for (let k = g.first[here]; k < g.first[here + 1]; k++) {
      const e = g.edge[k]
      const next = g.to[k]
      if (done[next]) continue
      // People do walk beside expressways in Lagos, but only when there is no other way.
      const speed = kind === 'walk' ? (g.speed[e] >= 48 ? WALK_SPEED / 1.8 : WALK_SPEED) : g.speed[e]
      const t = time[here] + (g.meters[e] / 1000 / speed) * (avoid?.has(e) ? 1.6 : 1)
      if (t < time[next]) {
        time[next] = t
        via[next] = k
        queue.push(t + left(next), next)
      }
    }
    if (kind === 'walk') {
      for (const next of g.grid.get(cell(g.lat[here], g.lng[here])) ?? []) {
        if (done[next]) continue
        const d = distance([g.lat[here], g.lng[here]], [g.lat[next], g.lng[next]])
        const t = time[here] + (d / 1000 / WALK_SPEED) * 1.8
        if (d <= CROSSING && t < time[next]) {
          time[next] = t
          via[next] = -2 - here
          queue.push(t + left(next), next)
        }
      }
    }
  }
  if (time[goal] === Infinity) return null
  const hops: Hop[] = []
  for (let at = goal; at !== start; ) {
    const k = via[at]
    if (k <= -2) {
      hops.unshift({ to: at, edge: -1 })
      at = -2 - k
    } else {
      hops.unshift({ to: at, edge: g.edge[k] })
      at = otherEnd(g, g.edge[k], at)
    }
  }
  return hops
}

function otherEnd(g: Graph, e: number, node: number): number {
  for (let k = g.first[node]; k < g.first[node + 1]; k++) if (g.edge[k] === e) return g.to[k]
  return node
}

function describe(g: Graph, start: number, hops: Hop[], from: LatLng, to: LatLng, kind: Kind): RoadRoute {
  const line: LatLng[] = [from, [g.lat[start], g.lng[start]]]
  const byName = new Map<string, number>()
  let meters = 0
  let hours = 0
  for (const { to, edge } of hops) {
    const next: LatLng = [g.lat[to], g.lng[to]]
    const length = edge < 0 ? distance(line[line.length - 1], next) : g.meters[edge]
    line.push(next)
    meters += length
    hours += length / 1000 / (kind === 'walk' ? WALK_SPEED : g.speed[edge])
    const name = edge < 0 ? '' : g.names[g.name[edge]]
    if (name) byName.set(name, (byName.get(name) ?? 0) + length)
  }
  const ends = distance(line[0], line[1]) + distance(line[line.length - 1], to)
  line.push(to)
  meters += ends
  hours += ends / 1000 / (kind === 'walk' ? WALK_SPEED : 12)
  const main = Math.max(700, meters * 0.12)
  return {
    path: encodePath(simplifyPath(line, 6)),
    meters: Math.round(meters),
    minutes: Math.max(1, Math.round(hours * 60)),
    via: [...byName].filter(([, m]) => m >= main).map(([name]) => name).slice(0, 3),
  }
}

/** The quickest road route, and one alternative when there is a genuinely different one. */
export function roadRoutes(from: LatLng, to: LatLng, kind: Kind, alternatives = kind === 'drive'): RoadRoute[] {
  const g = graph()
  const a = nearestNode(g, from)
  const b = nearestNode(g, to)
  // More than 2 km from any road means the point is out on the water.
  if (!a || !b || a.off > 2000 || b.off > 2000) return []
  if (a.node === b.node) return [describe(g, a.node, [], from, to, kind)]
  const best = search(g, a.node, b.node, kind)
  if (!best) return []
  const routes = [describe(g, a.node, best, from, to, kind)]
  if (alternatives) {
    const used = new Set(best.map((h) => h.edge))
    const other = search(g, a.node, b.node, kind, used)
    if (other) {
      const shared = other.reduce((m, h) => m + (used.has(h.edge) ? g.meters[h.edge] : 0), 0)
      const route = describe(g, a.node, other, from, to, kind)
      if (shared < route.meters * 0.65 && route.minutes <= routes[0].minutes * 1.45) routes.push(route)
    }
  }
  return routes
}

/** The name of the nearest named road, for describing a point someone tapped. */
export function nearestRoad(at: LatLng): string | null {
  const g = graph()
  const hit = nearestNode(g, at)
  if (!hit || hit.off > 400) return null
  const queue: [number, number][] = [[hit.node, 0]]
  const seen = new Set([hit.node])
  while (queue.length && seen.size < 400) {
    const [n, steps] = queue.shift()!
    for (let k = g.first[n]; k < g.first[n + 1]; k++) {
      const name = g.names[g.name[g.edge[k]]]
      if (name) return name
      if (!seen.has(g.to[k]) && steps < 12) {
        seen.add(g.to[k])
        queue.push([g.to[k], steps + 1])
      }
    }
  }
  return null
}
