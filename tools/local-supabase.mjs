/**
 * Runs the app's database on this machine, so the app can be developed and tested offline.
 *
 *   npm run db:local            → http://localhost:54321, with the test corridor loaded
 *   admin setup code            → LOCAL-CODE
 *
 * It answers only the calls this app makes to Supabase. Data is lost when it stops.
 */
import { createServer } from 'node:http'
import { createDatabase, rpc, signUp } from './local-db.mjs'

const PORT = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321)
const db = await createDatabase({ seed: true, setupCode: 'LOCAL-CODE' })
const photos = new Map()

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = (user) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', exp })}.local`
  return { access_token, refresh_token: user.id, token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { ...user, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } }
}
const uidOf = (req) => {
  try {
    return JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url')).sub ?? null
  } catch {
    return null
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local')
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks)
  const body = () => (raw.length ? JSON.parse(raw) : {})
  const send = (status, data) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' })
    res.end(data === undefined ? undefined : JSON.stringify(data))
  }
  if (req.method === 'OPTIONS') return send(204)
  try {
    const fn = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)
    if (fn) {
      const args = req.method === 'GET' ? Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')) : body()
      const result = await rpc(db, fn[1], args, uidOf(req))
      return result === undefined ? send(204) : send(200, result)
    }
    if (url.pathname === '/auth/v1/signup') {
      const { email, password, data } = body()
      try {
        const id = await signUp(db, { email, password, data })
        return send(200, session({ id, email }))
      } catch {
        return send(500, { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' })
      }
    }
    if (url.pathname === '/auth/v1/token') {
      const { email, password, refresh_token } = body()
      const { rows } = refresh_token
        ? await db.query('select id, email from auth.users where id = $1', [refresh_token])
        : await db.query('select id, email from auth.users where email = $1 and password = $2', [email, password])
      return rows[0] ? send(200, session(rows[0])) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (url.pathname === '/auth/v1/user') {
      const { rows } = await db.query('select id, email from auth.users where id = $1', [uidOf(req)])
      if (!rows[0]) return send(401, { code: 401, msg: 'Not signed in' })
      if (req.method === 'PUT' && body().password) await db.query('update auth.users set password = $2 where id = $1', [rows[0].id, body().password])
      return send(200, { ...rows[0], aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' })
    }
    if (url.pathname === '/auth/v1/logout') return send(204)
    const photo = url.pathname.match(/^\/storage\/v1\/object\/(public\/)?landmarks\/(.+)$/)
    if (photo?.[1] && photos.has(photo[2])) {
      res.writeHead(200, { 'content-type': photos.get(photo[2]).type, 'access-control-allow-origin': '*' })
      return res.end(photos.get(photo[2]).data)
    }
    if (photo && !photo[1] && uidOf(req)) {
      // The browser sends the photo as a form; the file is the part that has its own content type.
      const form = await new Response(raw, { headers: { 'content-type': req.headers['content-type'] } }).formData().catch(() => null)
      const file = form ? [...form.values()].find((v) => typeof v !== 'string') : null
      photos.set(photo[2], { type: file?.type ?? req.headers['content-type'], data: file ? Buffer.from(await file.arrayBuffer()) : raw })
      return send(200, { Key: `landmarks/${photo[2]}`, path: photo[2], Id: 'local' })
    }
    send(404, { message: 'Not found' })
  } catch (e) {
    send(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message })
  }
}).listen(PORT, '0.0.0.0', () => console.log(`Local Supabase on http://localhost:${PORT}`))
