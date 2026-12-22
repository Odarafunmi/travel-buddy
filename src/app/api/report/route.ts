import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const input = await req.json().catch(() => null)
  if (!input || !['wrong_fare', 'moved_stop', 'closed_route', 'other'].includes(input.kind)) return NextResponse.json({ error: 'Choose what needs fixing.' }, { status: 400 })
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Reports are not available yet. Please try again later.' }, { status: 503 })
  const { error } = await db.rpc('submit_report', { leg: input.leg ?? null, point: input.point ?? null, kind: input.kind, message: String(input.message ?? '').slice(0, 500) })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
