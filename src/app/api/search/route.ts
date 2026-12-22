import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { inLagos } from '@/lib/lagos'


type SearchRow = [name: string, kind: 'area' | 'place' | 'street', context: string, lat: number, lng: number]
type SearchResult = { name: string; lat: number; lng: number; detail?: string; kind: string; score: number }
let index: SearchRow[] | undefined
async function load() {
  if (!index) index = JSON.parse(await readFile(join(process.cwd(), 'data/places.json'), 'utf8'))
  return index!
}
const clean = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim().replace(/\s+/g, ' ')

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
  if (q.length < 2 || q.length > 100) return NextResponse.json([])
  const term = clean(q)
  const rows = await load()
  const result: SearchResult[] = []
  for (const [name, kind, context, lat, lng] of rows) {
    if (!inLagos([lat, lng])) continue
    const title = clean(name)
    const ctx = clean(context)
    let score = title === term ? 0 : title.startsWith(term) ? 1 : title.includes(term) ? 2 : ctx.includes(term) ? 3 : Infinity
    if (!Number.isFinite(score)) {
      const words = term.split(' ')
      if (words.length > 1 && words.every((w) => title.includes(w))) score = 4
      else continue
    }
    result.push({ name, lat, lng, detail: [kind === 'street' ? 'Street' : kind === 'place' ? 'Landmark' : 'Area', context].filter(Boolean).join(' · '), kind, score })
  }
  result.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
  return NextResponse.json(result.slice(0, 8), { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } })
}
