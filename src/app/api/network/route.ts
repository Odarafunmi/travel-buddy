import { NextResponse } from 'next/server'
import { supabaseServer, EMPTY_NETWORK } from '@/lib/supabase/server'
import type { Network } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = await supabaseServer()
  if (!supabase) return NextResponse.json(EMPTY_NETWORK)
  const { data, error } = await supabase.rpc('network', { drafts: false })
  if (error) {
    console.error('network:', error.message)
    return NextResponse.json(EMPTY_NETWORK, { headers: { 'X-Travel-Buddy-Data': 'not-ready' } })
  }
  return NextResponse.json(data as Network, { headers: { 'Cache-Control': 'private, max-age=45, stale-while-revalidate=120' } })
}
