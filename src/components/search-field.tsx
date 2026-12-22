'use client'

import { useEffect, useId, useState } from 'react'
import { MapPin } from 'lucide-react'
import type { Place } from '@/lib/types'

type Match = Place & { detail?: string; kind: string }
type Lookup = { query: string; items: Match[]; error?: string }

export function SearchField({ label, value, onText, onSelect, onClear, onCurrent, icon }: {
  label: string
  value: string
  onText: (value: string) => void
  onSelect: (place: Place) => void
  onClear: () => void
  onCurrent?: () => void
  icon: 'from' | 'to'
}) {
  const id = useId()
  const listId = `${id}-places`
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [pendingQuery, setPendingQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const [retry, setRetry] = useState(0)
  const query = value.trim()
  const result = lookup?.query === query ? lookup : null
  const items = result?.items ?? []
  const loading = query.length > 1 && (pendingQuery === query || !result)

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setPendingQuery(query)
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        const data: unknown = await response.json()
        if (!response.ok || !Array.isArray(data)) throw new Error('Search failed')
        setLookup({ query, items: data as Match[] })
        setActiveIndex(0)
      } catch {
        if (!controller.signal.aborted) setLookup({ query, items: [], error: 'Place search is temporarily unavailable. Try again in a moment.' })
      } finally {
        if (!controller.signal.aborted) setPendingQuery((current) => current === query ? '' : current)
      }
    }, 180)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, retry])

  const select = (item: Match) => {
    onSelect(item)
    setOpen(false)
    setActiveIndex(0)
  }

  return <div className="search-field">
    <div className={`search-leading ${icon === 'from' ? 'search-start' : 'search-end'}`}>{icon === 'from' ? <span/> : <MapPin size={15}/>}</div>
    <div className="search-main">
      <label className="sr-only" htmlFor={`${id}-input`}>{label}</label>
      <input
        id={`${id}-input`}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open && query.length > 1}
        aria-controls={listId}
        aria-activedescendant={open && items[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        aria-busy={loading}
        autoComplete="off"
        placeholder={label}
        value={value}
        onChange={(event) => { onText(event.target.value); setOpen(true); setActiveIndex(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { setOpen(false); return }
          if (!open || items.length === 0) return
          if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((index) => (index + 1) % items.length) }
          if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((index) => (index - 1 + items.length) % items.length) }
          if (event.key === 'Enter' && items[activeIndex]) { event.preventDefault(); select(items[activeIndex]) }
        }}
      />
      {value && <button className="field-clear" type="button" aria-label={`Clear ${label}`} onMouseDown={(event) => event.preventDefault()} onClick={() => { onClear(); setOpen(true); setActiveIndex(0) }}>×</button>}
      {open && loading && <div id={listId} className="suggestions suggestion-empty" role="status">Searching Lagos places…</div>}
      {open && query.length > 1 && !loading && items.length > 0 && <div id={listId} className="suggestions" role="listbox" aria-label={`${label} suggestions`}>
        {items.map((item, index) => <button
          id={`${listId}-${index}`}
          key={`${item.name}-${item.lat}-${item.lng}`}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          className={`suggestion ${index === activeIndex ? 'suggestion-active' : ''}`}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => select(item)}
        >
          <span className="suggestion-pin"><MapPin size={15}/></span><span><b>{item.name}</b><small>{item.detail}</small></span><kbd>{index + 1}</kbd>
        </button>)}
      </div>}
      {open && query.length > 1 && !items.length && !loading && <div id={listId} className="suggestions suggestion-empty" role={result?.error ? 'alert' : 'status'}>{result?.error ?? 'No places found in Lagos. Try a nearby area or street.'}{result?.error && <button type="button" className="text-button" onMouseDown={(event) => event.preventDefault()} onClick={() => setRetry((count) => count + 1)}>Try again</button>}</div>}
    </div>
    {loading && <span className="search-loading" aria-hidden="true"/>}
    {icon === 'from' && onCurrent && <button className="current-location" type="button" title="Use my current location" aria-label="Use my current location" onClick={onCurrent}><MapPin size={15}/></button>}
  </div>
}
