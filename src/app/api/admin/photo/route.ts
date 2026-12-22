import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase/server'
export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  const db = await supabaseServer()
  if (!db) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 })
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const form = await req.formData()
  const file = form.get('photo')
  if (!(file instanceof File) || !['image/webp', 'image/jpeg'].includes(file.type) || file.size > 1_048_576) return NextResponse.json({ error: 'Choose a WebP or JPEG image under 1 MB.' }, { status: 400 })
  const path = `${randomUUID()}.${file.type === 'image/webp' ? 'webp' : 'jpg'}`
  const { error } = await db.storage.from('landmarks').upload(path, file, { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ path: db.storage.from('landmarks').getPublicUrl(path).data.publicUrl })
}
