'use client'

import { AlertTriangle, ArrowDown, BusFront, Footprints, Flag, Navigation, ShieldCheck } from 'lucide-react'
import type { Step, TransitPlan } from '@/lib/transit'
import { warning } from '@/lib/transit'
import { day, fareRange, minutes, meters } from '@/lib/format'
import { VEHICLES } from '@/lib/types'
import type { Leg, Network } from '@/lib/types'

export function Confidence({ plan }: { plan: TransitPlan }) {
  if (!plan.vehicles) return null
  if (plan.verified) return <div className="confidence confidence-good"><ShieldCheck size={15}/><span><b>Verified</b>{plan.confirmed ? ` · confirmed ${day(plan.confirmed)}` : ''}</span></div>
  return <div className="confidence confidence-warn"><AlertTriangle size={15}/><span><b>Not fully verified</b><small>Check the affected rides below before boarding.</small></span></div>
}

const choiceKey = (leg: Leg) => `${leg.from}:${leg.to}`
const vehicleImage = (vehicle: Leg['vehicle']) => `/vehicles/${vehicle === 'yellow_bus' ? 'danfo' : vehicle}-s.webp`
const illustrationNote = (vehicle: Leg['vehicle']) => vehicle === 'brt'
  ? 'Generic BRT illustration · local bus may look different'
  : vehicle === 'yellow_bus'
    ? 'Yellow minibus illustration · bus size and appearance vary'
    : `${VEHICLES[vehicle].name} illustration`

export function RouteSteps({
  steps,
  network,
  selectedOptions = {},
  onSelectOption,
  onReportLeg,
}: {
  steps: Step[]
  network: Network
  selectedOptions?: Record<string, string>
  onSelectOption?: (key: string, legId: string) => void
  onReportLeg?: (leg: Leg, from: string, to: string) => void
}) {
  return <div className="steps-list">
    {steps.map((step, i) => step.kind === 'walk' ? <article key={`walk-${i}`} className="route-step walk-step" style={{ animationDelay: `${i * 45}ms` }}>
      <div className="step-icon walk-icon"><Footprints size={16}/></div><div className="step-copy"><div className="step-eyebrow">Walk · {minutes(step.minutes)} · {meters(step.meters)}</div><b>{step.from.name} <span>to</span> {step.to.name}</b><small>Walking estimate</small></div>
    </article> : (() => {
      const key = choiceKey(step.leg)
      const choices = network.legs.filter((leg) => leg.from === step.leg.from && leg.to === step.leg.to)
      const options = (choices.length ? choices : [step.leg]).toSorted((a, b) => Number(b.vehicle === 'brt') - Number(a.vehicle === 'brt'))
      const active = options.find((option) => option.id === selectedOptions[key]) ?? step.leg
      const image = vehicleImage(active.vehicle)
      return <article key={`${step.leg.id}-${active.id}`} className={`route-step ride-step ${active.state !== 'verified' ? 'ride-unverified' : ''}`} style={{ animationDelay: `${i * 45}ms` }}>
        <div className="step-icon vehicle-icon"><BusFront size={18} aria-hidden="true"/></div>
        <div className="step-copy"><div className="step-eyebrow">{step.stayOn && active.id === step.leg.id ? 'Stay on' : `Ride ${VEHICLES[active.vehicle].name}`} · {minutes(active.minutes)}</div>
          <b>{step.from.name} <span>to</span> {step.to.name}</b>
          {options.length > 1 && <div className="vehicle-options" role="group" aria-label={`Choose a service from ${step.from.name} to ${step.to.name}`}>
            {options.map((option) => <button key={option.id} type="button" className={`vehicle-option ${active.id === option.id ? 'selected' : ''}`} aria-pressed={active.id === option.id} onClick={() => onSelectOption?.(key, option.id)}>
              <span className={`vehicle-option-icon ${option.vehicle}`} aria-hidden="true"><BusFront size={15}/></span>
              <span>{VEHICLES[option.vehicle].name}</span>
            </button>)}
          </div>}
          <div className="vehicle-info-card" key={active.id}>
            <div className="vehicle-info-copy"><span className="info-kicker">{options.length > 1 ? 'Selected ride information' : 'Ride information'}</span>
              <strong>{VEHICLES[active.vehicle].name}</strong>
              <span className="vehicle-info-facts">{fareRange(active.fare)} · {minutes(active.minutes)}</span>
              {active.call && <span className="vehicle-info-call">Call: “{active.call}”</span>}
              {active.notes && <details className="boarding-details"><summary>Boarding &amp; route information</summary><p>{active.notes}</p></details>}
              <small>{illustrationNote(active.vehicle)}</small>
            </div>
            <div className="vehicle-photo" role="img" aria-label={`${VEHICLES[active.vehicle].name} illustration`} style={{ backgroundImage: `url('${image.replace('-s.webp', '.webp')}')` }}/>
          </div>
          {step.straight && <small className="route-note">Map line is a stop-to-stop estimate, not a verified vehicle path.</small>}
          {warning(active) && <small className="warning-line"><AlertTriangle size={13}/>{warning(active)}</small>}
          {active.test && <span className="test-tag">TEST DATA · not for navigation</span>}
          {onReportLeg && <button className="report-route-button" type="button" onClick={() => onReportLeg(active, step.from.name, step.to.name)}><Flag size={13}/> Report a change to this ride</button>}
        </div>
      </article>
    })())}
  </div>
}

export function JourneySummary({ plan }: { plan: TransitPlan }) {
  const rides = plan.steps.filter((s) => s.kind === 'ride')
  const first = rides[0]
  const last = rides.at(-1)
  return <div className="journey-summary">
    <div className="summary-line"><span className="summary-dot"/><span className="summary-track"/><span className="summary-bus"><Navigation size={15}/></span><span className="summary-track"/><span className="summary-dot"/></div>
    <div className="summary-points"><span>{first?.from.name ?? 'Start'}</span><span>{last?.to.name ?? 'Destination'}</span></div>
    <div className="summary-metrics"><span>{plan.transfers === 0 ? 'No transfers' : `${plan.transfers} ${plan.transfers === 1 ? 'transfer' : 'transfers'}`}</span><span>{plan.vehicles} {plan.vehicles === 1 ? 'vehicle' : 'vehicles'}</span><b>{fareRange(plan.fare)}</b></div>
  </div>
}

export function TransferMarker() { return <ArrowDown size={15} className="transfer-arrow"/> }
