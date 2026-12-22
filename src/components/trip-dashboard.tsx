'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftRight, ArrowRight, Bookmark, CarFront, Copy, ChevronDown, CircleHelp, Clock3, Database, ExternalLink, Map, MapPin, Navigation, Route, Search, ShieldCheck, BusFront, WalletCards } from 'lucide-react'
import { MapCanvas } from './map-canvas'
import type { MapCamera } from './map-canvas'
import { SearchField } from './search-field'
import { Confidence, JourneySummary, RouteSteps } from './route-steps'
import { planTransit, summarise } from '@/lib/transit'
import { decodePath } from '@/lib/geo'
import { endpointsAreDistinct } from '@/lib/route-validation'
import { fareRange, minutes } from '@/lib/format'
import { VEHICLES } from '@/lib/types'
import { inLagos } from '@/lib/lagos'
import { NETWORK_CACHE_KEY, parseNetworkCache } from '@/lib/network-cache'
import { MAX_SAVED_ROUTES, parseSavedRoutes, SAVED_ROUTES_KEY } from '@/lib/saved-routes'
import type { SavedRoute } from '@/lib/saved-routes'
import { StopExplorer } from './stop-explorer'
import { ReportDialog, type ReportTarget } from './report-dialog'
import { GuidedStepPanel } from './guided-step-panel'
import { FieldDataHub } from './field-data-hub'
import type { LatLng, Network, Place, TravelMode, Preference, Point } from '@/lib/types'

const blank: Place = { name: '', lat: 0, lng: 0 }
const modes: { mode: TravelMode; label: string; icon: typeof BusFront }[] = [
  { mode: 'transit', label: 'Public transport', icon: BusFront },
  { mode: 'drive', label: 'Drive', icon: CarFront },
]

export function Dashboard() {
  const [origin, setOrigin] = useState<Place>(blank)
  const [destination, setDestination] = useState<Place>(blank)
  const [originText, setOriginText] = useState('')
  const [destinationText, setDestinationText] = useState('')
  const [mode, setMode] = useState<TravelMode>('transit')
  const [preference, setPreference] = useState<Preference>('fewest')
  const [network, setNetwork] = useState<Network>({ points: [], legs: [] })
  const [networkReady, setNetworkReady] = useState(false)
  const [networkError, setNetworkError] = useState('')
  const [networkRetry, setNetworkRetry] = useState(0)
  const [loading, setLoading] = useState(false)
  const [plan, setPlan] = useState<ReturnType<typeof planTransit>>(null)
  const [drive, setDrive] = useState<{ routes: { path: string; meters: number; minutes: number; via: string[] }[]; traffic: false } | null>(null)
  const [message, setMessage] = useState('')
  const [showMore, setShowMore] = useState(false)
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({})
  const [attemptedTransit, setAttemptedTransit] = useState(false)
  const [panelView, setPanelView] = useState<'plan' | 'stops' | 'saved' | 'data'>('plan')
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([])
  const [savedReady, setSavedReady] = useState(false)
  const [saveNotice, setSaveNotice] = useState('')
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const [guidedStepIndex, setGuidedStepIndex] = useState<number | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [usingCachedNetwork, setUsingCachedNetwork] = useState(false)
  const mapCamera = useRef<MapCamera | null>(null)

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(async () => {
      const cached = (() => {
        try { return parseNetworkCache(window.localStorage.getItem(NETWORK_CACHE_KEY)) }
        catch { return null }
      })()
      if (active && cached && (cached.points.length || cached.legs.length)) {
        setNetwork(cached)
        setNetworkReady(true)
        setUsingCachedNetwork(true)
      }
      if (!navigator.onLine) {
        if (active) {
          setNetworkError(cached ? '' : 'You are offline and no transit data has been saved on this device yet.')
          setUsingCachedNetwork(Boolean(cached))
          setNetworkReady(true)
        }
        return
      }
      setNetworkError('')
      try {
        const response = await fetch('/api/network', { cache: 'no-store' })
        const data: unknown = await response.json().catch(() => null)
        if (!response.ok || !data || typeof data !== 'object' || !Array.isArray((data as Network).points) || !Array.isArray((data as Network).legs)) {
          throw new Error('Transit data could not be loaded.')
        }
        const fresh = data as Network
        if (!fresh.points.length && !fresh.legs.length && cached && (cached.points.length || cached.legs.length)) {
          if (active) { setNetwork(cached); setUsingCachedNetwork(true); setNetworkError('') }
        } else if (active) {
          setNetwork(fresh)
          setUsingCachedNetwork(false)
          try { window.localStorage.setItem(NETWORK_CACHE_KEY, JSON.stringify(fresh)) }
          catch { /* Keep live data in memory if storage is full or unavailable. */ }
        }
      } catch {
        if (active) {
          setUsingCachedNetwork(Boolean(cached))
          setNetworkError(cached ? '' : 'Transit information is temporarily unavailable. Check your connection and try again.')
        }
      } finally {
        if (active) setNetworkReady(true)
      }
    }, 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [networkRetry])

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { setSavedRoutes(parseSavedRoutes(window.localStorage.getItem(SAVED_ROUTES_KEY))) }
      catch { setSavedRoutes([]) }
      setSavedReady(true)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!savedReady) return
    try { window.localStorage.setItem(SAVED_ROUTES_KEY, JSON.stringify(savedRoutes)) }
    catch { /* Saved routes remain available in memory if persistent storage is blocked. */ }
  }, [savedReady, savedRoutes])

  const displayPlan = useMemo(() => {
    if (!plan) return null
    const steps = plan.steps.map((step) => {
      if (step.kind !== 'ride') return step
      const key = `${step.leg.from}:${step.leg.to}`
      const chosen = network.legs.find((leg) => leg.id === selectedOptions[key])
      if (!chosen || chosen.from !== step.leg.from || chosen.to !== step.leg.to) return step
      return { ...step, leg: chosen, stayOn: chosen.id === step.leg.id && step.stayOn }
    })
    return summarise(steps)
  }, [network.legs, plan, selectedOptions])

  const markers = useMemo(() => {
    const m: { label: string; at: LatLng; kind: 'start' | 'end' | 'stop' }[] = []
    if (origin.name) m.push({ label: origin.name, at: [origin.lat, origin.lng], kind: 'start' })
    if (destination.name) m.push({ label: destination.name, at: [destination.lat, destination.lng], kind: 'end' })
    if (panelView === 'stops') for (const point of network.points) m.push({ label: point.name, at: [point.lat, point.lng], kind: 'stop' })
    return m
  }, [network.points, origin, destination, panelView])
  const routePaths = useMemo(() => {
    if (mode === 'drive' && drive) return drive.routes[0] ? [decodePath(drive.routes[0].path)] : []
    if (!displayPlan) return []
    if (guidedStepIndex !== null) {
      const step = displayPlan.steps[guidedStepIndex]
      return step?.kind === 'ride' && !step.straight ? [step.path] : []
    }
    return displayPlan.steps.filter((s) => s.kind === 'ride' && !s.straight).map((s) => s.path)
  }, [displayPlan, drive, guidedStepIndex, mode])
  const estimatedPaths = useMemo(() => {
    if (mode !== 'transit' || !displayPlan) return []
    if (guidedStepIndex !== null) {
      const step = displayPlan.steps[guidedStepIndex]
      return step && (step.kind === 'walk' || step.straight) ? [step.path] : []
    }
    return displayPlan.steps.filter((s) => s.kind === 'ride' && s.straight).map((s) => s.path)
  }, [mode, displayPlan, guidedStepIndex])

  const setStartText = (v: string) => { setOriginText(v); setOrigin(v ? { ...blank, name: v } : blank); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({}) }
  const setEndText = (v: string) => { setDestinationText(v); setDestination(v ? { ...blank, name: v } : blank); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({}) }
  const chooseStart = (p: Place) => { setOrigin(p); setOriginText(p.name); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({}); mapCamera.current?.focus([[p.lat, p.lng]]) }
  const chooseEnd = (p: Place) => { setDestination(p); setDestinationText(p.name); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({}); mapCamera.current?.focus([[p.lat, p.lng]]) }

  const currentLocation = useCallback(() => {
    if (!navigator.geolocation) { setMessage('This browser can’t share a location. Type your starting place instead.'); return }
    if (!window.confirm('Use your location for this trip? Travel buddy will not save your movement history.')) return
    navigator.geolocation.getCurrentPosition((pos) => {
      const at: LatLng = [pos.coords.latitude, pos.coords.longitude]
      if (!inLagos(at)) { setMessage('Your location is outside Lagos State. Please type a starting place inside Lagos.'); setOrigin(blank); setOriginText(''); return }
      const p = { name: 'Your location', lat: at[0], lng: at[1], detail: 'Your current location' }
      setOrigin(p); setOriginText(p.name); setMessage(''); setPlan(null); setDrive(null); setGuidedStepIndex(null); setAttemptedTransit(false); setSelectedOptions({}); mapCamera.current?.focus([at])
    }, () => setMessage('We couldn’t get your location. You can type your starting place instead.'), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 })
  }, [])

  const reverse = () => {
    setOrigin(destination); setDestination(origin); setOriginText(destinationText); setDestinationText(originText); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({})
  }

  const focusPlanStep = (index: number) => {
    const step = displayPlan?.steps[index]
    if (!step) return
    mapCamera.current?.focus([[step.from.lat, step.from.lng], [step.to.lat, step.to.lng]])
  }

  const advanceGuide = () => {
    if (!displayPlan || guidedStepIndex === null) return
    if (guidedStepIndex >= displayPlan.steps.length - 1) {
      setGuidedStepIndex(null)
      setMessage('Trip guide complete. Your location was not tracked.')
      return
    }
    const next = guidedStepIndex + 1
    setGuidedStepIndex(next)
    focusPlanStep(next)
  }

  const makeTrip = async () => {
    setMessage(''); setPlan(null); setDrive(null); setGuidedStepIndex(null); setAttemptedTransit(false); setSelectedOptions({})
    if (!origin.name || !origin.lat || !origin.lng) { setMessage('Choose a starting place from the list.'); return }
    if (!destination.name || !destination.lat || !destination.lng) { setMessage('Choose a destination from the list.'); return }
    if (!inLagos([origin.lat, origin.lng]) || !inLagos([destination.lat, destination.lng])) { setMessage('Travel buddy covers Lagos State only. Choose places inside Lagos.'); return }
    if (!endpointsAreDistinct(origin, destination)) { setMessage('Your start and destination look like the same place. Choose a different destination.'); return }
    setLoading(true)
    try {
      if (mode === 'drive') {
        const r = await fetch('/api/drive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: [origin.lat, origin.lng], to: [destination.lat, destination.lng] }) })
        const x: unknown = await r.json().catch(() => null)
        if (!r.ok) setMessage((x as { error?: string } | null)?.error ?? 'We couldn’t find a driving route.')
        else if (!x || typeof x !== 'object' || !Array.isArray((x as { routes?: unknown }).routes) || !(x as { routes: unknown[] }).routes.length) setMessage('The road service returned no route. Please try again.')
        else { setDrive(x as { routes: { path: string; meters: number; minutes: number; via: string[] }[]; traffic: false }); mapCamera.current?.focus([[origin.lat, origin.lng], [destination.lat, destination.lng]]) }
      } else {
        const p = planTransit(network, origin, destination, preference)
        setPlan(p); setAttemptedTransit(true)
        mapCamera.current?.focus([[origin.lat, origin.lng], [destination.lat, destination.lng]])
      }
    } catch { setMessage('We couldn’t load a route just now. Please try again.') }
    finally { setLoading(false) }
  }

  const useListedPoint = (point: Point, target: 'origin' | 'destination') => {
    const place: Place = { name: point.name, lat: point.lat, lng: point.lng, detail: point.landmark }
    if (target === 'origin') { setOrigin(place); setOriginText(place.name) }
    else { setDestination(place); setDestinationText(place.name) }
    setPanelView('plan'); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({})
    mapCamera.current?.focus([[point.lat, point.lng]])
  }

  const saveCurrentRoute = () => {
    if (!origin.name || !destination.name || (!displayPlan && !selectedDrive)) return
    if (origin.detail === 'Your current location' || origin.name === 'Your location') {
      setSaveNotice('For privacy, trips that start from your current location cannot be saved.')
      return
    }
    const existing = savedRoutes.find((route) => route.origin.name === origin.name && route.destination.name === destination.name && route.mode === mode)
    if (existing) {
      const remaining = savedRoutes.filter((route) => route.id !== existing.id)
      setSavedRoutes(remaining); setSaveNotice('Removed from saved routes on this device.')
      return
    }
    const saved: SavedRoute = { id: globalThis.crypto?.randomUUID?.() ?? `saved-${Date.now()}`, origin, destination, mode, preference, savedAt: new Date().toISOString() }
    setSavedRoutes((routes) => [saved, ...routes].slice(0, MAX_SAVED_ROUTES))
    setSaveNotice('Route saved on this device. No movement history is stored.')
  }

  const openSavedRoute = (saved: SavedRoute) => {
    setOrigin(saved.origin); setDestination(saved.destination)
    setOriginText(saved.origin.name); setDestinationText(saved.destination.name)
    setMode(saved.mode); setPreference(saved.preference); setPanelView('plan')
    setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({})
    mapCamera.current?.focus([[saved.origin.lat, saved.origin.lng], [saved.destination.lat, saved.destination.lng]])
  }

  const requestMissing = async () => {
    if (!origin.name || !destination.name) return
    setLoading(true); setMessage('')
    try {
      const r = await fetch('/api/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: origin.name, destination: destination.name, from: [origin.lat, origin.lng], to: [destination.lat, destination.lng] }) })
      const x = await r.json()
      if (!r.ok) setMessage(x.error ?? 'We couldn’t send the request.')
      else setMessage('Thanks — this route request has been added. We don’t store your movement history.')
    } catch { setMessage('Route requests are temporarily unavailable.') }
    finally { setLoading(false) }
  }

  const selectedDrive = drive?.routes[0]
  const isCurrentRouteSaved = savedRoutes.some((route) => route.origin.name === origin.name && route.destination.name === destination.name && route.mode === mode)
  const noTransit = mode === 'transit' && attemptedTransit && plan === null && !loading
  const testNetwork = displayPlan?.test || false
  const shareText = displayPlan ? formatTripMessage(origin.name, destination.name, displayPlan) : ''
  const copyDirections = async () => {
    try { await navigator.clipboard.writeText(shareText); setMessage('Copied trip details to your clipboard.') }
    catch { setMessage('Copy is not available here. Use Share on WhatsApp instead.') }
  }
  return <main className="app-frame">
    <header className="app-header">
      <Link className="brand" href="/" aria-label="Travel buddy home"><span className="brand-mark"><Route size={19}/></span><span>travel<span className="brand-light"> buddy</span></span></Link>
      <nav className="header-tabs" aria-label="Main navigation"><button className="nav-tab active" type="button" onClick={() => document.getElementById('map-canvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} aria-label="Show map"><Map size={18}/></button><button className="nav-tab" type="button" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })} aria-label="About Travel buddy"><CircleHelp size={18}/></button></nav>
      <Link className="admin-link" href="/admin"><ShieldCheck size={16}/><span>Admin</span></Link>
    </header>
    <section className="workspace">
      <div className="map-pane">
        <MapCanvas ref={mapCamera} routes={routePaths} estimatedRoutes={estimatedPaths} markers={markers} onLocate={currentLocation}/>
      </div>
      <aside className="route-panel">
        <div className="panel-topline"><span>YOUR JOURNEY</span><span className="panel-live"><span/> Lagos only</span></div>
        <nav className="planner-tabs" aria-label="Trip tools">
          <button type="button" className={panelView === 'plan' ? 'planner-tab active' : 'planner-tab'} aria-current={panelView === 'plan' ? 'page' : undefined} onClick={() => setPanelView('plan')}><Route size={15}/>Plan</button>
          <button type="button" className={panelView === 'stops' ? 'planner-tab active' : 'planner-tab'} aria-current={panelView === 'stops' ? 'page' : undefined} onClick={() => setPanelView('stops')}><MapPin size={15}/>Stops</button>
          <button type="button" className={panelView === 'saved' ? 'planner-tab active' : 'planner-tab'} aria-current={panelView === 'saved' ? 'page' : undefined} onClick={() => setPanelView('saved')}><Bookmark size={15}/>Saved{savedRoutes.length > 0 && <small>{savedRoutes.length}</small>}</button>
          <button type="button" className={panelView === 'data' ? 'planner-tab active' : 'planner-tab'} aria-current={panelView === 'data' ? 'page' : undefined} onClick={() => setPanelView('data')}><Database size={15}/>Data</button>
        </nav>
        {(!isOnline || usingCachedNetwork) && <div className="offline-notice" role="status">{!isOnline ? (networkReady && network.points.length ? 'Offline · using saved transit information. Check details locally before travel.' : 'You are offline. Saved routes remain available on this device.') : 'Using previously saved transit information.'}</div>}
        {saveNotice && <div className="save-notice" role="status">{saveNotice}<button type="button" aria-label="Dismiss message" onClick={() => setSaveNotice('')}>×</button></div>}
        {panelView === 'stops' && <StopExplorer points={network.points} legs={network.legs} selectedId={selectedStopId} onSelect={(point) => { setSelectedStopId(point.id); mapCamera.current?.focus([[point.lat, point.lng]]) }} onUse={useListedPoint} onReport={(point) => setReportTarget({ kind: 'point', id: point.id, label: point.name })}/>}
        {panelView === 'saved' && <section className="saved-routes-view" aria-labelledby="saved-routes-title">
          <div className="saved-heading"><div><span className="eyebrow">ON THIS DEVICE ONLY</span><h2 id="saved-routes-title">Saved routes</h2><p>Only routes you choose to save appear here. No movement history is recorded.</p></div></div>
          {savedRoutes.length === 0 ? <div className="saved-empty"><Bookmark size={20}/><b>No saved routes yet</b><span>Plan a trip and save it to reopen later.</span></div> : <div className="saved-route-list">{savedRoutes.map((saved) => <article className="saved-route-card" key={saved.id}>
            <button type="button" className="saved-route-open" onClick={() => openSavedRoute(saved)}><b>{saved.origin.name} <span>→</span> {saved.destination.name}</b><small>{saved.mode === 'transit' ? 'Public transport' : 'Driving'} · {saved.preference === 'fewest' ? 'Fewest transfers' : 'Lowest fare'}</small></button>
            <button type="button" className="saved-route-remove" aria-label={`Remove ${saved.origin.name} to ${saved.destination.name}`} onClick={() => setSavedRoutes((routes) => routes.filter((route) => route.id !== saved.id))}>Remove</button>
          </article>)}</div>}
        </section>}
        {panelView === 'data' && <FieldDataHub/>}
        {panelView === 'plan' && <>
        <h2>Where are you going?</h2>
        <p className="panel-intro">Pick a start and destination to see your options.</p>
        <div className="journey-inputs">
          <div className="input-stack"><SearchField label="Starting point" icon="from" value={originText} onText={setStartText} onSelect={chooseStart} onClear={() => setStartText('')} onCurrent={currentLocation}/><div className="input-connector"/><SearchField label="Where to?" icon="to" value={destinationText} onText={setEndText} onSelect={chooseEnd} onClear={() => setEndText('')}/></div>
          <button className="reverse-button" aria-label="Switch starting point and destination" onClick={reverse}><ArrowLeftRight size={16}/></button>
        </div>
        <div className="mode-switch" role="tablist" aria-label="Travel mode">{modes.map(({ mode: m, label, icon: Icon }) => <button role="tab" aria-selected={mode === m} key={m} className={mode === m ? 'mode-option selected' : 'mode-option'} onClick={() => { setMode(m); setPlan(null); setDrive(null); setGuidedStepIndex(null); setMessage(''); setAttemptedTransit(false); setSelectedOptions({}) }}><Icon size={17}/>{label}</button>)}</div>
        <button className="primary-button" onClick={makeTrip} disabled={loading || (mode === 'transit' && (!networkReady || !!networkError))}>{loading || (mode === 'transit' && !networkReady) ? <span className="spinner"/> : <Search size={17}/ >}{loading ? 'Finding your route…' : networkError && mode === 'transit' ? 'Transit information unavailable' : mode === 'transit' && !networkReady ? 'Loading routes…' : 'Find my route'}<ArrowRight size={17}/></button>
        {message && <div className={message.startsWith('Thanks') || message.startsWith('Copied') ? 'inline-message success-message' : 'inline-message'} role="status">{message}</div>}

        {mode === 'transit' && <div className="preference-row"><span>Prefer</span><button onClick={() => setPreference('fewest')} className={preference === 'fewest' ? 'preference selected' : 'preference'}><ArrowRight size={13}/> Fewest transfers</button><button onClick={() => setPreference('cheapest')} className={preference === 'cheapest' ? 'preference selected' : 'preference'}><WalletCards size={13}/> Lowest fare</button></div>}

        {!networkReady && mode === 'transit' && <div className="loading-card"><span className="spinner"/> Loading public-transport information…</div>}
        {networkReady && networkError && mode === 'transit' && <div className="inline-message" role="alert">{networkError} <button className="text-button" type="button" onClick={() => setNetworkRetry((n) => n + 1)}>Try again</button></div>}
        {mode === 'transit' && displayPlan && <div className="results-section">
          {testNetwork && <div className="test-warning"><AlertTriangleIcon/> <span><b>Local test route · unverified rider notes</b>Directions and fares were contributed for product testing, not checked on the ground. Times and map points are placeholders. Please don’t rely on this for a real trip.</span></div>}
          <div className="result-title"><div><span className="eyebrow">PUBLIC TRANSPORT</span><h3>Your trip</h3></div><button className="round-action" aria-label="How vehicle choices work" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>{showMore ? <ArrowRight size={17} className="rotate-chevron"/> : <ChevronDown size={17}/>}</button></div>
          {showMore && <p className="options-hint">Choose a vehicle option on each ride card. The fare summary updates when you switch services.</p>}
          <Confidence plan={displayPlan}/>
          <div className="result-overview"><div><Clock3 size={15}/><b>{minutes(displayPlan.minutes)}</b><small>estimated</small></div><div><ArrowRight size={15}/><b>{displayPlan.transfers}</b><small>{displayPlan.transfers === 1 ? 'transfer' : 'transfers'}</small></div><div><WalletCards size={15}/><b>{fareRange(displayPlan.fare)}</b><small>fare estimate</small></div></div>
          <JourneySummary plan={displayPlan}/>
          {guidedStepIndex === null ? <>
            {!displayPlan.test && displayPlan.steps.length > 0 && <button className="guided-start-button" type="button" onClick={() => { setGuidedStepIndex(0); focusPlanStep(0) }}><Navigation size={16}/> Start step-by-step guide <span>No GPS tracking</span></button>}
            {displayPlan.test && <div className="guide-caution">Step-by-step guidance is disabled for local test routes because their stops and directions are unverified.</div>}
            <RouteSteps steps={displayPlan.steps} network={network} selectedOptions={selectedOptions} onSelectOption={(key, legId) => { setSelectedOptions((previous) => ({ ...previous, [key]: legId })); setGuidedStepIndex(null) }} onReportLeg={(leg, from, to) => setReportTarget({ kind: 'leg', id: leg.id, label: `${from} to ${to}` })}/>
          </> : displayPlan.steps[guidedStepIndex] && <GuidedStepPanel step={displayPlan.steps[guidedStepIndex]} index={guidedStepIndex} total={displayPlan.steps.length} onBack={() => { const previous = Math.max(0, guidedStepIndex - 1); setGuidedStepIndex(previous); focusPlanStep(previous) }} onNext={advanceGuide} onExit={() => setGuidedStepIndex(null)}/> }
          <button className="secondary-button" type="button" onClick={saveCurrentRoute}><Bookmark size={15}/>{isCurrentRouteSaved ? 'Remove saved route' : 'Save route on this device'}</button>
          <button className="secondary-button" onClick={copyDirections}><Copy size={15}/> Copy trip details</button>
          <a className="whatsapp-link" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}><span>↗</span> Share trip on WhatsApp</a>
        </div>}
        {mode === 'drive' && selectedDrive && <div className="results-section">
          <div className="drive-route-card">
            <div className="drive-card-heading"><div className="drive-car-icon"><CarFront size={20}/></div><div><span className="eyebrow">CAR ROUTE</span><h3>{selectedDrive.via.length ? `Via ${selectedDrive.via.slice(0, 2).join(', ')}` : 'Road route'}</h3></div><span className="estimate-pill">Estimate</span></div>
            <div className="drive-summary"><div><Clock3 size={17}/><b>{minutes(selectedDrive.minutes)}</b><small>estimated · no live traffic</small></div><div><MapPin size={17}/><b>{(selectedDrive.meters / 1000).toFixed(1)} km</b><small>road distance</small></div></div>
            {drive!.routes.length > 1 && <button className="alternative-route" onClick={() => setDrive((v) => v ? { ...v, routes: [...v.routes.slice(1), v.routes[0]] } : v)}><Route size={16}/> View alternate road <span>{minutes(drive!.routes[1].minutes)}</span></button>}
            <a className="navigation-primary-button" href={`https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving`} target="_blank" rel="noreferrer"><Navigation size={18}/> Start car navigation <ExternalLink size={15}/></a>
            <button className="secondary-button" type="button" onClick={saveCurrentRoute}><Bookmark size={15}/>{isCurrentRouteSaved ? 'Remove saved route' : 'Save route on this device'}</button>
          </div>
          <div className="estimate-note"><CircleHelp size={16}/><span>Road estimate only. The local preview is not live traffic or verified turn-by-turn directions; Google Maps opens separately.</span></div>
        </div>}
        {noTransit && <div className="no-data-card"><div className="no-data-icon"><BusFront size={21}/></div><span className="eyebrow">NO VERIFIED TRANSIT DATA</span><h3>We can’t confirm a public-transport route yet.</h3><p>We won’t guess the vehicles, boarding points or fares. A road line would not be accurate for public transport.</p><button className="secondary-button" onClick={requestMissing} disabled={loading}><MapPin size={16}/> Request this route</button></div>}
        </>}
        <div className="safety-note"><ShieldCheck size={17}/><span><b>Real routes. Real people.</b> Transit instructions only appear when they’re in our route database.</span></div>
        <div className="data-note"><small>Route times and fares are estimates. Check fares and boarding points locally before travel.</small></div>
      </aside>
    </section>
    <footer className="site-footer" id="how-it-works"><span>Travel buddy <i>·</i> A little more sure of the way.</span><span><Link href="/admin">For the people who know the route <ArrowRight size={13}/></Link></span></footer>
    {reportTarget && <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} onSubmitted={() => { setReportTarget(null); setSaveNotice('Thanks. Your report was sent for review.') }}/>}
  </main>
}

function AlertTriangleIcon() { return <span className="test-triangle">!</span> }

function formatTripMessage(origin: string, destination: string, plan: NonNullable<ReturnType<typeof planTransit>>) {
  const steps = plan.steps.map((step) => {
    if (step.kind === 'walk') return `Walk from ${step.from.name} to ${step.to.name} (${Math.round(step.meters)} m, estimate).`
    const notes = step.leg.notes ? ` ${step.leg.notes}` : ''
    return `${VEHICLES[step.leg.vehicle].name}: ${step.from.name} to ${step.to.name}; ${fareRange(step.leg.fare)}; call “${step.leg.call ?? 'ask the conductor'}”.${notes}`
  }).join('\n')
  const caveat = plan.test ? '\nLocal test information only: fares, times, map points and instructions are unverified. Do not rely on this for navigation.' : ''
  return `Travel buddy route: ${origin} → ${destination}\n${steps}${caveat}`
}
