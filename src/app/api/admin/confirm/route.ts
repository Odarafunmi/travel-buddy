import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const db = await supabaseServer(); if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const x = await req.json().catch(() => null); if (!x) return NextResponse.json({ error: 'Invalid confirmation.' }, { status: 400 })
  const { error } = x.remove ? await db.rpc('remove_confirmation', { confirmation: x.id }) : await db.rpc('confirm_leg', { leg: x.leg, confirmed_on: x.date, verifier: x.verifier, method: x.method, note: x.note ?? null })
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true })
}
