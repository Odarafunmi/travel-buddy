'use client'

import { ArrowLeft, ArrowRight, Footprints, Route } from 'lucide-react'
import type { Step } from '@/lib/transit'
import { fareRange, meters, minutes } from '@/lib/format'
import { VEHICLES } from '@/lib/types'

export function GuidedStepPanel({ step, index, total, onBack, onNext, onExit }: {
  step: Step
  index: number
  total: number
  onBack: () => void
  onNext: () => void
  onExit: () => void
}) {
  return <section className="guided-step-panel" aria-live="polite" aria-labelledby="guided-step-title">
    <div className="guided-step-top"><span>STEP {index + 1} OF {total}</span><button type="button" onClick={onExit}>Exit guide</button></div>
    <div className="guided-progress" role="progressbar" aria-label="Trip guide progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}><span style={{ width: `${((index + 1) / total) * 100}%` }}/></div>
    {step.kind === 'walk' ? <div className="guided-instruction"><span className="guided-step-icon"><Footprints size={20}/></span><div><span className="eyebrow">WALK · {minutes(step.minutes)} · {meters(step.meters)}</span><h3 id="guided-step-title">Walk to {step.to.name}</h3><p>Start from {step.from.name}. This walking path is an estimate.</p></div></div> : <div className="guided-instruction"><span className="guided-step-icon"><Route size={20}/></span><div><span className="eyebrow">{step.stayOn ? 'STAY ON' : `RIDE · ${VEHICLES[step.leg.vehicle].name}`} · {minutes(step.leg.minutes)}</span><h3 id="guided-step-title">{step.from.name} to {step.to.name}</h3><p>{step.leg.call ? `Call “${step.leg.call}” when boarding.` : 'Ask the conductor to confirm this vehicle goes to your stop.'}</p><b>{fareRange(step.leg.fare)} fare estimate</b>{step.leg.notes && <details><summary>Boarding details</summary><p>{step.leg.notes}</p></details>}</div></div>}
    {step.kind === 'ride' && step.leg.test && <p className="guide-caution">Test information only. This route has not been checked on the ground; don’t rely on it for travel.</p>}
    {step.kind === 'ride' && step.leg.state !== 'verified' && !step.leg.test && <p className="guide-caution">Not fully verified. Confirm the boarding point and fare locally before travelling.</p>}
    <p className="guide-privacy-note">Manual step guide · no live location tracking or movement history.</p>
    <div className="guided-step-actions"><button type="button" className="secondary-button" onClick={onBack} disabled={index === 0}><ArrowLeft size={15}/> Previous</button><button type="button" className="primary-button" onClick={onNext}>{index === total - 1 ? 'Finish guide' : 'Next step'}<ArrowRight size={15}/></button></div>
  </section>
}
