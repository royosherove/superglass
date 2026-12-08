import { describe, expect, it } from 'vitest'
import { clothHangs, FLUTTER_MS, frameAt, FRAMES, motionInUse, phaseOf, STEP_MS, STILL_FRAME, untilNextStep, WAVE_REACH, waves } from './wave'

/** The pictures a flag shows over a stretch of time, one reading every step. */
const shown = (from: number, steps: number, read: (now: number) => number): number[] => Array.from({ length: steps }, (_, step) => read(from + step * STEP_MS))

describe('the motion of a start or an end flag', () => {
  it('"Still": picture one at every moment, whatever stirs', () => {
    expect(shown(0, 20, (now) => frameAt(now, 2, 'still', 0, true))).toEqual(new Array(20).fill(STILL_FRAME))
  })

  it('"Keeps waving": a picture every 160 ms, all four in turn, for as long as it is asked', () => {
    expect(shown(0, 8, (now) => frameAt(now, 0, 'always', null, false))).toEqual([0, 1, 2, 3, 0, 1, 2, 3])
    expect(frameAt(STEP_MS - 1, 0, 'always', null, false)).toBe(0)
  })

  it('"Waves a little": a flag that newly stands flutters for two seconds through all four pictures, then stands on picture one', () => {
    const since = 10_000
    const fluttering = shown(since, FLUTTER_MS / STEP_MS, (now) => frameAt(now, 0, 'little', since, false))
    expect(new Set(fluttering)).toEqual(new Set([0, 1, 2, 3]))
    expect(frameAt(since + FLUTTER_MS, 0, 'little', since, false)).toBe(STILL_FRAME)
    expect(shown(since + FLUTTER_MS, 30, (now) => frameAt(now, 3, 'little', since, false))).toEqual(new Array(30).fill(STILL_FRAME))
  })

  it('"Waves a little": it steps while the stage stirs, and returns to picture one when the stir ends', () => {
    expect(new Set(shown(50_000, 8, (now) => frameAt(now, 1, 'little', null, true)))).toEqual(new Set([0, 1, 2, 3]))
    expect(frameAt(50_000 + 3 * STEP_MS, 1, 'little', null, false)).toBe(STILL_FRAME)
  })

  it('"Waves a little": a lone drawing (a hover, a selection) keeps the picture a flag had: the clock is not read', () => {
    expect(waves(123_456, 'little', null, false)).toBe(false)
    expect(shown(123_456, 12, (now) => frameAt(now, 2, 'little', null, false))).toEqual(new Array(12).fill(STILL_FRAME))
    // A flag that fluttered long ago is at rest as well.
    expect(waves(123_456, 'little', 1000, false)).toBe(false)
  })

  it('less motion asked of the system, or a picture being made, makes every motion "Still"', () => {
    for (const chosen of ['still', 'little', 'always'] as const) {
      expect(motionInUse(chosen, true, false)).toBe('still')
      expect(motionInUse(chosen, false, true)).toBe('still')
      expect(motionInUse(chosen, false, false)).toBe(chosen)
    }
  })

  it('gives shapes phases that differ, each within the four pictures, the same for one id every time', () => {
    const ids = Array.from({ length: 40 }, (_, index) => `shape-${index}`)
    const phases = ids.map(phaseOf)
    expect(new Set(phases)).toEqual(new Set([0, 1, 2, 3]))
    expect(phases.every((phase) => Number.isInteger(phase) && phase >= 0 && phase < FRAMES)).toBe(true)
    expect(ids.map(phaseOf)).toEqual(phases)
    // Two flags of different phases show different pictures at one moment of the wave.
    expect(frameAt(0, 0, 'always', null, false)).not.toBe(frameAt(0, 1, 'always', null, false))
  })

  it('waits until the next step of the one clock, never longer than a step', () => {
    expect(untilNextStep(0)).toBe(STEP_MS)
    expect(untilNextStep(STEP_MS - 10)).toBe(10)
    expect(untilNextStep(5 * STEP_MS + 1)).toBe(STEP_MS - 1)
  })

  it('moves the cloth\'s free edge by a fifth of the cloth\'s height or more between its extremes, and holds it at the pole', () => {
    const freeEdge = Array.from({ length: FRAMES }, (_, frame) => clothHangs(1, frame))
    const travel = (Math.max(...freeEdge) - Math.min(...freeEdge)) * WAVE_REACH
    expect(travel).toBeGreaterThanOrEqual(1 / 5)
    for (let frame = 0; frame < FRAMES; frame++) expect(clothHangs(0, frame)).toBeCloseTo(0)
  })

  it('changes the outline in every picture: no two hang alike along the cloth', () => {
    const outline = (frame: number): string => [0.25, 0.5, 0.75, 1].map((along) => clothHangs(along, frame).toFixed(3)).join(' ')
    expect(new Set([0, 1, 2, 3].map(outline)).size).toBe(FRAMES)
  })
})
