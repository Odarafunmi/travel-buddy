import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createDatabase, rpc, signUp } from '../tools/local-db.mjs'
import type { PGlite } from '@electric-sql/pglite'

let db: PGlite
let admin: string
beforeAll(async () => { db = await createDatabase({ setupCode: 'LOCAL-ADMIN-6f7c-81b2' }) }, 60_000)
afterAll(async () => { await db.close() })

describe('stage 1: admin and transit database', () => {
  test('only the one-time code can create the single administrator', async () => {
    await expect(signUp(db, { email: 'bad@example.com', password: 'not-used', data: { setup_code: 'WRONG-CODE' } })).rejects.toThrow('That setup code is not right')
    admin = await signUp(db, { email: 'admin@example.com', password: 'not-used', data: { setup_code: 'local admin 6f7c 81b2' } })
    expect(await rpc(db, 'is_admin', {}, admin)).toBe(true)
    expect(await rpc(db, 'is_admin')).toBe(false)
    await expect(signUp(db, { email: 'second@example.com', password: 'not-used', data: { setup_code: 'LOCAL-ADMIN-6f7c-81b2' } })).rejects.toThrow('already has an administrator')
  })

  test('a signed-in but non-admin user cannot change the transit network', async () => {
    const person = randomUUID()
    // Auth normally disallows additional signups after setup. Create an ordinary auth identity
    // directly so this assertion specifically exercises the database's admin RLS boundary.
    await db.exec('alter table auth.users disable trigger all')
    await db.query("insert into auth.users (id,email,password) values ($1,'person@example.com','x')", [person])
    await db.exec('alter table auth.users enable trigger all')
    await expect(rpc(db, 'save_point', { point: { name: 'Nope', lat: 6.5, lng: 3.4 } }, person)).rejects.toThrow('Sign in as the administrator')
  })

  test('draft points and routes stay private; only published facts appear on the public network', async () => {
    const before = await rpc<{ points: unknown[] }>(db, 'network')
    expect(before.points).toHaveLength(0)
    const draft = await rpc(db, 'save_point', { point: { name: 'Hidden test stop', lat: 6.59, lng: 3.38 } }, admin)
    const publicStop = await rpc(db, 'save_point', { point: { name: 'Published test stop', lat: 6.60, lng: 3.39, status: 'published' } }, admin)
    const publicNet = await rpc<{ points: { name: string }[] }>(db, 'network')
    expect(publicNet.points.map((p) => p.name)).toEqual(['Published test stop'])
    const adminNet = await rpc<{ points: unknown[] }>(db, 'network', { drafts: true }, admin)
    expect(adminNet.points).toHaveLength(2)
    expect(String(draft)).not.toBe(String(publicStop))
  })

  test('ground confirmations are counted by distinct dates and stale confirmations are warned on', async () => {
    const a = await rpc(db, 'save_point', { point: { name: 'Confirm A', lat: 6.59, lng: 3.38, status: 'published' } }, admin)
    const b = await rpc(db, 'save_point', { point: { name: 'Confirm B', lat: 6.60, lng: 3.39, status: 'published' } }, admin)
    const id = await rpc(db, 'save_leg', { leg: { from: a, to: b, vehicle: 'danfo', fare: [250, 350], minutes: 12, status: 'published' } }, admin)
    await rpc(db, 'confirm_leg', { leg: id, confirmed_on: '2026-12-20', verifier: 'Tester', method: 'rode' }, admin)
    const confidence = async () => (await db.query('select state from public.leg_confidence($1)', [id])).rows[0] as { state: string }
    expect((await confidence()).state).toBe('once')
    await rpc(db, 'confirm_leg', { leg: id, confirmed_on: '2026-12-21', verifier: 'Tester', method: 'at_stop' }, admin)
    expect((await confidence()).state).toBe('verified')
    await db.query('delete from public.verifications where leg_id = $1', [id])
    await rpc(db, 'confirm_leg', { leg: id, confirmed_on: '2026-04-01', verifier: 'Tester', method: 'rode' }, admin)
    expect((await confidence()).state).toBe('old')
  })

  test('a route request keeps no exact location: it rounds and groups coordinates into 500 m cells', async () => {
    await rpc(db, 'request_route', { origin: 'Alpha', destination: 'Beta', o_lat: 6.59831, o_lng: 3.38631, d_lat: 6.619, d_lng: 3.504 })
    await rpc(db, 'request_route', { origin: 'Alpha', destination: 'Beta', o_lat: 6.59833, o_lng: 3.38633, d_lat: 6.619, d_lng: 3.504 })
    const { rows } = await db.query('select count, extensions.st_y(origin_at::extensions.geometry) lat from public.route_requests')
    expect(rows).toHaveLength(1)
    expect((rows[0] as { count: number }).count).toBe(2)
    expect((rows[0] as { lat: number }).lat).toBeCloseTo(6.6, 2)
  })

  test('anonymous field observations stay private and only admins can curate them', async () => {
    const observation = await rpc(db, 'submit_field_observation', {
      p_segments: [{ from: 'Ketu', to: 'Oshodi', vehicle: 'yellow_bus', farePaid: 500, minutes: 25, call: 'Oshodi!', notes: 'Rider supplied' }],
      p_context_note: 'Submitted voluntarily',
    })
    await expect(rpc(db, 'submit_field_observation', { p_segments: [], p_context_note: '' })).rejects.toThrow('one and eight')
    await expect(rpc(db, 'admin_field_observations')).rejects.toThrow('permission denied')
    const fieldData = await rpc<{ items: { id: string; status: string; segments: { vehicle: string }[] }[] }>(db, 'admin_field_observations', {}, admin)
    expect(fieldData.items).toHaveLength(1)
    expect(fieldData.items[0]).toMatchObject({ id: observation, status: 'submitted', segments: [{ vehicle: 'yellow_bus' }] })
    await rpc(db, 'review_field_observation', { observation, outcome: 'accepted', note: 'Ready for manual review' }, admin)
    const afterReview = await rpc<{ items: { status: string; adminNote: string }[] }>(db, 'admin_field_observations', {}, admin)
    expect(afterReview.items[0]).toMatchObject({ status: 'accepted', adminNote: 'Ready for manual review' })
  })

  test('transit legs have fares, one direction, GTFS trip grouping and test-data labels', async () => {
    const a = await rpc(db, 'save_point', { point: { name: 'GTFS A', lat: 6.59, lng: 3.38, status: 'published', test: true } }, admin)
    const b = await rpc(db, 'save_point', { point: { name: 'GTFS B', lat: 6.60, lng: 3.39, status: 'published', test: true } }, admin)
    const id = await rpc(db, 'save_leg', { leg: { from: a, to: b, vehicle: 'keke', fare: [150, 200], minutes: 9, status: 'published', corridor: 'Test corridor', direction: 1, order: 2, test: true } }, admin)
    const { rows } = await db.query('select l.fare_min,l.fare_max,t.direction,l.trip_order,r.name,l.is_test from public.legs l join public.trips t on t.id=l.trip_id join public.routes r on r.id=t.route_id where l.id=$1', [id])
    expect(rows[0]).toMatchObject({ fare_min: 150, fare_max: 200, direction: 1, trip_order: 2, name: 'Test corridor', is_test: true })
    expect(await rpc(db, 'clear_test_data', {}, admin)).toMatchObject({ points: 2, legs: 1 })
  })
})
