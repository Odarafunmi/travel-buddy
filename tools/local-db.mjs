/**
 * A throwaway copy of the Travel buddy database: real Postgres and PostGIS, running inside Node.
 * It applies the same migrations as Supabase, so tests exercise the real SQL and access rules.
 */
import { PGlite } from '@electric-sql/pglite'
import { postgis } from '@electric-sql/pglite-postgis'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

const SUPABASE = new URL('../supabase/', import.meta.url)

/** The parts of a Supabase project that the migrations rely on. */
const PLATFORM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; create schema auth; create schema storage;
  grant usage on schema public, extensions, auth, storage to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`

export async function createDatabase({ seed = false, setupCode } = {}) {
  const db = new PGlite({ extensions: { postgis } })
  await db.exec(PLATFORM)
  for (const file of readdirSync(new URL('migrations/', SUPABASE)).sort()) {
    await db.exec(readFileSync(new URL(`migrations/${file}`, SUPABASE), 'utf8'))
  }
  if (seed) await db.exec(readFileSync(new URL('test-corridor.sql', SUPABASE), 'utf8'))
  if (setupCode) await addSetupCode(db, setupCode)
  return db
}

export const hashCode = (code) => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex')
export const addSetupCode = (db, code) => db.query('insert into private.setup_code (hash) values ($1) on conflict do nothing', [hashCode(code)])

/** What Supabase Auth does on sign-up: insert the user and let the triggers decide. */
export async function signUp(db, { email, password, data = {} }) {
  const id = randomUUID()
  await db.query('insert into auth.users (id, email, password, raw_user_meta_data) values ($1, $2, $3, $4)', [id, email, password, data])
  return id
}

const signatures = new WeakMap()
async function signature(db, name) {
  if (!signatures.has(db)) signatures.set(db, new Map())
  const known = signatures.get(db)
  if (!known.has(name)) {
    const { rows } = await db.query(
      `select t.name, format_type(t.oid, null) as type, p.prorettype = 'void'::regtype as void
       from pg_proc p left join lateral (
         select a.name, u.oid from unnest(p.proargnames) with ordinality a(name, i)
         join unnest(p.proargtypes::oid[]) with ordinality u(oid, i) using (i)
       ) t on true
       where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
      [name],
    )
    if (!rows.length) return null
    known.set(name, { args: Object.fromEntries(rows.filter((r) => r.name).map((r) => [r.name, r.type])), void: rows[0].void })
  }
  return known.get(name)
}

/** Calls a database function the way the Supabase API does: named arguments, as `anon` or a signed-in user. */
export async function rpc(db, name, args = {}, uid = null) {
  const sig = await signature(db, name)
  if (!sig || Object.keys(args).some((k) => !(k in sig.args))) {
    throw Object.assign(new Error(`Could not find the function public.${name}`), { code: 'PGRST202' })
  }
  const keys = Object.keys(args)
  const call = keys.map((k, i) => `"${k}" => $${i + 1}::${sig.args[k]}`).join(', ')
  const values = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]))
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ sub: uid }) : ''])
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    const { rows } = await tx.query(`select public."${name}"(${call}) as result`, values)
    return sig.void ? undefined : rows[0].result
  })
}
