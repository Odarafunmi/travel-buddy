/**
 * Builds the built-in Lagos map from open data. Nothing here touches Google.
 *
 *   node scripts/map-data/build.mjs <roads.geojson> <water.json>
 *
 * Inputs (the first two are large, so they are not committed):
 *   roads.geojson  OpenStreetMap highways for Lagos State, with `highway`, `name` and `LGA_name`.
 *                  github.com/obehi1/lagos-road-risk → Roads_Dashboard.geojson
 *   water.json     OpenStreetMap shorelines, rail and ferry lines, in km from 6.5 N, 3.4 E.
 *                  github.com/0xEmmo/third-mainland → public/data/lagos.json
 *   places.json    Licensed OSM place names and MIT-licensed Lagos ward centroids.
 *
 * Outputs:
 *   public/map/base.json         water, boundary, main roads, rail, labels. Always loaded.
 *   public/map/t/<z>-<x>-<y>.json  finer streets, loaded as the reader zooms in.
 *   data/road-graph.json         routable graph for the driving estimate (server only).
 *   data/places.json             streets and areas for search (server only).
 *
 * Map data is provisional. The shoreline and major road-file licensing must be cleared before release.
 * See public/map/LICENSE.txt and docs/DATA_SOURCES.md.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const [roadsFile, waterFile] = process.argv.slice(2)
if (!roadsFile || !waterFile) {
  console.error('usage: build.mjs <roads.geojson> <water.json>')
  process.exit(1)
}
const ROOT = new URL('../../', import.meta.url)
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))

/* ---------- geometry helpers (points are [lng, lat]) ---------- */

const M_LAT = 110574
const M_LNG = 111320 * Math.cos((6.55 * Math.PI) / 180)
const dist = (a, b) => Math.hypot((a[0] - b[0]) * M_LNG, (a[1] - b[1]) * M_LAT)

/** Google's encoded polyline format, precision 5. */
function encode(line) {
  let out = ''
  let pLat = 0
  let pLng = 0
  const put = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63)
      v >>= 5
    }
    out += String.fromCharCode(v + 63)
  }
  for (const [lng, lat] of line) {
    const a = Math.round(lat * 1e5)
    const b = Math.round(lng * 1e5)
    put(a - pLat)
    put(b - pLng)
    pLat = a
    pLng = b
  }
  return out
}

/** Douglas–Peucker, tolerance in metres. */
function simplify(line, tol) {
  if (line.length < 3) return line
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const stack = [[0, line.length - 1]]
  while (stack.length) {
    const [s, e] = stack.pop()
    let worst = 0
    let at = -1
    for (let i = s + 1; i < e; i++) {
      const d = toSegment(line[i], line[s], line[e]).d
      if (d > worst) [worst, at] = [d, i]
    }
    if (worst > tol) {
      keep[at] = 1
      stack.push([s, at], [at, e])
    }
  }
  return line.filter((_, i) => keep[i])
}

function toSegment(p, a, b) {
  const ax = (a[0] - p[0]) * M_LNG
  const ay = (a[1] - p[1]) * M_LAT
  const bx = (b[0] - p[0]) * M_LNG
  const by = (b[1] - p[1]) * M_LAT
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
  return { d: Math.hypot(ax + t * dx, ay + t * dy), t, point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
}

const tileX = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z)
const tileY = (lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z)
}

/* ---------- load ---------- */

const CLASS = {
  motorway: 'm', trunk: 'm', primary: 'p', secondary: 's', tertiary: 't',
  motorway_link: 'l', trunk_link: 'l', primary_link: 'l', secondary_link: 'l', tertiary_link: 'l',
  unclassified: 'r', residential: 'r', living_street: 'r', service: 'v', track: 'v', busway: 'b',
}
const ways = []
for (const f of read(roadsFile).features) {
  const highway = f.properties.highway
  const cls = CLASS[highway]
  if (!cls) continue
  for (const line of f.geometry.coordinates) {
    const clean = line.filter((p, i) => i === 0 || dist(p, line[i - 1]) > 0.5)
    if (clean.length > 1) ways.push({ cls, highway, name: f.properties.name || '', lga: f.properties.LGA_name || '', line: clean })
  }
}
console.log('ways', ways.length)

const extra = read(waterFile)
const KX = 111.32 * Math.cos((6.5 * Math.PI) / 180)
const unkm = ([x, y]) => [x / KX + 3.4, y / 110.574 + 6.5]
const boundary = read(new URL('data/lagos-boundary.geojson', ROOT)).features.find((f) => f.properties.role === 'display').geometry.coordinates[0]
const places = read(new URL('places.json', import.meta.url))

/* ---------- base layer ---------- */

/** The sea: everything below the state's southern edge, so the coast matches the boundary exactly. */
function sea() {
  const west = boundary.reduce((m, p, i) => (p[0] < boundary[m][0] ? i : m), 0)
  const east = boundary.reduce((m, p, i) => (p[0] > boundary[m][0] ? i : m), 0)
  const walk = (from, to, step) => {
    const out = []
    for (let i = from; ; i = (i + step + boundary.length) % boundary.length) {
      out.push(boundary[i])
      if (i === to) return out
    }
  }
  const a = walk(west, east, 1)
  const b = walk(west, east, -1)
  const mean = (l) => l.reduce((s, p) => s + p[1], 0) / l.length
  // Start from the southern-most western corner so the coast does not climb the border.
  const coast = mean(a) < mean(b) ? a : b
  let start = 0
  for (let i = 0; i < coast.length && coast[i][0] < 2.74; i++) if (coast[i][1] < coast[start][1]) start = i
  let end = coast.length - 1
  for (let i = coast.length - 1; i > 0 && coast[i][0] > 4.3; i--) if (coast[i][1] < coast[end][1]) end = i
  const line = coast.slice(start, end + 1)
  const [l, r] = [line[0], line[line.length - 1]]
  return [[2.3, l[1] - 0.004], ...line, [4.8, r[1] + 0.004], [4.8, 5.9], [2.3, 5.9]]
}

const water = extra.water.slice(1).map((poly) => poly.map((ring) => encode(simplify(ring.map(unkm), 8))))
water.unshift([encode(sea())])

const group = (cls, tol) => ways.filter((w) => w.cls === cls).map((w) => encode(simplify(w.line, tol)))
const line = (id) => encode(extra.corridors[id].line.map(unkm))
const base = {
  attribution: '© OpenStreetMap contributors',
  boundary: encode(boundary),
  water,
  m: group('m', 4),
  p: group('p', 4),
  b: group('b', 4),
  rail: [line('blue-line'), line('red-line')],
  ferry: [line('ferry-ikorodu')],
  labels: places.filter((p) => p[4]).map(([name, , lat, lng, rank]) => [name, +lat.toFixed(4), +lng.toFixed(4), rank]),
}

/* ---------- street tiles ---------- */

rmSync(new URL('public/map/t/', ROOT), { recursive: true, force: true })
mkdirSync(new URL('public/map/t/', ROOT), { recursive: true })

/** Long ways are cut up so each piece belongs to one tile. */
function* pieces(l, max) {
  let start = 0
  let run = 0
  for (let i = 1; i < l.length; i++) {
    run += dist(l[i - 1], l[i])
    if (run > max && i < l.length - 1) {
      yield l.slice(start, i + 1)
      start = i
      run = 0
    }
  }
  yield l.slice(start)
}

const LEVELS = [
  { z: 11, classes: 'stl', max: 4000, tol: 5 },
  { z: 13, classes: 'rv', max: 1500, tol: 2.5 },
]
const index = {}
let bytes = 0
for (const level of LEVELS) {
  const tiles = new Map()
  for (const w of ways) {
    if (!level.classes.includes(w.cls)) continue
    for (const part of pieces(w.line, level.max)) {
      const mid = part[Math.floor(part.length / 2)]
      const from = part[0]
      const c = part.length === 2 ? [(from[0] + mid[0]) / 2, (from[1] + mid[1]) / 2] : mid
      const key = `${level.z}-${tileX(c[0], level.z)}-${tileY(c[1], level.z)}`
      if (!tiles.has(key)) tiles.set(key, {})
      const t = tiles.get(key)
      const enc = encode(simplify(part, level.tol))
      ;(t[w.cls] ??= []).push(w.name ? [enc, w.name] : enc)
    }
  }
  index[level.z] = [...tiles.keys()].map((k) => k.slice(String(level.z).length + 1))
  for (const [key, t] of tiles) {
    const json = JSON.stringify(t)
    bytes += gzipSync(json).length
    writeFileSync(new URL(`public/map/t/${key}.json`, ROOT), json)
  }
  console.log(`z${level.z}: ${tiles.size} tiles`)
}
base.tiles = index
// Names on the main roads are drawn from the longest pieces only.
base.names = [...new Map(
  ways.filter((w) => 'mp'.includes(w.cls) && w.name).map((w) => {
    const len = w.line.reduce((s, p, i) => (i ? s + dist(p, w.line[i - 1]) : 0), 0)
    return [w, len]
  }).sort((a, b) => a[1] - b[1]).map(([w]) => [w.name + '|' + tileX(w.line[0][0], 12) + '|' + tileY(w.line[0][1], 12), [encode(simplify(w.line, 6)), w.name.replace(/^(.*?);.*$/, '$1')]]),
).values()]
const baseJson = JSON.stringify(base)
writeFileSync(new URL('public/map/base.json', ROOT), baseJson)
console.log(`base ${(baseJson.length / 1024) | 0} KB (${(gzipSync(baseJson).length / 1024) | 0} KB gzipped), tiles ${(bytes / 1024) | 0} KB gzipped in total`)

/* ---------- road graph ----------
 * The source was simplified, so most junctions no longer share a vertex. Two repairs:
 * loose ends are tied to the nearest road within SNAP metres, and streets that cross are joined.
 * Motorways are only joined through their slip roads, so flyovers stay flyovers.
 */
const SNAP = 22
const SPEED = { motorway: 62, trunk: 48, primary: 34, secondary: 28, tertiary: 24, motorway_link: 38, trunk_link: 32, primary_link: 26, secondary_link: 22, tertiary_link: 20, unclassified: 20, residential: 14, living_street: 10, service: 10 }
const roads = ways.filter((w) => SPEED[w.highway])
const CELL = 0.002
const cellOf = (v) => Math.floor(v / CELL)
const grid = new Map()
roads.forEach((w, wi) => {
  w.cuts = w.line.map(() => [])
  for (let i = 1; i < w.line.length; i++) {
    const [a, b] = [w.line[i - 1], w.line[i]]
    for (let x = cellOf(Math.min(a[0], b[0])); x <= cellOf(Math.max(a[0], b[0])); x++)
      for (let y = cellOf(Math.min(a[1], b[1])); y <= cellOf(Math.max(a[1], b[1])); y++) {
        const k = x * 100000 + y
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(wi, i)
      }
  }
})
const fast = (w) => w.highway === 'motorway' || w.highway === 'trunk'
const nodeId = new Map()
const nodes = []
const nodeAt = (p) => {
  const k = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`
  if (!nodeId.has(k)) {
    nodeId.set(k, nodes.length)
    nodes.push([Math.round(p[1] * 1e5), Math.round(p[0] * 1e5)])
  }
  return nodeId.get(k)
}
const ends = new Map()
for (const w of roads) for (const p of w.line) {
  const k = nodeAt(p)
  ends.set(k, (ends.get(k) || 0) + 1)
}
let snapped = 0
const extraEdges = []
roads.forEach((w, wi) => {
  for (const p of [w.line[0], w.line[w.line.length - 1]]) {
    if (ends.get(nodeAt(p)) > 1) continue
    let best = null
    for (let x = cellOf(p[0]) - 1; x <= cellOf(p[0]) + 1; x++)
      for (let y = cellOf(p[1]) - 1; y <= cellOf(p[1]) + 1; y++) {
        const bucket = grid.get(x * 100000 + y)
        if (!bucket) continue
        for (let j = 0; j < bucket.length; j += 2) {
          if (bucket[j] === wi) continue
          const o = roads[bucket[j]]
          const hit = toSegment(p, o.line[bucket[j + 1] - 1], o.line[bucket[j + 1]])
          if (hit.d < SNAP && (!best || hit.d < best.d)) best = { ...hit, o, i: bucket[j + 1] }
        }
      }
    if (best) {
      best.o.cuts[best.i].push([best.t, best.point])
      extraEdges.push([p, best.point, w.highway])
      snapped++
    }
  }
})
let crossed = 0
for (const bucket of grid.values()) {
  for (let i = 0; i < bucket.length; i += 2)
    for (let j = i + 2; j < bucket.length; j += 2) {
      const a = roads[bucket[i]]
      const b = roads[bucket[j]]
      if (a === b || fast(a) || fast(b)) continue
      const [p, q, r, s] = [a.line[bucket[i + 1] - 1], a.line[bucket[i + 1]], b.line[bucket[j + 1] - 1], b.line[bucket[j + 1]]]
      const den = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
      if (Math.abs(den) < 1e-14) continue
      const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / den
      const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / den
      if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue
      const x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      a.cuts[bucket[i + 1]].push([t, x])
      b.cuts[bucket[j + 1]].push([u, x])
      crossed++
    }
}
console.log('snapped ends', snapped, 'crossings', crossed)

const adj = new Map()
const edges = []
const names = ['']
const nameIndex = new Map([['', 0]])
const RANK = Object.keys(SPEED)
const link = (a, b, highway, name) => {
  if (a === b) return
  if (!nameIndex.has(name)) nameIndex.set(name, names.push(name) - 1)
  const id = edges.push([a, b, RANK.indexOf(highway), nameIndex.get(name)]) - 1
  for (const [x, y] of [[a, b], [b, a]]) {
    if (!adj.has(x)) adj.set(x, [])
    adj.get(x).push([y, id])
  }
}
for (const w of roads) {
  let prev = nodeAt(w.line[0])
  for (let i = 1; i < w.line.length; i++) {
    for (const [, p] of w.cuts[i].sort((a, b) => a[0] - b[0])) {
      const n = nodeAt(p)
      link(prev, n, w.highway, w.name)
      prev = n
    }
    const n = nodeAt(w.line[i])
    link(prev, n, w.highway, w.name)
    prev = n
  }
}
for (const [a, b, h] of extraEdges) link(nodeAt(a), nodeAt(b), h, '')

// Find the connected pieces.
const comp = new Int32Array(nodes.length).fill(-1)
const sizes = []
for (let s = 0; s < nodes.length; s++) {
  if (comp[s] >= 0) continue
  const c = sizes.push(0) - 1
  const stack = [s]
  comp[s] = c
  while (stack.length) {
    const n = stack.pop()
    sizes[c]++
    for (const [m] of adj.get(n) ?? []) { if (comp[m] < 0) { comp[m] = c; stack.push(m) } }
  }
}
const main = sizes.indexOf(Math.max(...sizes))

// The source stops at the state line, and the Lagos-Badagry Expressway passes through Ogun State
// for about a kilometre at Agbara. Join large pieces back together where their trunk roads meet.
const JOIN = 1500
const point = (n) => [nodes[n][1] / 1e5, nodes[n][0] / 1e5]
const trunkEnds = roads.filter(fast).flatMap((w) => [w.line[0], w.line[w.line.length - 1]]).map(nodeAt)
sizes.forEach((size, c) => {
  if (c === main || size < 1000) return
  let best = null
  for (const a of trunkEnds) if (comp[a] === c)
    for (const b of trunkEnds) if (comp[b] === main) {
      const d = dist(point(a), point(b))
      if (d < JOIN && (!best || d < best.d)) best = { a, b, d }
    }
  if (!best) return
  console.log(`joined a piece of ${size} nodes across ${Math.round(best.d)} m`)
  link(best.a, best.b, 'trunk', '')
  for (let n = 0; n < comp.length; n++) { if (comp[n] === c) comp[n] = main }
})
const kept = comp.reduce((s, c) => s + (c === main ? 1 : 0), 0)
console.log(`graph: ${nodes.length} nodes, ${edges.length} edges, kept ${((kept / nodes.length) * 100).toFixed(1)}%`)

const remap = new Int32Array(nodes.length).fill(-1)
const outNodes = []
let [lastLat, lastLng] = [0, 0]
const order = [...nodes.keys()].filter((n) => comp[n] === main).sort((a, b) => nodes[a][0] - nodes[b][0] || nodes[a][1] - nodes[b][1])
order.forEach((n, i) => {
  remap[n] = i
  outNodes.push(nodes[n][0] - lastLat, nodes[n][1] - lastLng)
  ;[lastLat, lastLng] = nodes[n]
})
const outEdges = []
let last = 0
for (const [a, b, h, nm] of edges.filter((e) => comp[e[0]] === main).map(([a, b, h, nm]) => [remap[a], remap[b], h, nm]).sort((x, y) => x[0] - y[0])) {
  outEdges.push(a - last, b - a, h, nm)
  last = a
}
const graph = JSON.stringify({ speeds: RANK.map((k) => SPEED[k]), names, nodes: outNodes, edges: outEdges })
writeFileSync(new URL('data/road-graph.json', ROOT), graph)
console.log(`road graph ${(graph.length / 1024) | 0} KB`)

/* ---------- search index ---------- */

const LGA = { 'Ibeju Lekki': 'Ibeju-Lekki', 'Eti Osa': 'Eti-Osa', 'Oshodi/Isolo': 'Oshodi-Isolo', 'Ajeromi/Ifelodun': 'Ajeromi-Ifelodun', 'Ifako/Ijaye': 'Ifako-Ijaiye' }
const streets = new Map()
for (const w of ways) {
  if (!w.name || w.cls === 'b') continue
  const k = `${w.name}|${w.lga}`
  const len = w.line.reduce((s, p, i) => (i ? s + dist(p, w.line[i - 1]) : 0), 0)
  const seen = streets.get(k)
  if (!seen || len > seen.len) streets.set(k, { len, p: w.line[Math.floor(w.line.length / 2)] })
}
const search = [
  ...places.map(([name, kind, lat, lng, , alt]) => [name, kind, alt ?? '', lat, lng]),
  ...[...streets].map(([k, { p }]) => {
    const [name, lga] = k.split('|')
    return [name, 'street', LGA[lga] ?? lga, +p[1].toFixed(5), +p[0].toFixed(5)]
  }),
]
writeFileSync(new URL('data/places.json', ROOT), JSON.stringify(search))
console.log('search entries', search.length)
