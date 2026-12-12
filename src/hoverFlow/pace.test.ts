import { describe, expect, it } from 'vitest'
import { BEAT_MS, phaseAt } from './pace'

describe('how far the beat has gone', () => {
  it('is nothing at the moment it is counted from', () => {
    expect(phaseAt(5000, 5000)).toBe(0)
  })

  it('is a half after half a beat', () => {
    expect(phaseAt(5000 + BEAT_MS / 2, 5000)).toBe(0.5)
  })

  it('begins anew after a whole beat', () => {
    expect(phaseAt(5000 + BEAT_MS, 5000)).toBe(0)
    expect(phaseAt(5000 + BEAT_MS * 2.5, 5000)).toBe(0.5)
  })
})
