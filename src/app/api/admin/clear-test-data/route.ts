import { NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST() {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const { data, error } = await db.rpc('clear_test_data')
  return error
    ? NextResponse.json({ error: error.message }, { status: 400 })
    : NextResponse.json(data)
}
