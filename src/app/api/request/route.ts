import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
import { inLagos } from '@/lib/lagos'
import type { LatLng } from '@/lib/types'

export const dynamic = 'force-dynamic'
const valid = (v: unknown): v is LatLng => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
export async function POST(req: NextRequest) {
  const input = await req.json().catch(() => null)
  if (!input || !valid(input.from) || !valid(input.to) || !inLagos(input.from) || !inLagos(input.to)) return NextResponse.json({ error: 'Choose two places inside Lagos.' }, { status: 422 })
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Route requests are not available yet.' }, { status: 503 })
  // The database rounds both coordinates to ~500 m cells and does not retain movement history.
  const { error } = await db.rpc('request_route', { origin: String(input.origin).slice(0, 80), destination: String(input.destination).slice(0, 80), o_lat: input.from[0], o_lng: input.from[1], d_lat: input.to[0], d_lng: input.to[1] })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
