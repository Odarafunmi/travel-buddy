'use client'

import { useState } from 'react'
import { CheckCircle2, Database, Plus, Send, ShieldCheck, Trash2 } from 'lucide-react'
import { VEHICLES, VEHICLE_KEYS } from '@/lib/types'
import type { Vehicle } from '@/lib/types'
import { parseFieldObservation } from '@/lib/field-observations'
import styles from './field-data-hub.module.css'

type DraftSegment = { key: string; from: string; to: string; vehicle: Vehicle; farePaid: string; minutes: string; call: string; notes: string }
const makeSegment = (from = '', key = 'segment-1'): DraftSegment => ({ key, from, to: '', vehicle: 'yellow_bus', farePaid: '', minutes: '', call: '', notes: '' })

export function FieldDataHub() {
  const [segments, setSegments] = useState<DraftSegment[]>([makeSegment()])
  const [contextNote, setContextNote] = useState('')
  const [consented, setConsented] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [sessionSubmissions, setSessionSubmissions] = useState(0)

  const updateSegment = (key: string, patch: Partial<DraftSegment>) => {
    setSegments((current) => current.map((segment) => segment.key === key ? { ...segment, ...patch } : segment))
  }

  const addSegment = () => {
    if (segments.length >= 8) return
    setSegments((current) => [...current, makeSegment(current[current.length - 1]?.to ?? '', crypto.randomUUID())])
  }

  const removeSegment = (key: string) => {
    setSegments((current) => current.length > 1 ? current.filter((segment) => segment.key !== key) : current)
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (!consented) {
      setError('Please confirm that you want to submit this route observation for review.')
      return
    }
    let observation
    try {
      observation = parseFieldObservation({
        segments: segments.map(({ from, to, vehicle, farePaid, minutes, call, notes }) => ({
          from, to, vehicle, farePaid: Number(farePaid), minutes: minutes || null, call, notes,
        })),
        contextNote,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the route details and try again.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/field-observations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(observation),
      })
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? 'This observation could not be submitted. Try again when connected.')
      setSessionSubmissions((count) => count + 1)
      setSegments([makeSegment()])
      setContextNote('')
      setConsented(false)
      setSuccess('Submitted for review. This observation is not yet verified and has not been added to passenger directions.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This observation could not be submitted.')
    } finally {
      setSaving(false)
    }
  }

  return <section className={styles.hub} aria-labelledby="field-data-title">
    <div className={styles.heading}>
      <span className={styles.icon}><Database size={19}/></span>
      <div><span className={styles.eyebrow}>HELP IMPROVE LOCAL ROUTE DATA</span><h2 id="field-data-title">Share a route observation</h2></div>
    </div>
    <p className={styles.intro}>Record the stops, vehicle and fare you personally observed. Our team reviews submissions before using any details in passenger directions.</p>
    <div className={styles.privacy} role="note"><ShieldCheck size={16}/><span><b>Privacy by design.</b> No account, name, trip date or GPS is collected, and there is no movement tracking. The submitted route details and a submission timestamp are retained for review. Nothing is published automatically.</span></div>

    <form className={styles.form} onSubmit={submit}>
      <div className={styles.formHeading}><b>Journey segments</b><span>{segments.length} of 8</span></div>
      {segments.map((segment, index) => <fieldset className={styles.segment} key={segment.key}>
        <legend><span>{String(index + 1).padStart(2, '0')}</span> {index === 0 ? 'First ride or walk' : `Connection ${index + 1}`}</legend>
        <div className={styles.placePair}>
          <label>From<input required minLength={2} maxLength={100} value={segment.from} onChange={(event) => updateSegment(segment.key, { from: event.target.value })} placeholder="Boarding place"/></label>
          <label>To<input required minLength={2} maxLength={100} value={segment.to} onChange={(event) => updateSegment(segment.key, { to: event.target.value })} placeholder="Alighting place"/></label>
        </div>
        <div className={styles.placePair}>
          <label>Vehicle<select value={segment.vehicle} onChange={(event) => updateSegment(segment.key, { vehicle: event.target.value as Vehicle })}>{VEHICLE_KEYS.map((vehicle) => <option value={vehicle} key={vehicle}>{VEHICLES[vehicle].name}</option>)}</select></label>
          <label>Fare paid (₦)<input required type="number" min="0" max="100000" step="1" value={segment.farePaid} onChange={(event) => updateSegment(segment.key, { farePaid: event.target.value })} placeholder="Amount you paid"/></label>
        </div>
        <div className={styles.placePair}>
          <label>Approx. minutes <span>optional</span><input type="number" min="1" max="300" step="1" value={segment.minutes} onChange={(event) => updateSegment(segment.key, { minutes: event.target.value })} placeholder="Observed duration"/></label>
          <label>Vehicle call-out <span>optional</span><input maxLength={120} value={segment.call} onChange={(event) => updateSegment(segment.key, { call: event.target.value })} placeholder="What the conductor called"/></label>
        </div>
        <label className={styles.fullLabel}>Boarding cue or other useful note <span>optional · max 300 characters</span><textarea maxLength={300} rows={2} value={segment.notes} onChange={(event) => updateSegment(segment.key, { notes: event.target.value })} placeholder="A landmark or detail that would help another passenger find the boarding point"/></label>
        {segments.length > 1 && <button className={styles.remove} type="button" onClick={() => removeSegment(segment.key)}><Trash2 size={13}/> Remove segment</button>}
      </fieldset>)}
      {segments.length < 8 && <button type="button" className={styles.add} onClick={addSegment}><Plus size={15}/> Add another segment</button>}
      <label className={styles.fullLabel}>Anything else to tell the review team? <span>optional · max 300 characters</span><textarea maxLength={300} rows={2} value={contextNote} onChange={(event) => setContextNote(event.target.value)} placeholder="Keep it about the route; please don’t include names, phone numbers or personal details"/></label>
      <label className={styles.consent}><input type="checkbox" checked={consented} onChange={(event) => setConsented(event.target.checked)}/><span>I’m choosing to submit these route details to Travel buddy for review and possible use in shared route guidance.</span></label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {success && <p className={styles.success} role="status"><CheckCircle2 size={16}/>{success}</p>}
      <button className={styles.submit} type="submit" disabled={saving || !consented}>{saving ? 'Submitting…' : 'Submit for review'}{!saving && <Send size={15}/>}</button>
    </form>
    {sessionSubmissions > 0 && <p className={styles.sessionNote} role="status">You’ve submitted {sessionSubmissions} observation{sessionSubmissions === 1 ? '' : 's'} in this session. We don’t keep a personal submission history.</p>}
    <p className={styles.disclaimer}>Submissions are rider-reported, not verified facts. Fare and time values may differ by day; please confirm locally before travelling.</p>
  </section>
}
