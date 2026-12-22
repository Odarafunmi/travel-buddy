import type { LatLng } from './types'

const M_LAT = 110574
const mLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

/** Straight-line distance in metres. Accurate to well under 1% across Lagos. */
export function distance(a: LatLng, b: LatLng): number {
  return Math.hypot((a[1] - b[1]) * mLng((a[0] + b[0]) / 2), (a[0] - b[0]) * M_LAT)
}

export function pathLength(path: readonly LatLng[]): number {
  let m = 0
  for (let i = 1; i < path.length; i++) m += distance(path[i - 1], path[i])
  return m
}

/** Google's encoded polyline format, precision 5. */
export function encodePath(path: readonly LatLng[]): string {
  let out = ''
  let [py, px] = [0, 0]
  const put = (v: number) => {
    v = v < 0 ? ~(v << 1) : v << 1
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63)
      v >>= 5
    }
    out += String.fromCharCode(v + 63)
  }
  for (const [lat, lng] of path) {
    const [y, x] = [Math.round(lat * 1e5), Math.round(lng * 1e5)]
    put(y - py)
    put(x - px)
    ;[py, px] = [y, x]
  }
  return out
}

export function decodePath(text: string): LatLng[] {
  const out: LatLng[] = []
  let [y, x, i] = [0, 0, 0]
  const next = () => {
    let [shift, value, byte] = [0, 0, 0]
    do {
      byte = text.charCodeAt(i++) - 63
      value |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)
    return value & 1 ? ~(value >> 1) : value >> 1
  }
  while (i < text.length) {
    y += next()
    x += next()
    out.push([y / 1e5, x / 1e5])
  }
  return out
}

/** Closest point on a path, how far away it is, and how far along the path it sits. */
export function nearestOnPath(p: LatLng, path: readonly LatLng[]): { point: LatLng; off: number; along: number } {
  const kx = mLng(p[0])
  let best = { point: path[0], off: distance(p, path[0]), along: 0 }
  let run = 0
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]]
    const ax = (a[1] - p[1]) * kx
    const ay = (a[0] - p[0]) * M_LAT
    const dx = (b[1] - a[1]) * kx
    const dy = (b[0] - a[0]) * M_LAT
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    const off = Math.hypot(ax + t * dx, ay + t * dy)
    const len = Math.sqrt(len2)
    if (off < best.off) best = { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], off, along: run + len * t }
    run += len
  }
  return best
}

/** Douglas–Peucker, tolerance in metres. Keeps recorded traces small. */
export function simplifyPath(path: readonly LatLng[], tolerance: number): LatLng[] {
  if (path.length < 3) return [...path]
  const keep = new Uint8Array(path.length)
  keep[0] = keep[path.length - 1] = 1
  const stack: [number, number][] = [[0, path.length - 1]]
  while (stack.length) {
    const [s, e] = stack.pop()!
    let [worst, at] = [0, -1]
    for (let i = s + 1; i < e; i++) {
      const d = nearestOnPath(path[i], [path[s], path[e]]).off
      if (d > worst) [worst, at] = [d, i]
    }
    if (worst > tolerance) {
      keep[at] = 1
      stack.push([s, at], [at, e])
    }
  }
  return path.filter((_, i) => keep[i])
}

export function insidePolygon([lat, lng]: LatLng, ring: readonly LatLng[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ay, ax] = ring[i]
    const [by, bx] = ring[j]
    if (ay > lat !== by > lat && lng < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}
