import { NextRequest, NextResponse } from 'next/server'
import { roadRoutes } from '@/lib/roads'
import { inLagos } from '@/lib/lagos'
import type { LatLng } from '@/lib/types'

export const dynamic = 'force-dynamic'

const valid = (v: unknown): v is LatLng => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
export async function POST(req: NextRequest) {
  const input = await req.json().catch(() => null)
  if (!input || !valid(input.from) || !valid(input.to)) return NextResponse.json({ error: 'Choose both a start and a destination.' }, { status: 400 })
  if (!inLagos(input.from) || !inLagos(input.to)) return NextResponse.json({ error: 'Travel buddy covers Lagos State only. Choose a place inside Lagos.' }, { status: 422 })
  const routes = roadRoutes(input.from, input.to, 'drive')
  if (!routes.length) return NextResponse.json({ error: 'We couldn’t find a road route between these places.' }, { status: 404 })
  return NextResponse.json({ routes, source: 'provisional-road-network', traffic: false })
}
