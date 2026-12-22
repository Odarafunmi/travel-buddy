import { NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function GET() {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const { data, error } = await db.rpc('admin_data')
  if (error) return NextResponse.json({ error: error.message }, { status: 403 })
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}
