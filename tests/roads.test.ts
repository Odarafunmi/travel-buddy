import { expect, test } from 'vitest'
import { decodePath, pathLength } from '@/lib/geo'
import { nearestRoad, roadRoutes } from '@/lib/roads'
import type { LatLng } from '@/lib/types'

const trips: [string, LatLng, LatLng][] = [
  ['Ketu → Ikorodu', [6.5984, 3.3864], [6.6191, 3.5042]],
  ['Lekki → Ikeja', [6.4414, 3.4704], [6.6017, 3.3516]],
  ['Yaba → Victoria Island', [6.5068, 3.3755], [6.43, 3.4259]],
  ['Badagry → Epe', [6.4167, 2.8846], [6.5857, 3.9757]],
  ['Oshodi → Ajah', [6.5571, 3.3495], [6.4694, 3.5624]],
  ['Festac → Yaba', [6.4683, 3.2839], [6.5068, 3.3755]],
]
test('print', () => {
  for (const [name, a, b] of trips) {
    const t = Date.now()
    const r = roadRoutes(a, b, 'drive')
    console.log(name, Date.now() - t, 'ms', r.map((x) => `${(x.meters / 1000).toFixed(1)}km ${x.minutes}min via ${x.via.join(', ')} [${decodePath(x.path).length} pts, ${(pathLength(decodePath(x.path)) / 1000).toFixed(1)}]`).join('  ||  '))
  }
  const w = roadRoutes([6.6, 3.388], [6.5984, 3.3864], 'walk')
  console.log('walk', w, nearestRoad([6.6119, 3.4155]))
  expect(1).toBe(1)
})
