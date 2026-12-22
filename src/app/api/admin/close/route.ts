import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const db = await supabaseServer(); if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const x = await req.json().catch(() => null); if (!x) return NextResponse.json({ error: 'Invalid item.' }, { status: 400 })
  const { error } = await db.rpc('close_item', { kind: x.kind, item: x.id, outcome: x.outcome })
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true })
}
