export const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

export function fareRange([min, max]: readonly [number, number]): string {
  if (max === 0) return 'Free'
  return min === max ? naira(min) : `${naira(min)}–${max.toLocaleString('en-NG')}`
}

export function meters(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`
}

export function minutes(total: number): string {
  const m = Math.max(1, Math.round(total))
  if (m < 60) return `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
}

/** '2026-12-20' → '20 Dec 2026' */
export function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-NG')} ${n === 1 ? one : many}`
