'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { LocateFixed, Minus, Plus, RotateCcw } from 'lucide-react'
import { decodePath } from '@/lib/geo'
import type { LatLng } from '@/lib/types'

type BaseMap = {
  boundary: string
  water: string[][]
  m: string[]
  p: string[]
  b: string[]
  rail: string[]
  ferry: string[]
  labels: [string, number, number, number][]
  tiles: Record<string, string[]>
  names?: [string, string][]
}
type Marker = { label: string; at: LatLng; kind: 'start' | 'end' | 'stop' }
export type MapCamera = { focus: (points: LatLng[]) => void }

const MAP_BG = '#f1f3ee'
const WATER = '#aadaf2'
const LAND = '#f7f8f3'
const INK = '#3c4043'
const ROUTE_BLUE = '#1a73e8'
const toTileX = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
const toTileY = (lat: number, z: number) => Math.floor((0.5 - Math.log((1 + Math.sin((lat * Math.PI) / 180)) / (1 - Math.sin((lat * Math.PI) / 180))) / (4 * Math.PI)) * 2 ** z)

export const MapCanvas = forwardRef<MapCamera, { routes?: LatLng[][]; estimatedRoutes?: LatLng[][]; markers?: Marker[]; onLocate?: () => void }>(function MapCanvas({ routes = [], estimatedRoutes = [], markers = [], onLocate }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; center: LatLng } | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 })
  const [base, setBase] = useState<BaseMap | null>(null)
  const [baseError, setBaseError] = useState(false)
  const [baseRetry, setBaseRetry] = useState(0)
  const [tiles, setTiles] = useState<Record<string, Record<string, [string, string?][]>>>({})
  const [center, setCenter] = useState<LatLng>([6.54, 3.46])
  const [mpp, setMpp] = useState(240)

  useEffect(() => {
    let active = true
    fetch('/map/base.json').then((response) => {
      if (!response.ok) throw new Error('Map data unavailable')
      return response.json()
    }).then((data: BaseMap) => { if (active) { setBase(data); setBaseError(false) } }).catch(() => { if (active) setBaseError(true) })
    return () => { active = false }
  }, [baseRetry])

  useEffect(() => {
    if (!box.current) return
    const node = box.current
    const resize = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height, dpr: Math.min(2, window.devicePixelRatio || 1) }))
    resize.observe(node)
    return () => resize.disconnect()
  }, [])

  // Load only nearby street tiles. Low zooms stay lightweight on mobile data.
  useEffect(() => {
    if (!base || !size.w || !size.h) return
    const z = mpp < 46 ? 13 : mpp < 205 ? 11 : 0
    if (!z) return
    const padLng = (size.w * mpp * (2 ** 0.5)) / (111320 * Math.cos(center[0] * Math.PI / 180))
    const padLat = (size.h * mpp * (2 ** 0.5)) / 110574
    const [west, east] = [center[1] - padLng / 2, center[1] + padLng / 2]
    const [south, north] = [center[0] - padLat / 2, center[0] + padLat / 2]
    const available = new Set(base.tiles[String(z)] ?? [])
    const max = 2 ** z
    const keys: string[] = []
    for (let x = Math.max(0, toTileX(west, z) - 1); x <= Math.min(max - 1, toTileX(east, z) + 1); x++)
      for (let y = Math.max(0, toTileY(north, z) - 1); y <= Math.min(max - 1, toTileY(south, z) + 1); y++) {
        const key = `${x}-${y}`
        if (available.has(key)) keys.push(`${z}-${key}`)
      }
    for (const key of keys) {
      if (tiles[key]) continue
      fetch(`/map/t/${key}.json`).then((r) => r.json()).then((data) => {
        const layers = Object.fromEntries(Object.entries(data as Record<string, unknown>).map(([layer, values]) => [layer, Array.isArray(values) ? values.map((v: unknown) => Array.isArray(v) ? [String(v[0]), String(v[1] ?? '')] : [String(v), '']) as [string, string?][] : []]))
        setTiles((old) => old[key] ? old : { ...old, [key]: layers })
      }).catch(() => undefined)
    }
  }, [base, center, mpp, size, tiles])

  const draw = useCallback(() => {
    const c = canvas.current
    if (!c || !size.w || !size.h) return
    const dpr = size.dpr
    c.width = Math.round(size.w * dpr)
    c.height = Math.round(size.h * dpr)
    const g = c.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = MAP_BG
    g.fillRect(0, 0, size.w, size.h)
    const kx = 111320 * Math.cos((center[0] * Math.PI) / 180)
    const toPx = ([lat, lng]: LatLng): [number, number] => [size.w / 2 + ((lng - center[1]) * kx) / mpp, size.h / 2 - ((lat - center[0]) * 110574) / mpp]
    const stroke = (path: LatLng[], color: string, width: number, dash: number[] = []) => {
      if (path.length < 2) return
      g.beginPath()
      path.forEach((p, i) => { const [x, y] = toPx(p); if (i) g.lineTo(x, y); else g.moveTo(x, y) })
      g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash); g.stroke(); g.setLineDash([])
    }
    const fill = (path: LatLng[], color: string) => {
      if (path.length < 3) return
      g.beginPath()
      path.forEach((p, i) => { const [x, y] = toPx(p); if (i) g.lineTo(x, y); else g.moveTo(x, y) })
      g.closePath(); g.fillStyle = color; g.fill()
    }
    if (base) {
      g.fillStyle = LAND; g.fillRect(0, 0, size.w, size.h)
      for (const polygon of base.water) for (const ring of polygon) fill(decodePath(ring), WATER)
      // Familiar road hierarchy: warm, wider expressways; white local streets; clear blue water.
      for (const l of base.m) { stroke(decodePath(l), '#d6bd87', 7); stroke(decodePath(l), '#f8d879', 4.2) }
      for (const l of base.p) { stroke(decodePath(l), '#dfd4b6', 5.2); stroke(decodePath(l), '#fff0c1', 3) }
      const z = mpp < 46 ? '13' : mpp < 205 ? '11' : '0'
      for (const [key, layers] of Object.entries(tiles)) {
        if (!key.startsWith(`${z}-`)) continue
        const roadLayers = z === '13' ? ['r', 'v'] : ['s', 't', 'l']
        for (const layer of roadLayers) for (const [line] of (layers[layer] ?? [])) {
          const path = decodePath(line)
          stroke(path, '#e2e4df', z === '13' ? 3.2 : 4)
          stroke(path, '#ffffff', z === '13' ? 2.1 : 2.7)
        }
      }
      if (mpp < 205) for (const l of base.b) { stroke(decodePath(l), '#fff', 5); stroke(decodePath(l), '#d3a94e', 2.7) }
      for (const l of base.rail) stroke(decodePath(l), '#a987c4', 2.1, [7, 5])
      for (const l of base.ferry) stroke(decodePath(l), '#2189bd', 1.8, [3, 5])
      stroke(decodePath(base.boundary), '#95a99c', 1.25, [4, 5])

      // Road-name labels use a halo for contrast and collision checks to stay readable.
      const occupied: { x: number; y: number; w: number; h: number }[] = []
      const drawRoadLabel = (name: string, encoded: string, fontSize: number, color = '#68716d') => {
        const path = decodePath(encoded)
        if (path.length < 2) return
        const [x, y] = toPx(path[Math.floor(path.length / 2)])
        if (x < 20 || y < 18 || x > size.w - 20 || y > size.h - 18) return
        g.font = `500 ${fontSize}px Arial, sans-serif`
        const width = Math.min(size.w * .4, g.measureText(name).width + 8)
        if (occupied.some((r) => Math.abs(x - r.x) < (width + r.w) / 2 + 9 && Math.abs(y - r.y) < (r.h + fontSize) / 2 + 7)) return
        occupied.push({ x, y, w: width, h: fontSize })
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.96)'; g.strokeText(name, x, y)
        g.fillStyle = color; g.fillText(name, x, y)
      }
      if (mpp < 280) for (const [path, name] of base.names ?? []) drawRoadLabel(name, path, mpp < 130 ? 10 : 11, '#6f5e3a')
      if (mpp < 115) for (const [key, layers] of Object.entries(tiles)) if (key.startsWith('11-')) {
        for (const layer of ['s', 't']) for (const [path, name] of layers[layer] ?? []) if (name) drawRoadLabel(name, path, 9)
      }
      const labelLimit = mpp < 68 ? 4 : mpp < 145 ? 3 : mpp < 260 ? 2 : 1
      const labelSize = mpp < 58 ? 11.5 : mpp < 175 ? 12.5 : 13.5
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `500 ${labelSize}px Arial, sans-serif`
      for (const [label, lat, lng, rank] of base.labels) {
        if (rank > labelLimit) continue
        const [x, y] = toPx([lat, lng])
        if (x < 20 || y < 15 || x > size.w - 20 || y > size.h - 15) continue
        const width = g.measureText(label).width + 5
        if (occupied.some((r) => x > r.x - width / 2 - 12 && x < r.x + r.w / 2 + 12 && y > r.y - r.h - 4 && y < r.y + r.h + 4)) continue
        occupied.push({ x, y, w: width, h: labelSize })
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(label, x, y - 1)
        g.fillStyle = rank === 1 ? INK : '#69736e'; g.fillText(label, x, y - 1)
      }
    }
    for (const line of estimatedRoutes) stroke(line, '#fff', 6)
    for (const line of estimatedRoutes) stroke(line, '#9ba49f', 3, [6, 6])
    for (const line of routes) stroke(line, 'rgba(255,255,255,.98)', 9)
    for (const line of routes) stroke(line, ROUTE_BLUE, 5.2)
    for (const [i, marker] of markers.entries()) {
      const [x, y] = toPx(marker.at)
      const color = marker.kind === 'start' ? '#188038' : marker.kind === 'end' ? '#d93025' : '#f9ab00'
      g.beginPath(); g.arc(x, y, marker.kind === 'stop' ? 5 : 8, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill()
      g.beginPath(); g.arc(x, y, marker.kind === 'stop' ? 3 : 5.5, 0, Math.PI * 2); g.fillStyle = color; g.fill()
      if (i === 0 || i === markers.length - 1) {
        const name = marker.label
        g.font = '600 12px Urbanist, sans-serif'; g.textAlign = marker.kind === 'start' ? 'left' : 'right'
        const xx = x + (marker.kind === 'start' ? 13 : -13)
        g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.95)'; g.strokeText(name, xx, y - 11)
        g.fillStyle = INK; g.fillText(name, xx, y - 11)
      }
    }
  }, [base, center, estimatedRoutes, mpp, markers, routes, size, tiles])

  useEffect(() => { draw() }, [draw])
  useImperativeHandle(ref, () => ({
    focus(points) {
      if (!points.length) return
      if (points.length === 1) { setCenter(points[0]); setMpp(140); return }
      const first = points[0]
      const last = points.at(-1)!
      const mid: LatLng = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2]
      const vertical = Math.abs(first[0] - last[0]) * 110574 / Math.max(1, size.h * 0.55)
      const horizontal = Math.abs(first[1] - last[1]) * 111320 * Math.cos(mid[0] * Math.PI / 180) / Math.max(1, size.w * 0.55)
      setCenter(mid)
      setMpp(Math.max(20, Math.min(340, Math.max(vertical, horizontal))))
    },
  }), [size])

  const zoom = (factor: number) => setMpp((n) => Math.max(8, Math.min(900, n / factor)))
  const locate = () => onLocate?.()

  return <div className="map-wrap" id="map-canvas" ref={box} aria-label="Map of Lagos State">
    <canvas ref={canvas} aria-label="Map showing Lagos State roads and neighborhoods" role="img"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, center } }}
      onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x; const dy = e.clientY - drag.current.y; const c = drag.current.center; setCenter([c[0] + dy * mpp / 110574, c[1] - dx * mpp / (111320 * Math.cos(c[0] * Math.PI / 180))]) }}
      onPointerUp={() => { drag.current = null }}
      onWheel={(e) => { if (e.deltaY) zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12) }} />
    {baseError && <div className="map-data-warning" role="status">Map details are unavailable. Route information can still appear in the trip panel. <button type="button" className="text-button" onClick={() => setBaseRetry((n) => n + 1)}>Retry map</button></div>}
    <div className="map-legend" role="group" aria-label="Map legend"><span><i className="legend-land"/>Land</span><span><i className="legend-water"/>Water</span><span><i className="legend-road"/>Main road</span><span><i className="legend-route"/>Route</span></div>
    <div className="map-credit">Map details are approximate</div>
    <div className="map-controls" aria-label="Map controls">
      <button onClick={() => { setCenter([6.54, 3.46]); setMpp(240) }} aria-label="Reset map"><RotateCcw size={17}/></button>
      <button onClick={() => zoom(1.35)} aria-label="Zoom in"><Plus size={19}/></button>
      <button onClick={() => zoom(1 / 1.35)} aria-label="Zoom out"><Minus size={19}/></button>
      <button onClick={locate} aria-label="Use my location"><LocateFixed size={18}/></button>
    </div>
  </div>
})
