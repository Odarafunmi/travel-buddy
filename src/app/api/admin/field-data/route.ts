import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const { data, error } = await db.rpc('admin_field_observations')
  if (error) return NextResponse.json({ error: error.message }, { status: 403 })
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid review action.' }, { status: 400 })
  const input = body as Record<string, unknown>
  if (typeof input.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id)) {
    return NextResponse.json({ error: 'Choose a valid submission.' }, { status: 400 })
  }
  if (!['reviewed', 'accepted', 'dismissed'].includes(String(input.status))) return NextResponse.json({ error: 'Choose a valid review status.' }, { status: 400 })
  if (input.note !== undefined && input.note !== null && (typeof input.note !== 'string' || input.note.length > 300)) {
    return NextResponse.json({ error: 'The review note must be 300 characters or fewer.' }, { status: 400 })
  }
  const { error } = await db.rpc('review_field_observation', {
    observation: input.id,
    outcome: input.status,
    note: typeof input.note === 'string' ? input.note.trim() : null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
