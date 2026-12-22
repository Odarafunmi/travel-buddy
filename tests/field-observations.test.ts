import { describe, expect, test } from 'vitest'
import { parseFieldObservation } from '@/lib/field-observations'

describe('field observation validation', () => {
  test('normalizes one submitted segment without identity or GPS fields', () => {
    expect(parseFieldObservation({
      testerName: 'ignored', lat: 6.5, lng: 3.4,
      segments: [{ from: ' Ketu ', to: ' Oshodi ', vehicle: 'yellow_bus', farePaid: 500, minutes: '25', call: ' Oshodi! ', notes: 'Ask locally' }],
    })).toEqual({
      segments: [{ from: 'Ketu', to: 'Oshodi', vehicle: 'yellow_bus', farePaid: 500, minutes: 25, call: 'Oshodi!', notes: 'Ask locally' }],
      contextNote: '',
    })
  })

  test('rejects invalid routes, fares, vehicles, and oversized submissions', () => {
    const base = { segments: [{ from: 'Ketu', to: 'Oshodi', vehicle: 'yellow_bus', farePaid: 500 }] }
    expect(() => parseFieldObservation({ ...base, segments: Array(9).fill(base.segments[0]) })).toThrow('one and eight')
    expect(() => parseFieldObservation({ segments: [{ ...base.segments[0], farePaid: -1 }] })).toThrow('fare')
    expect(() => parseFieldObservation({ segments: [{ ...base.segments[0], vehicle: 'rocket' }] })).toThrow('vehicle')
    expect(() => parseFieldObservation({ segments: [{ ...base.segments[0], to: 'Ketu' }] })).toThrow('different places')
  })
})
