import { VEHICLES } from './types'
import type { Vehicle } from './types'

export interface FieldObservationSegment {
  from: string
  to: string
  vehicle: Vehicle
  farePaid: number
  minutes: number | null
  call: string
  notes: string
}

export interface FieldObservationInput {
  segments: FieldObservationSegment[]
  contextNote: string
}

const vehicles = new Set(Object.keys(VEHICLES))
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max

export function parseFieldObservation(value: unknown): FieldObservationInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Submit a route observation.')
  const input = value as Record<string, unknown>
  if (!Array.isArray(input.segments) || input.segments.length < 1 || input.segments.length > 8) {
    throw new Error('Add between one and eight ride or walk segments.')
  }
  if (input.contextNote !== undefined && !text(input.contextNote, 300)) throw new Error('The overall note must be 300 characters or fewer.')
  const segments = input.segments.map((entry, index): FieldObservationSegment => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Segment ${index + 1} is invalid.`)
    const segment = entry as Record<string, unknown>
    const from = typeof segment.from === 'string' ? segment.from.trim() : ''
    const to = typeof segment.to === 'string' ? segment.to.trim() : ''
    if (from.length < 2 || from.length > 100 || to.length < 2 || to.length > 100) throw new Error(`Segment ${index + 1}: enter both place names (2–100 characters).`)
    if (from.toLocaleLowerCase() === to.toLocaleLowerCase()) throw new Error(`Segment ${index + 1}: choose different places.`)
    if (typeof segment.vehicle !== 'string' || !vehicles.has(segment.vehicle)) throw new Error(`Segment ${index + 1}: choose a listed vehicle.`)
    if (!Number.isInteger(segment.farePaid) || Number(segment.farePaid) < 0 || Number(segment.farePaid) > 100000) throw new Error(`Segment ${index + 1}: enter a fare from ₦0 to ₦100,000.`)
    const minutes = segment.minutes === '' || segment.minutes === null || segment.minutes === undefined ? null : Number(segment.minutes)
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 300)) throw new Error(`Segment ${index + 1}: minutes must be between 1 and 300, or left blank.`)
    if (segment.call !== undefined && !text(segment.call, 120)) throw new Error(`Segment ${index + 1}: call-out must be 120 characters or fewer.`)
    if (segment.notes !== undefined && !text(segment.notes, 300)) throw new Error(`Segment ${index + 1}: notes must be 300 characters or fewer.`)
    return {
      from,
      to,
      vehicle: segment.vehicle as Vehicle,
      farePaid: Number(segment.farePaid),
      minutes,
      call: typeof segment.call === 'string' ? segment.call.trim() : '',
      notes: typeof segment.notes === 'string' ? segment.notes.trim() : '',
    }
  })
  const contextNote = typeof input.contextNote === 'string' ? input.contextNote.trim() : ''
  return { segments, contextNote }
}
