'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, Download, FileUp, LogOut, Pencil, Plus, RefreshCw, Route, ShieldCheck, X } from 'lucide-react'
import { POINT_TYPES, VEHICLES } from '@/lib/types'
import type { PointType, Vehicle } from '@/lib/types'
import type { FieldObservationSegment } from '@/lib/field-observations'
import { inLagos } from '@/lib/lagos'

type Status = { configured: boolean; migrations?: boolean; exists: boolean; admin: boolean; email?: string | null }
type AdminPoint = { id: string; name: string; local: string[]; lat: number; lng: number; type: PointType; landmark: string | null; photo?: string | null; status: 'draft' | 'published' | 'archived'; test: boolean }
type AdminLeg = { id: string; from: string; to: string; vehicle: Vehicle; call: string | null; fare: [number, number]; minutes: number; path?: string | null; pathSource?: string | null; notes: string | null; status: 'draft' | 'published' | 'archived'; test: boolean; state: string; confirmed?: string | null; times?: number; corridor?: string | null; operator?: string | null; direction?: number; order?: number; headway?: number | null; firstRun?: string; lastRun?: string }
type AdminReport = { id: string; leg: string | null; point: string | null; type: string; message: string | null; status: 'open' | 'fixed' | 'dismissed'; at: string }
type AdminRequest = { id: string; origin: string; destination: string; count: number; last: string; status: 'open' | 'done' | 'dismissed' }
type AdminVerification = { leg: AdminLeg; date: string; method: 'rode' | 'at_stop' | 'phone' | 'told'; note: string }
type AdminFieldObservation = { id: string; segments: FieldObservationSegment[]; contextNote: string; status: 'submitted' | 'reviewed' | 'accepted' | 'dismissed'; adminNote: string | null; createdAt: string }
type AdminData = { points: AdminPoint[]; legs: AdminLeg[]; reports: AdminReport[]; requests: AdminRequest[]; fieldObservations?: AdminFieldObservation[]; fieldDataError?: string; usage?: { users: number; usersBefore: number; planned: number; started: number; finished: number; repeat: number } }
type AdminTab = 'overview' | 'points' | 'legs' | 'reports' | 'requests' | 'data'

const emptyData: AdminData = { points: [], legs: [], reports: [], requests: [], fieldObservations: [] }
const tabs: { id: AdminTab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'points', label: 'Stops' }, { id: 'legs', label: 'Rides' }, { id: 'reports', label: 'Reports' }, { id: 'requests', label: 'Requests' }, { id: 'data', label: 'Field data' },
]
const pointTypes = Object.keys(POINT_TYPES) as PointType[]
const vehicleTypes = Object.keys(VEHICLES) as Vehicle[]

export function AdminConsole() {
  const [status, setStatus] = useState<Status>({ configured: false, exists: false, admin: false })
  const [data, setData] = useState<AdminData>(emptyData)
  const [authMode, setAuthMode] = useState<'login' | 'setup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<AdminTab>('overview')
  const [pointDraft, setPointDraft] = useState<AdminPoint | 'new' | null>(null)
  const [legDraft, setLegDraft] = useState<AdminLeg | 'new' | null>(null)
  const [verifyDraft, setVerifyDraft] = useState<AdminVerification | null>(null)
  const [fieldSearch, setFieldSearch] = useState('')
  const [fieldFilter, setFieldFilter] = useState<'all' | 'submitted' | 'reviewed' | 'accepted' | 'dismissed'>('all')

  const refresh = useCallback(async () => {
    const s: Status | null = await fetch('/api/admin/status', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
    setStatus(s ?? { configured: false, exists: false, admin: false })
    if (s?.admin) {
      const [d, field] = await Promise.all([
        fetch('/api/admin/data', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
        fetch('/api/admin/field-data', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      ])
      if (d && !d.error) setData({ ...d, fieldObservations: Array.isArray(field?.items) ? field.items : [], fieldDataError: field?.error })
    } else setData(emptyData)
  }, [])
  useEffect(() => {
    const id = window.setTimeout(() => { void refresh() }, 0)
    return () => window.clearTimeout(id)
  }, [refresh])

  const post = async (url: string, body: unknown, done: string) => {
    setBusy(true); setError(''); setSuccess('')
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const result: unknown = await response.json().catch(() => null)
      if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? 'The change could not be saved.')
      setSuccess(done); await refresh()
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The change could not be saved.')
      return false
    } finally { setBusy(false) }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setSuccess(''); setBusy(true)
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: authMode, email, password, code }) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'We couldn’t sign you in. Try again.')
      if (authMode === 'setup' && result.needsConfirmation) {
        setSuccess('Check your inbox for the Supabase confirmation email, then return here to sign in.')
        setAuthMode('login'); return
      }
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'We couldn’t sign you in.') }
    finally { setBusy(false) }
  }

  const logout = async () => {
    await fetch('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) })
    setStatus((current) => ({ ...current, admin: false, email: null })); setData(emptyData)
  }

  const savePoint = async (point: Omit<AdminPoint, 'id'> & { id?: string }) => {
    if (!inLagos([point.lat, point.lng])) { setError('Choose coordinates inside Lagos State.'); return }
    const ok = await post('/api/admin/point', point, 'Boarding point saved.')
    if (ok) setPointDraft(null)
  }
  const saveLeg = async (leg: Omit<AdminLeg, 'id' | 'state'> & { id?: string }) => {
    if (leg.from === leg.to) { setError('Choose different start and end stops.'); return }
    if (!data.points.some((p) => p.id === leg.from) || !data.points.some((p) => p.id === leg.to)) { setError('Select both stops from the saved list.'); return }
    const ok = await post('/api/admin/leg', leg, 'Ride saved.')
    if (ok) setLegDraft(null)
  }
  const verifyLeg = async (verification: AdminVerification) => {
    const ok = await post('/api/admin/confirm', { leg: verification.leg.id, date: verification.date, verifier: status.email || 'Administrator', method: verification.method, note: verification.note.trim() || null }, 'Verification record added.')
    if (ok) setVerifyDraft(null)
  }
  const closeItem = async (kind: 'report' | 'request', id: string, outcome: string) => {
    await post('/api/admin/close', { kind, id, outcome }, kind === 'report' ? 'Report status updated.' : 'Route request status updated.')
  }
  const reviewFieldObservation = async (item: AdminFieldObservation, status: 'reviewed' | 'accepted' | 'dismissed') => {
    await post('/api/admin/field-data', { id: item.id, status }, status === 'accepted' ? 'Accepted for manual route curation.' : status === 'reviewed' ? 'Marked for further review.' : 'Field submission dismissed.')
  }
  const exportFieldObservations = () => {
    const items = data.fieldObservations ?? []
    const url = URL.createObjectURL(new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'travel-buddy-field-observations.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const exportFieldCsv = () => {
    const rows: (string | number)[][] = [['submission_id', 'status', 'submitted_at', 'segment', 'from', 'to', 'vehicle', 'fare_reported_ngn', 'minutes_estimate', 'call_out', 'segment_note', 'context_note', 'admin_note']]
    for (const item of filteredFieldObservations) for (const [index, segment] of item.segments.entries()) {
      rows.push([item.id, item.status, item.createdAt, index + 1, segment.from, segment.to, segment.vehicle, segment.farePaid, segment.minutes ?? '', segment.call, segment.notes, item.contextNote, item.adminNote ?? ''])
    }
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'travel-buddy-field-observations.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const clearTestData = async () => {
    const count = data.points.filter((point) => point.test).length + data.legs.filter((leg) => leg.test).length
    if (!count || !window.confirm(`Permanently delete all ${count} test-marked stop and ride records? This cannot be undone.`)) return
    await post('/api/admin/clear-test-data', {}, 'Test data removed.')
  }

  const importJson = async (file: File | undefined) => {
    if (!file) return
    setError(''); setSuccess('')
    try {
      const payload: unknown = JSON.parse(await file.text())
      if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { points?: unknown }).points) || !Array.isArray((payload as { legs?: unknown }).legs)) throw new Error('Choose a JSON file with points and legs arrays.')
      const ok = await post('/api/admin/import', payload, 'Import completed.')
      if (!ok) return
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The import file could not be read.') }
  }

  if (!status.admin) return <main className="admin-page"><div className="admin-shell">
    <aside className="admin-aside"><Link className="brand" href="/"><span className="brand-mark"><Route size={18}/></span><span>travel<span className="brand-light"> buddy</span></span></Link>
      <div className="admin-aside-copy"><span className="eyebrow">A SMALL TEAM, A BIG CITY</span><h1>Good routes start with good people.</h1><p>Keep stops and directions clear, current and grounded in local knowledge.</p></div>
      <div className="admin-aside-foot">Lagos, Nigeria <span>·</span> Admin access</div></aside>
    <section className="admin-form-panel"><form className="admin-form" onSubmit={submit}>
      <Link href="/" className="admin-back"><ArrowLeft size={15}/> Back to Travel buddy</Link>
      <span className="eyebrow">PRIVATE ADMIN AREA</span>
      <h2>{authMode === 'setup' ? 'Set up the admin' : 'Welcome back.'}</h2>
      <p>{authMode === 'setup' ? 'Create the one administrator account for this project.' : 'Sign in to manage Travel buddy.'}</p>
      {!status.configured && <div className="form-error">Supabase is not connected. Configure the project URL and publishable key first.</div>}
      {status.configured && status.migrations === false && <div className="form-error">The database setup hasn’t been applied yet.</div>}
      {status.exists && authMode === 'setup' && <div className="form-error">Setup has already been used. Sign in with the administrator account.</div>}
      <label className="form-label" htmlFor="admin-email">Admin email</label><input id="admin-email" className="form-input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"/>
      <label className="form-label" htmlFor="admin-password">Password</label><input id="admin-password" className="form-input" type="password" autoComplete={authMode === 'setup' ? 'new-password' : 'current-password'} required minLength={authMode === 'setup' ? 12 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={authMode === 'setup' ? 'At least 12 characters' : 'Your password'}/>
      {authMode === 'setup' && <><label className="form-label" htmlFor="admin-code">One-time setup code</label><input id="admin-code" className="form-input" type="password" autoComplete="off" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Provided when the project is set up"/><p className="form-note">The first admin account is the only account allowed to edit routes.</p></>}
      {error && <div role="alert" className="form-error">{error}</div>}{success && <div role="status" className="form-success">{success}</div>}
      <button className="primary-button" type="submit" disabled={busy || !status.configured || status.migrations === false || (authMode === 'setup' && status.exists)}>{busy ? <span className="spinner"/> : <ShieldCheck size={16}/ >}{busy ? 'Please wait…' : authMode === 'setup' ? 'Create admin account' : 'Sign in'}<ArrowRight size={16}/></button>
      {status.configured && status.migrations !== false && !status.exists && authMode === 'login' && <p className="form-note">First time here? <button className="text-button" type="button" onClick={() => { setAuthMode('setup'); setError(''); setSuccess('') }}>Set up the administrator</button></p>}
      {authMode === 'setup' && <p className="form-note">Already set up? <button className="text-button" type="button" onClick={() => { setAuthMode('login'); setError(''); setSuccess('') }}>Sign in</button></p>}
    </form></section>
  </div></main>

  const published = data.legs.filter((leg) => leg.status === 'published' && !leg.test).length
  const stale = data.legs.filter((leg) => !leg.test && leg.state === 'old').length
  const testCount = data.points.filter((point) => point.test).length + data.legs.filter((leg) => leg.test).length
  const fieldObservations = data.fieldObservations ?? []
  const fieldQuery = fieldSearch.trim().toLowerCase()
  const filteredFieldObservations = fieldObservations.filter((item) => {
    if (fieldFilter !== 'all' && item.status !== fieldFilter) return false
    if (!fieldQuery) return true
    const details = [item.contextNote, ...item.segments.flatMap((segment) => [segment.from, segment.to, segment.vehicle, segment.call, segment.notes])].join(' ').toLowerCase()
    return details.includes(fieldQuery)
  })
  const renderTab = () => {
    if (tab === 'overview') return <>
      <div className="admin-metrics"><div className="metric-card"><span>Boarding points</span><b>{data.points.filter((point) => !point.test).length}</b><small>{data.points.filter((point) => point.status === 'published' && !point.test).length} published</small></div><div className="metric-card"><span>Published rides</span><b>{published}</b><small>{stale} need reconfirmation</small></div><div className="metric-card"><span>Open reports</span><b>{data.reports.filter((report) => report.status === 'open').length}</b><small>Passenger feedback</small></div><div className="metric-card"><span>Route requests</span><b>{data.requests.filter((request) => request.status === 'open').length}</b><small>Waiting for route data</small></div><div className="metric-card"><span>Field data</span><b>{data.fieldObservations?.filter((item) => item.status === 'submitted').length ?? 0}</b><small>Awaiting review</small></div></div>
      <div className="admin-grid"><article className="admin-card"><h2>Boarding points</h2><p>Latest saved stops and terminals.</p>{data.points.slice(0, 8).map((point) => <div className="admin-list-item" key={point.id}><div><b>{point.name}</b><small>{POINT_TYPES[point.type]}</small></div><span className={`admin-status ${point.status}`}>{point.status}</span></div>)}</article><article className="admin-card"><h2>Public transport rides</h2><p>One direction per saved ride.</p>{data.legs.slice(0, 8).map((leg) => <div className="admin-list-item" key={leg.id}><div><b>{VEHICLES[leg.vehicle].name} · ₦{leg.fare[0]}–₦{leg.fare[1]}</b><small>{pointName(leg.from, data.points)} → {pointName(leg.to, data.points)}</small></div><span className={`admin-status ${leg.status}`}>{leg.status}</span></div>)}</article></div>
    </>
    if (tab === 'points') return <section className="admin-card"><div className="admin-list-heading"><div><h2>Boarding points</h2><p>Create and update stops, landmarks, and publication state.</p></div><button className="primary-button admin-small-action" type="button" onClick={() => setPointDraft('new')}><Plus size={15}/> Add stop</button></div>{data.points.map((point) => <div className="admin-list-item" key={point.id}><div><b>{point.name}</b><small>{POINT_TYPES[point.type]} · {point.lat.toFixed(5)}, {point.lng.toFixed(5)} · {point.landmark || 'No landmark cue'}</small></div><span className={`admin-status ${point.status}`}>{point.status}</span><button className="admin-icon-action" type="button" aria-label={`Edit ${point.name}`} onClick={() => setPointDraft(point)}><Pencil size={14}/></button></div>)}{data.points.length === 0 && <div className="admin-empty">No boarding points yet.</div>}</section>
    if (tab === 'legs') return <section className="admin-card"><div className="admin-list-heading"><div><h2>Ride legs</h2><p>Only publish routes that have been checked and have valid boarding points.</p></div><button className="primary-button admin-small-action" type="button" onClick={() => setLegDraft('new')} disabled={data.points.length < 2}><Plus size={15}/> Add ride</button></div>{data.legs.map((leg) => <div className="admin-list-item" key={leg.id}><div><b>{VEHICLES[leg.vehicle].name} · ₦{leg.fare[0]}–₦{leg.fare[1]}</b><small>{pointName(leg.from, data.points)} → {pointName(leg.to, data.points)} · {leg.state}{leg.confirmed ? ` · checked ${leg.confirmed}` : ''}</small></div><span className={`admin-status ${leg.status}`}>{leg.status}</span>{leg.status !== 'archived' && <button className="admin-icon-action" type="button" aria-label={`Edit ${leg.vehicle} ride`} onClick={() => setLegDraft(leg)}><Pencil size={14}/></button>}<button className="admin-verify-action" type="button" onClick={() => setVerifyDraft({ leg, date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), method: 'rode', note: '' })} disabled={busy}><Check size={14}/> Record check</button></div>)}{data.legs.length === 0 && <div className="admin-empty">No rides yet. Add a leg after creating at least two stops.</div>}</section>
    if (tab === 'reports') return <section className="admin-card"><div className="admin-list-heading"><div><h2>Passenger reports</h2><p>Review reported changes before updating route data.</p></div><span className="admin-badge">{data.reports.filter((report) => report.status === 'open').length} open</span></div>{data.reports.map((report) => <article className="admin-review-card" key={report.id}><div><span className={`admin-status ${report.status}`}>{report.status}</span><b>{report.type.replaceAll('_', ' ')}</b><small>{reportTarget(report, data)}</small><p>{report.message || 'No description provided.'}</p></div>{report.status === 'open' && <div className="admin-review-actions"><button type="button" onClick={() => void closeItem('report', report.id, 'fixed')} disabled={busy}>Mark fixed</button><button type="button" onClick={() => void closeItem('report', report.id, 'dismissed')} disabled={busy}>Dismiss</button></div>}</article>)}{data.reports.length === 0 && <div className="admin-empty">No passenger reports.</div>}</section>
    if (tab === 'requests') return <section className="admin-card"><div className="admin-list-heading"><div><h2>Route requests</h2><p>Prioritize places riders are asking us to cover.</p></div><span className="admin-badge">{data.requests.filter((request) => request.status === 'open').length} open</span></div>{data.requests.map((request) => <article className="admin-review-card" key={request.id}><div><span className={`admin-status ${request.status}`}>{request.status} · {request.count} request{request.count === 1 ? '' : 's'}</span><b>{request.origin} → {request.destination}</b><small>Last asked {request.last}</small></div>{request.status === 'open' && <div className="admin-review-actions"><button type="button" onClick={() => void closeItem('request', request.id, 'done')} disabled={busy}>Mark done</button><button type="button" onClick={() => void closeItem('request', request.id, 'dismissed')} disabled={busy}>Dismiss</button></div>}</article>)}{data.requests.length === 0 && <div className="admin-empty">No route requests yet.</div>}</section>
    return <section className="admin-card"><div className="admin-list-heading"><div><h2>Field data submissions</h2><p>Rider-reported details for manual review. Accepting a submission does not publish a route.</p></div><div className="admin-field-exports"><button className="secondary-button admin-small-action" type="button" onClick={exportFieldCsv} disabled={!filteredFieldObservations.length}><Download size={14}/> CSV</button><button className="secondary-button admin-small-action" type="button" onClick={exportFieldObservations} disabled={!fieldObservations.length}><Download size={14}/> JSON</button></div></div>
      {data.fieldDataError && <p className="form-error" role="alert">Could not load field submissions. Apply the latest database migration, then refresh. <small>{data.fieldDataError}</small></p>}
      <div className="admin-field-toolbar"><input aria-label="Search field submissions" value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} placeholder="Search stops, vehicles, notes…"/><select aria-label="Filter field submissions" value={fieldFilter} onChange={(event) => setFieldFilter(event.target.value as typeof fieldFilter)}><option value="all">All statuses</option><option value="submitted">Submitted</option><option value="reviewed">Needs review</option><option value="accepted">Accepted</option><option value="dismissed">Dismissed</option></select></div>
      {filteredFieldObservations.map((observation) => <article className="admin-review-card admin-field-card" key={observation.id}><div className="admin-field-summary"><span className={`admin-status ${observation.status}`}>{observation.status.replaceAll('_', ' ')}</span><b>{observation.segments[0]?.from ?? 'Unknown'} → {observation.segments.at(-1)?.to ?? 'Unknown'}</b><small>Submitted {new Date(observation.createdAt).toLocaleString()} · {observation.segments.length} segment{observation.segments.length === 1 ? '' : 's'} · anonymous</small>
        <div className="admin-field-segments">{observation.segments.map((segment, index) => <div className="admin-field-segment" key={`${observation.id}-${index}`}><b>{index + 1}. {segment.from} → {segment.to}</b><small>{VEHICLES[segment.vehicle].name} · ₦{segment.farePaid} reported{segment.minutes ? ` · about ${segment.minutes} min` : ''}</small>{(segment.call || segment.notes) && <p>{[segment.call, segment.notes].filter(Boolean).join(' · ')}</p>}</div>)}</div>
        {observation.contextNote && <p>{observation.contextNote}</p>}{observation.adminNote && <small>Review note: {observation.adminNote}</small>}</div>
        {observation.status !== 'dismissed' && <div className="admin-review-actions"><button type="button" onClick={() => void reviewFieldObservation(observation, 'reviewed')} disabled={busy}>Needs review</button><button type="button" onClick={() => void reviewFieldObservation(observation, 'accepted')} disabled={busy}>Accept for curation</button><button type="button" onClick={() => void reviewFieldObservation(observation, 'dismissed')} disabled={busy}>Dismiss</button></div>}
      </article>)}
      {!data.fieldDataError && fieldObservations.length === 0 && <div className="admin-empty">No field submissions yet. New anonymous route observations will appear here for review.</div>}
      {!data.fieldDataError && fieldObservations.length > 0 && filteredFieldObservations.length === 0 && <div className="admin-empty">No field submissions match these filters.</div>}
    </section>
  }

  return <main className="admin-dashboard">
    <header className="admin-topbar"><Link className="brand" href="/"><span className="brand-mark"><Route size={18}/></span><span>travel<span className="brand-light"> buddy</span></span></Link><div className="admin-top-actions"><button className="secondary-button" type="button" onClick={() => void refresh()}><RefreshCw size={14}/> Refresh</button><button className="secondary-button" type="button" onClick={logout}><LogOut size={14}/> Sign out</button></div></header>
    <section className="admin-content"><div className="admin-title"><div><span className="eyebrow">YOUR ROUTE DESK</span><h1>Manage Lagos route data.</h1><p>Signed in as {status.email ?? 'administrator'}</p></div><span className="admin-badge"><span className="status-pulse"/> Administrator</span></div>
      <nav className="admin-section-tabs" aria-label="Admin sections">{tabs.map((item) => <button type="button" key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}{item.id === 'reports' && data.reports.some((report) => report.status === 'open') ? ` · ${data.reports.filter((report) => report.status === 'open').length}` : item.id === 'data' && data.fieldObservations?.some((observation) => observation.status === 'submitted') ? ` · ${data.fieldObservations.filter((observation) => observation.status === 'submitted').length}` : ''}</button>)}</nav>
      {error && <p className="form-error" role="alert">{error}</p>}{success && <p className="form-success" role="status">{success}</p>}
      {renderTab()}
      {tab === 'overview' && <div className="admin-data-notice"><span><b>Test data stays clearly marked.</b> Test-marked route details are labelled for passengers and must be removed before launch. {testCount > 0 ? `${testCount} test records remain.` : 'No test-marked stops or rides remain.'}</span>{testCount > 0 && <button className="admin-cleanup-action" type="button" onClick={() => void clearTestData()} disabled={busy}>Remove test data</button>}</div>}
      <div className="admin-import"><label htmlFor="admin-import-json"><FileUp size={15}/> Import points and rides from JSON</label><input id="admin-import-json" type="file" accept="application/json,.json" onChange={(event) => { void importJson(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} disabled={busy}/><a href="data:application/json;charset=utf-8,%7B%22points%22%3A%5B%5D%2C%22legs%22%3A%5B%5D%7D" download="travel-buddy-import-template.json"><Download size={13}/> Template</a></div>
    </section>
    {pointDraft && <PointEditor value={pointDraft === 'new' ? null : pointDraft} busy={busy} onCancel={() => setPointDraft(null)} onSave={savePoint}/>}
    {legDraft && <LegEditor value={legDraft === 'new' ? null : legDraft} points={data.points} busy={busy} onCancel={() => setLegDraft(null)} onSave={saveLeg}/>}
    {verifyDraft && <VerificationEditor value={verifyDraft} points={data.points} verifier={status.email || 'Administrator'} busy={busy} onCancel={() => setVerifyDraft(null)} onSave={verifyLeg}/>}
  </main>
}

function csvCell(value: string | number) { return `"${String(value).replace(/"/g, '""')}"` }
function pointName(id: string, points: AdminPoint[]) { return points.find((point) => point.id === id)?.name ?? 'Unknown stop' }
function reportTarget(report: AdminReport, data: AdminData) {
  if (report.leg) {
    const leg = data.legs.find((item) => item.id === report.leg)
    return leg ? `${pointName(leg.from, data.points)} → ${pointName(leg.to, data.points)} · ${VEHICLES[leg.vehicle].name}` : 'Ride record no longer available'
  }
  return report.point ? pointName(report.point, data.points) : 'Related route data unavailable'
}

function PointEditor({ value, busy, onCancel, onSave }: { value: AdminPoint | null; busy: boolean; onCancel: () => void; onSave: (point: Omit<AdminPoint, 'id'> & { id?: string }) => void }) {
  const [name, setName] = useState(value?.name ?? '')
  const [local, setLocal] = useState(value?.local.join(', ') ?? '')
  const [lat, setLat] = useState(value ? String(value.lat) : '')
  const [lng, setLng] = useState(value ? String(value.lng) : '')
  const [type, setType] = useState<PointType>(value?.type ?? 'bus_stop')
  const [landmark, setLandmark] = useState(value?.landmark ?? '')
  const [status, setStatus] = useState<AdminPoint['status']>(value?.status ?? 'draft')
  const [test, setTest] = useState(value?.test ?? false)
  return <div className="admin-editor-backdrop"><form className="admin-editor" onSubmit={(event) => { event.preventDefault(); onSave({ ...(value ? { id: value.id } : {}), name: name.trim(), local: local.split(',').map((x) => x.trim()).filter(Boolean), lat: Number(lat), lng: Number(lng), type, landmark: landmark.trim() || null, photo: value?.photo ?? null, status, test }) }}>
    <div className="admin-editor-head"><div><span className="eyebrow">BOARDING POINT</span><h2>{value ? 'Edit stop' : 'Add a stop'}</h2></div><button type="button" aria-label="Close stop form" onClick={onCancel}><X size={18}/></button></div>
    <label>Stop name<input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ketu Bus Stop"/></label>
    <label>Other local names<input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Comma-separated"/></label>
    <div className="admin-form-pair"><label>Latitude<input type="number" required step="any" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="6.60"/></label><label>Longitude<input type="number" required step="any" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="3.39"/></label></div>
    <label>Type<select value={type} onChange={(e) => setType(e.target.value as PointType)}>{pointTypes.map((item) => <option value={item} key={item}>{POINT_TYPES[item]}</option>)}</select></label>
    <label>Landmark / boarding cue<textarea maxLength={300} rows={2} value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Useful wayfinding details"/></label>
    <div className="admin-form-pair"><label>Publication<select value={status} onChange={(e) => setStatus(e.target.value as AdminPoint['status'])}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label><label className="admin-checkbox"><input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)}/> Mark as test data</label></div>
    <p className="admin-editor-hint">Publishing a stop does not verify any connected fares or route instructions.</p>
    <div className="admin-editor-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button" disabled={busy || !name.trim() || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))}>{busy ? 'Saving…' : 'Save stop'}</button></div>
  </form></div>
}

function VerificationEditor({ value, points, verifier, busy, onCancel, onSave }: { value: AdminVerification; points: AdminPoint[]; verifier: string; busy: boolean; onCancel: () => void; onSave: (verification: AdminVerification) => void }) {
  const [date, setDate] = useState(value.date)
  const [method, setMethod] = useState<AdminVerification['method']>(value.method)
  const [note, setNote] = useState(value.note)
  return <div className="admin-editor-backdrop"><form className="admin-editor" onSubmit={(event) => { event.preventDefault(); onSave({ ...value, date, method, note: note.trim() }) }}>
    <div className="admin-editor-head"><div><span className="eyebrow">EVIDENCE RECORD</span><h2>Record a route check</h2></div><button type="button" aria-label="Close verification form" onClick={onCancel}><X size={18}/></button></div>
    <p className="admin-editor-hint">{VEHICLES[value.leg.vehicle].name}: {pointName(value.leg.from, points)} → {pointName(value.leg.to, points)}. Choose what was actually checked; this record affects passenger-facing confidence.</p>
    <label>How was this checked?<select value={method} onChange={(event) => setMethod(event.target.value as AdminVerification['method'])}><option value="rode">Rode the route</option><option value="at_stop">Checked at the stop</option><option value="phone">Confirmed by phone</option><option value="told">Reported by another person</option></select></label>
    <p className="admin-editor-hint">Only “rode the route” and “checked at the stop” count toward ground verification. Phone and third-party reports are recorded but do not establish a ground-verified route.</p>
    <div className="admin-form-pair"><label>Date checked<input type="date" required value={date} onChange={(event) => setDate(event.target.value)}/></label><label>Verifier<input value={verifier} disabled/></label></div>
    <label>What was checked / evidence note<textarea maxLength={300} rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a concise note about the check. Avoid claiming details that were not confirmed."/></label>
    <div className="admin-editor-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save check record'}</button></div>
  </form></div>
}

function LegEditor({ value, points, busy, onCancel, onSave }: { value: AdminLeg | null; points: AdminPoint[]; busy: boolean; onCancel: () => void; onSave: (leg: Omit<AdminLeg, 'id' | 'state'> & { id?: string }) => void }) {
  const [from, setFrom] = useState(value?.from ?? points[0]?.id ?? '')
  const [to, setTo] = useState(value?.to ?? points.find((point) => point.id !== (value?.from ?? points[0]?.id))?.id ?? '')
  const [vehicle, setVehicle] = useState<Vehicle>(value?.vehicle ?? 'yellow_bus')
  const [fareMin, setFareMin] = useState(String(value?.fare[0] ?? ''))
  const [fareMax, setFareMax] = useState(String(value?.fare[1] ?? ''))
  const [minutes, setMinutes] = useState(String(value?.minutes ?? ''))
  const [call, setCall] = useState(value?.call ?? '')
  const [notes, setNotes] = useState(value?.notes ?? '')
  const [corridor, setCorridor] = useState(value?.corridor ?? '')
  const [status, setStatus] = useState<AdminLeg['status']>(value?.status ?? 'draft')
  const [test, setTest] = useState(value?.test ?? false)
  return <div className="admin-editor-backdrop"><form className="admin-editor" onSubmit={(event) => { event.preventDefault(); onSave({ ...(value ? { id: value.id } : {}), from, to, vehicle, fare: [Number(fareMin), Number(fareMax)], minutes: Number(minutes), call: call.trim() || null, notes: notes.trim() || null, path: value?.path ?? null, pathSource: value?.pathSource ?? null, corridor: corridor.trim() || null, operator: value?.operator ?? null, direction: value?.direction ?? 0, order: value?.order ?? 1, headway: value?.headway ?? null, firstRun: value?.firstRun ?? '05:30', lastRun: value?.lastRun ?? '21:30', status, test }) }}>
    <div className="admin-editor-head"><div><span className="eyebrow">ONE DIRECTION</span><h2>{value ? 'Edit ride' : 'Add a ride'}</h2></div><button type="button" aria-label="Close ride form" onClick={onCancel}><X size={18}/></button></div>
    <label>From<select required value={from} onChange={(e) => setFrom(e.target.value)}>{points.filter((point) => point.status !== 'archived').map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label>
    <label>To<select required value={to} onChange={(e) => setTo(e.target.value)}>{points.filter((point) => point.status !== 'archived').map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label>
    <label>Vehicle<select value={vehicle} onChange={(e) => setVehicle(e.target.value as Vehicle)}>{vehicleTypes.map((item) => <option key={item} value={item}>{VEHICLES[item].name}</option>)}</select></label>
    <label>Corridor / route name<input value={corridor} onChange={(e) => setCorridor(e.target.value)} placeholder="e.g. Ketu to Ikorodu"/></label>
    <div className="admin-form-pair"><label>Minimum fare (₦)<input type="number" min="0" step="1" required value={fareMin} onChange={(e) => setFareMin(e.target.value)}/></label><label>Maximum fare (₦)<input type="number" min="0" step="1" required value={fareMax} onChange={(e) => setFareMax(e.target.value)}/></label></div>
    <div className="admin-form-pair"><label>Minutes (estimate)<input type="number" min="1" max="300" required value={minutes} onChange={(e) => setMinutes(e.target.value)}/></label><label>What to call out<input maxLength={120} value={call} onChange={(e) => setCall(e.target.value)} placeholder="e.g. Ikorodu!"/></label></div>
    <label>Boarding notes<textarea maxLength={500} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only verified, rider-useful details"/></label>
    <div className="admin-form-pair"><label>Publication<select value={status} onChange={(e) => setStatus(e.target.value as AdminLeg['status'])}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label><label className="admin-checkbox"><input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)}/> Mark as test data</label></div>
    <p className="admin-editor-hint">This form doesn’t create a road path or ground verification. Keep new or uncertain details as draft/test data until checked.</p>
    <div className="admin-editor-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button" disabled={busy || !from || !to || from === to || Number(fareMax) < Number(fareMin) || Number(minutes) < 1}>{busy ? 'Saving…' : 'Save ride'}</button></div>
  </form></div>
}
