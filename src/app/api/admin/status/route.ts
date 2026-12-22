import { NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function GET() {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ configured: false, exists: false, admin: false })
  const [{ data: userData }, { data: exists, error }] = await Promise.all([db.auth.getUser(), db.rpc('admin_exists')])
  if (error) return NextResponse.json({ configured: true, migrations: false, exists: false, admin: false })
  const { data: admin } = userData.user ? await db.rpc('is_admin') : { data: false }
  return NextResponse.json({ configured: true, migrations: true, exists, admin: !!admin, email: admin ? userData.user?.email : null })
}
