'use client'

import { useMemo, useState } from 'react'
import { MapPin, Search } from 'lucide-react'
import { POINT_TYPES } from '@/lib/types'
import type { Point, PointType } from '@/lib/types'

const filters: Array<{ id: PointType | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bus_stop', label: 'Bus stops' },
  { id: 'brt_station', label: 'BRT' },
  { id: 'motor_park', label: 'Parks' },
  { id: 'keke_park', label: 'Keke' },
  { id: 'train_station', label: 'Train' },
  { id: 'jetty', label: 'Jetties' },
]

export function StopExplorer({
  points,
  legs,
  selectedId,
  onSelect,
  onUse,
  onReport,
}: {
  points: Point[]
  legs: Array<{ from: string; to: string }>
  selectedId: string | null
  onSelect: (point: Point) => void
  onUse: (point: Point, target: 'origin' | 'destination') => void
  onReport: (point: Point) => void
}) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState<PointType | 'all'>('all')
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return points.filter((point) => !point.draft && (!q || [point.name, ...(point.local ?? []), point.landmark ?? ''].some((v) => v.toLocaleLowerCase().includes(q))) && (type === 'all' || point.type === type))
  }, [points, query, type])

  return <section className="stop-explorer" aria-labelledby="stops-title">
    <div className="stop-explorer-heading"><div><span className="eyebrow">PUBLIC TRANSPORT</span><h2 id="stops-title">Explore boarding points</h2><p>Search stops and landmarks, then use a stop to plan a trip.</p></div><span className="stop-count">{filtered.length}</span></div>
    <label className="stop-search"><Search size={16}/><span className="sr-only">Search stops and landmarks</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search stops or landmarks"/></label>
    <div className="stop-filters" role="group" aria-label="Filter boarding points">{filters.map((filter) => <button key={filter.id} type="button" aria-pressed={type === filter.id} className={type === filter.id ? 'stop-filter selected' : 'stop-filter'} onClick={() => setType(filter.id)}>{filter.label}</button>)}</div>
    {filtered.length === 0 ? <div className="stop-empty" role="status">{points.length ? 'No boarding points match that search.' : 'Boarding points are not available right now.'}</div> : <div className="stop-list">
      {filtered.map((point) => {
        const connections = legs.filter((leg) => leg.from === point.id || leg.to === point.id).length
        return <article key={point.id} className={`stop-card ${selectedId === point.id ? 'selected' : ''}`}>
          <button type="button" className="stop-card-main" onClick={() => onSelect(point)} aria-pressed={selectedId === point.id}>
            <span className="stop-pin"><MapPin size={16}/></span><span className="stop-card-copy"><b>{point.name}</b><small>{POINT_TYPES[point.type]}{point.landmark ? ` · ${point.landmark}` : ''}</small>{point.local?.length ? <small>Also known as {point.local.join(', ')}</small> : null}</span>
            <span className="stop-connections">{connections} {connections === 1 ? 'route' : 'routes'}</span>
          </button>
          <div className="stop-card-actions"><button type="button" onClick={() => onUse(point, 'origin')}>Use as start</button><button type="button" onClick={() => onUse(point, 'destination')}>Set destination</button><button type="button" className="stop-report" onClick={() => onReport(point)}>Report a change</button></div>
          {point.test && <span className="stop-test-tag">TEST DATA · unverified</span>}
        </article>
      })}
    </div>}
  </section>
}
