import { describe, expect, it } from 'vitest'
import { twoLines } from '../../model/lineAtRest'
import type { TwoLines } from '../../model/lineAtRest'
import { distanceToPolyline, pairMeasure, pairOfLines } from './connectors'
import type { Pt } from './path'

/*
 * The two lines of a connector that is drawn as a pair: the line moved to either side, with a join at every corner.
 */

const pairAt = (width: number): TwoLines => twoLines({ means: 'trusts' }, width) as TwoLines
/** How far apart the middles of the two lines of a pair of the usual width lie. */
const APART = pairMeasure(pairAt(2.5)).apart
const HALF = APART / 2

/** A way to the right, a quarter turn of `radius` in 24 chords, and a way down: each leg `leg` long. */
function roundedCorner(leg: number, radius: number): Pt[] {
  const turn: Pt[] = []
  for (let k = 0; k <= 24; k++) {
    const angle = -Math.PI / 2 + (k * Math.PI) / 48
    turn.push({ x: leg + radius * Math.cos(angle), y: radius + radius * Math.sin(angle) })
  }
  return [{ x: 0, y: 0 }, ...turn, { x: leg + radius, y: leg + radius }]
}

const farthestFrom = (line: readonly Pt[], from: readonly Pt[]): number => Math.max(...line.map((point) => distanceToPolyline(point, from)))
const nearestTo = (line: readonly Pt[], from: readonly Pt[]): number => Math.min(...line.map((point) => distanceToPolyline(point, from)))
const allFinite = (line: readonly Pt[]): boolean => line.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))

describe('the measure of a pair as a writer lays it', () => {
  it('is two lines of half the width with four fifths of it between them at the usual width: 1.25, and 3.25 from middle to middle', () => {
    expect(pairMeasure(pairAt(2.5))).toEqual({ line: 1.25, apart: 3.25 })
    expect(pairMeasure(pairAt(0.25))).toEqual({ line: 1.1, apart: 3.1 })
  })
})

describe('the two lines of a pair', () => {
  it('lie to either side of a straight run, half their distance from it, and end square to it', () => {
    const straight = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
    expect(pairOfLines(straight, APART)).toEqual([
      [{ x: 0, y: HALF }, { x: 100, y: HALF }],
      [{ x: 0, y: -HALF }, { x: 100, y: -HALF }],
    ])
    // A point on the way and a point laid twice bring no point more.
    expect(pairOfLines([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 40, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }], APART)[0]).toEqual([{ x: 0, y: HALF }, { x: 40, y: HALF }, { x: 100, y: HALF }])
  })

  it('meet in one point at a right angle: the inner line is cut where its stretches cross, the outer one runs on to its corner', () => {
    const [inner, outer] = pairOfLines([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], APART)
    expect(inner).toEqual([{ x: 0, y: HALF }, { x: 100 - HALF, y: HALF }, { x: 100 - HALF, y: 100 }])
    expect(outer).toEqual([{ x: 0, y: -HALF }, { x: 100 + HALF, y: -HALF }, { x: 100 + HALF, y: 100 }])
  })

  it('keep their distance round a corner of 24 chords within a thousandth of it', () => {
    const [inner, outer] = pairOfLines(roundedCorner(80, 12), APART)
    expect(inner).toHaveLength(27)
    expect(outer).toHaveLength(27)
    for (const [line, other] of [[inner, outer], [outer, inner]]) {
      expect(nearestTo(line, other)).toBeGreaterThan(APART * 0.999)
      expect(farthestFrom(line, other)).toBeLessThan(APART * 1.001)
    }
  })

  it('are nothing for a run of no length, for one point and for none', () => {
    expect(pairOfLines([{ x: 5, y: 5 }, { x: 5, y: 5 }], APART)).toEqual([[], []])
    expect(pairOfLines([{ x: 5, y: 5 }], APART)).toEqual([[], []])
    expect(pairOfLines([], APART)).toEqual([[], []])
    expect(pairOfLines([{ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, { x: 0, y: Number.POSITIVE_INFINITY }], APART)).toEqual([[], []])
  })

  it('go round the end of a line that turns back on itself: no point of a join lies farther from the line than the two lines lie apart', () => {
    const back = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }]
    expect(pairOfLines(back, APART)[0]).toEqual([{ x: 0, y: HALF }, { x: 100, y: HALF }, { x: 100, y: -HALF }, { x: 0, y: -HALF }])
    for (const degrees of [60, 119, 121, 150, 179, 179.99]) {
      const turn = (degrees * Math.PI) / 180
      const sharp = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100 + 100 * Math.cos(turn), y: 100 * Math.sin(turn) }]
      for (const line of pairOfLines(sharp, APART)) {
        expect(allFinite(line)).toBe(true)
        expect(line.length).toBeGreaterThanOrEqual(2)
        expect(farthestFrom(line, sharp)).toBeLessThanOrEqual(APART * 1.0001)
      }
    }
  })

  it('do not fold over themselves round a corner that is tighter than their half distance: the inner line has one sharp corner', () => {
    // A pair of width 200: its two lines lie 260 apart, and a corner is rounded with a radius of 12.
    const wide = pairMeasure(pairAt(200)).apart
    expect(wide).toBe(260)
    const [inner, outer] = pairOfLines(roundedCorner(400, 12), wide)
    expect(inner).toEqual([{ x: 0, y: 130 }, { x: expect.closeTo(282, 6), y: expect.closeTo(130, 6) }, { x: 282, y: 412 }])
    expect(outer).toHaveLength(27)
    // Legs shorter than the half distance leave the inner line nothing but its two ends.
    const [short] = pairOfLines(roundedCorner(60, 12), wide)
    expect(short).toEqual([{ x: 0, y: 130 }, { x: 72 - 130, y: 72 }])
  })

  it('write at most two points for a point read, each of them a number: 20,000 points bring 20,000 to either line', () => {
    const wave: Pt[] = Array.from({ length: 20_000 }, (_, k) => ({ x: k * 3, y: 40 * Math.sin(k / 25) }))
    const zigzag: Pt[] = Array.from({ length: 20_000 }, (_, k) => ({ x: k * 0.5, y: k % 2 === 0 ? 0 : 30 }))
    for (const line of pairOfLines(wave, APART)) {
      expect(line).toHaveLength(20_000)
      expect(allFinite(line)).toBe(true)
    }
    for (const line of pairOfLines(zigzag, APART)) {
      expect(line.length).toBeGreaterThanOrEqual(2)
      expect(line.length).toBeLessThanOrEqual(40_000)
      expect(allFinite(line)).toBe(true)
    }
  })
})
