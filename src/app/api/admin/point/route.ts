import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const db = await supabaseServer(); if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const input = await req.json().catch(() => null); if (!input) return NextResponse.json({ error: 'Invalid stop.' }, { status: 400 })
  const { data, error } = await db.rpc('save_point', { point: input })
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ id: data })
}
