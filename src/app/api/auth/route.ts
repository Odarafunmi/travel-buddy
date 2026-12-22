import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const input = await req.json().catch(() => null)
  if (!input) return NextResponse.json({ error: 'Please try again.' }, { status: 400 })
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'The database is not configured.' }, { status: 503 })
  if (input.action === 'logout') {
    const { error } = await db.auth.signOut()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }
  if (input.action === 'setup') {
    const email = String(input.email ?? '').trim().toLowerCase()
    const password = String(input.password ?? '')
    const code = String(input.code ?? '')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || code.length < 12) return NextResponse.json({ error: 'Enter a valid email, a password of at least 12 characters and the one-time setup code.' }, { status: 400 })
    const { data: exists, error: checkError } = await db.rpc('admin_exists')
    if (checkError) return NextResponse.json({ error: 'Admin setup is not available yet. Check the database migrations.' }, { status: 503 })
    if (exists) return NextResponse.json({ error: 'The one-time admin setup has already been used. Sign in instead.' }, { status: 409 })
    const { data, error } = await db.auth.signUp({ email, password, options: { data: { setup_code: code } } })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true, needsConfirmation: !data.session })
  }
  if (input.action === 'login') {
    const { error } = await db.auth.signInWithPassword({ email: String(input.email ?? '').trim().toLowerCase(), password: String(input.password ?? '') })
    if (error) return NextResponse.json({ error: error.message }, { status: 401 })
    const { data: admin, error: adminError } = await db.rpc('is_admin')
    if (adminError || !admin) {
      await db.auth.signOut()
      return NextResponse.json({ error: 'This account does not have administrator access.' }, { status: 403 })
    }
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
