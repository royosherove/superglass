import { describe, expect, it } from 'vitest'
import { Pulses, PULSE_SECONDS } from './pulses'
import { RateMeter } from './rateMeter'

describe('RateMeter', () => {
  it('settles on a steady rate and barely ripples between events', () => {
    const meter = new RateMeter()
    // Four events a second, one every quarter of a second, sampled every sixtieth.
    const readings: number[] = []
    for (let frame = 1; frame <= 60 * 30; frame++) {
      meter.add(frame % 15 === 0 ? 1 : 0, 1 / 60)
      if (frame > 60 * 20) readings.push(meter.value)
    }
    const mean = readings.reduce((a, b) => a + b, 0) / readings.length
    expect(mean).toBeCloseTo(4, 1)
    expect(Math.max(...readings) - Math.min(...readings)).toBeLessThan(0.15)
  })

  it('gives the same answer however time is sliced', () => {
    const fine = new RateMeter()
    const coarse = new RateMeter()
    for (let i = 0; i < 600; i++) fine.add(i % 2 === 0 ? 1 : 0, 0.01)
    for (let i = 0; i < 60; i++) coarse.add(5, 0.1)
    expect(fine.value).toBeCloseTo(coarse.value, 0)
  })

  it('falls back to zero when nothing arrives, and clears at once when told to', () => {
    const meter = new RateMeter()
    for (let i = 0; i < 600; i++) meter.add(1, 0.1)
    expect(meter.value).toBeCloseTo(10, 1)
    for (let i = 0; i < 300; i++) meter.add(0, 0.1)
    expect(meter.value).toBe(0)
    meter.add(50, 1)
    expect(meter.value).toBeGreaterThan(0)
    meter.clear()
    expect(meter.value).toBe(0)
  })

  it('ignores a stretch of no time', () => {
    const meter = new RateMeter()
    meter.add(5, 0)
    meter.add(5, -1)
    meter.add(5, Number.NaN)
    expect(meter.value).toBe(0)
  })
})

describe('Pulses', () => {
  it('jump up and ease out over the pulse time', () => {
    const pulses = new Pulses()
    expect(pulses.active).toBe(false)
    pulses.bump('a', 1)
    expect(pulses.of('a')).toBe(1)
    expect(pulses.active).toBe(true)
    pulses.fade(PULSE_SECONDS / 2)
    expect(pulses.of('a')).toBeCloseTo(0.25)
    pulses.fade(PULSE_SECONDS / 2)
    expect(pulses.of('a')).toBe(0)
    expect(pulses.active).toBe(false)
  })

  it('keep the stronger of two bumps', () => {
    const pulses = new Pulses()
    pulses.bump('a', 0.5)
    pulses.bump('a', 1)
    pulses.bump('a', 0.2)
    expect(pulses.of('a')).toBe(1)
    expect(pulses.of('b')).toBe(0)
    pulses.clear()
    expect(pulses.active).toBe(false)
  })

  it('keeps the pulse that each colour raised at its own strength and its own fading, and answers for the colours that count', () => {
    const pulses = new Pulses()
    pulses.bump('a', 1, '#111111')
    pulses.fade(PULSE_SECONDS / 2)
    pulses.bump('a', 1, '#222222')
    expect(pulses.of('a')).toBe(1)
    expect(pulses.of('a', (colour) => colour === '#111111')).toBeCloseTo(0.25)
    expect(pulses.of('a', (colour) => colour === null)).toBe(0)
    pulses.fade(PULSE_SECONDS / 2)
    expect(pulses.of('a', (colour) => colour === '#111111')).toBe(0)
    expect(pulses.of('a')).toBeCloseTo(0.25)
    pulses.fade(PULSE_SECONDS / 2)
    expect(pulses.active).toBe(false)
  })
})
