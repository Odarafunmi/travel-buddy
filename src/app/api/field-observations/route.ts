import { NextRequest, NextResponse } from 'next/server'
import { parseFieldObservation } from '@/lib/field-observations'
import { supabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Field submissions are not configured yet.' }, { status: 503 })
  const body: unknown = await request.json().catch(() => null)
  try {
    const observation = parseFieldObservation(body)
    const { data, error } = await db.rpc('submit_field_observation', {
      p_segments: observation.segments,
      p_context_note: observation.contextNote,
    })
    if (error) {
      console.error('field observation:', error.message)
      if (error.code === 'PGRST202' || error.message.includes('Could not find the function')) {
        return NextResponse.json({ error: 'Field contributions are not enabled on this database yet. Apply the latest Supabase migration, then try again.' }, { status: 503 })
      }
      return NextResponse.json({ error: 'We could not submit this observation right now.' }, { status: 400 })
    }
    return NextResponse.json({ id: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : 'The observation is not valid.' }, { status: 400 })
  }
}
