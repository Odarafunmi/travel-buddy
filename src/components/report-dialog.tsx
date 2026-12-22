'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

const reportReasons = [
  { id: 'wrong_fare', label: 'Fare is wrong' },
  { id: 'moved_stop', label: 'Stop moved' },
  { id: 'closed_route', label: 'Route unavailable' },
  { id: 'other', label: 'Other correction' },
] as const

type ReportKind = typeof reportReasons[number]['id']
export type ReportTarget = { kind: 'leg' | 'point'; id: string; label: string }

export function ReportDialog({ target, onClose, onSubmitted }: {
  target: ReportTarget
  onClose: () => void
  onSubmitted: () => void
}) {
  const [kind, setKind] = useState<ReportKind>('wrong_fare')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [busy, onClose])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (message.trim().length < 3) { setError('Please add a short description so we can review the report.'); return }
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, [target.kind]: target.id, message: message.trim() }),
      })
      const result: unknown = await response.json().catch(() => null)
      if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? 'We couldn’t send that report. Please try again.')
      onSubmitted()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t send that report. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="report-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <form className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-title" onSubmit={submit}>
      <div className="report-heading"><div><span className="eyebrow">HELP KEEP THIS ROUTE CURRENT</span><h2 id="report-title">Report a change</h2><p>{target.label}</p></div><button type="button" aria-label="Close report" onClick={onClose} disabled={busy}><X size={18}/></button></div>
      <fieldset className="report-reasons"><legend>What needs attention?</legend>{reportReasons.map((reason) => <button key={reason.id} type="button" className={kind === reason.id ? 'report-reason selected' : 'report-reason'} aria-pressed={kind === reason.id} onClick={() => setKind(reason.id)}>{reason.label}</button>)}</fieldset>
      <label className="report-message-label" htmlFor="report-message">What changed? <span>Don’t include your name or current location.</span></label>
      <textarea id="report-message" value={message} onChange={(event) => setMessage(event.target.value)} rows={4} maxLength={500} required minLength={3} placeholder="For example: The bus now stops past the bridge."/>
      <div className="report-dialog-foot"><span>{message.length}/500</span><span>Reports are sent for review.</span></div>
      {error && <p className="report-error" role="alert">{error}</p>}
      <div className="report-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="primary-button" disabled={busy || message.trim().length < 3}>{busy ? 'Sending…' : 'Send report'}</button></div>
    </form>
  </div>
}
