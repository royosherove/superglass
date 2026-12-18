import { describe, expect, it } from 'vitest'
import { bodyOutlines } from '../geometry/shapes3d'
import { zoneDashLengths } from '../geometry/zoneWall'
import { DASHES_MOST, dashedStrokes, dashesRound, onceRound } from './dashes'
import { freehandOutline } from './outline'
import { strokesOf } from './pieces'

/*
 * A line by hand in dashes: the pieces of its strokes that are drawn.
 */

const line = (...numbers: number[]): Float64Array => Float64Array.from(numbers)
const lengthOf = (stroke: Float64Array): number => {
  let length = 0
  for (let at = 2; at < stroke.length; at += 2) length += Math.hypot(stroke[at] - stroke[at - 2], stroke[at + 1] - stroke[at - 1])
  return length
}

describe('the dashes of a line by hand', () => {
  it('begin with a dash, each as long as asked with the gap asked between them, and the last is what is left', () => {
    const dashes = dashedStrokes([line(0, 0, 110, 0)], 30, 18)
    expect(dashes.map((dash) => Array.from(dash))).toEqual([
      [0, 0, 30, 0],
      [48, 0, 78, 0],
      [96, 0, 110, 0],
    ])
  })

  it('leave out a last dash that the end of its stroke cuts to under a quarter of a dash, and keep one of a quarter', () => {
    expect(dashedStrokes([line(0, 0, 103, 0)], 30, 18)).toHaveLength(2)
    expect(dashedStrokes([line(0, 0, 103.5, 0)], 30, 18).map((dash) => Array.from(dash))[2]).toEqual([96, 0, 103.5, 0])
  })

  it('keep every bend of their stroke: a dash goes round a corner', () => {
    const [first, second] = dashedStrokes([line(0, 0, 20, 0, 20, 40)], 30, 10)
    expect(Array.from(first!)).toEqual([0, 0, 20, 0, 20, 10])
    expect(Array.from(second!)).toEqual([20, 20, 20, 40])
  })

  it('begin anew with a dash on every stroke, and a stroke that ends in a gap ends there', () => {
    const dashes = dashedStrokes([line(0, 0, 35, 0), line(0, 10, 12, 10)], 30, 10)
    expect(dashes.map((dash) => Array.from(dash))).toEqual([
      [0, 0, 30, 0],
      [0, 10, 12, 10],
    ])
  })

  it.each([
    ['a dash of nought', 0, 10],
    ['a dash under nought', -5, 10],
    ['a gap of nought', 30, 0],
    ['a dash that is no number', Number.NaN, 10],
    ['a gap that is not finite', 30, Number.POSITIVE_INFINITY],
  ])('hand the strokes back whole for %s: a whole line, never nothing', (_, ink, gap) => {
    const strokes = [line(0, 0, 100, 0)]
    expect(dashedStrokes(strokes, ink, gap)).toEqual(strokes)
  })

  it('hand the strokes back whole where the way has no finite length', () => {
    const strokes = [line(0, 0, Number.POSITIVE_INFINITY, 0)]
    expect(dashedStrokes(strokes, 30, 10)).toEqual(strokes)
  })

  it('are never more than the bound: on a longer way the pattern is stretched, a dash to its gap as asked', () => {
    const way = 1_000_000
    const dashes = dashedStrokes([line(0, 0, way, 0)], 3, 1)
    expect(dashes).toHaveLength(DASHES_MOST)
    const inked = dashes.reduce((sum, dash) => sum + lengthOf(dash), 0)
    expect(inked / way).toBeCloseTo(3 / 4, 6)
    // A way that the bound allows keeps the lengths that were asked.
    expect(dashedStrokes([line(0, 0, 4 * DASHES_MOST, 0)], 3, 1)).toHaveLength(DASHES_MOST)
    expect(lengthOf(dashedStrokes([line(0, 0, 4 * DASHES_MOST, 0)], 3, 1)[0]!)).toBeCloseTo(3, 9)
  })

  it.each(['dashed', 'dotted'] as const)('are never more than the bound round a zone in one pass and in two, at every size from nought to 1e154: %s', (dash) => {
    const sizes = [0, 1e-9, 1, 50, 3_000, 100_000, 1e6, 1e15, 1e154]
    let most = 0
    for (const width of sizes) {
      for (const depth of sizes) {
        for (const wide of [0, 2, 100]) {
          for (const passes of [1, 2] as const) {
            const { ink, gap } = zoneDashLengths(wide, dash)
            most = Math.max(most, dashesRound(strokesOf(freehandOutline('zone', bodyOutlines('zone', width, depth), passes)), ink, gap, wide).length)
          }
        }
      }
    }
    expect(most).toBeLessThanOrEqual(DASHES_MOST)
    expect(most).toBeGreaterThan(DASHES_MOST - 8)
  })

  it('are never more than the bound on several strokes, each of which begins with a dash of its own', () => {
    // By their share of a way of 512 dashes these three strokes have 200.5, 150.5 and 161: two of them end in half a dash more.
    const strokes = [line(0, 0, 1_604, 0), line(0, 10, 1_204, 10), line(0, 20, 1_288, 20)]
    for (const times of [1, 1_000]) {
      const dashes = dashedStrokes(strokes.map((stroke) => stroke.map((number) => number * times)), 3, 1)
      expect(dashes.length).toBeLessThanOrEqual(DASHES_MOST)
      expect(dashes.length).toBeGreaterThan(DASHES_MOST - 3)
    }
  })

  it('keep a dash on each of more strokes than the bound has dashes', () => {
    const strokes = Array.from({ length: DASHES_MOST + 88 }, (_, row) => line(0, row, 100, row))
    expect(dashedStrokes(strokes, 3, 1)).toHaveLength(strokes.length)
    // Half as many strokes as the bound, each of 25 dashes by what was asked: a dash each at the least, and no more than the bound.
    const half = dashedStrokes(strokes.slice(0, DASHES_MOST / 2), 3, 1)
    expect(half.length).toBeGreaterThanOrEqual(DASHES_MOST / 2)
    expect(half.length).toBeLessThanOrEqual(DASHES_MOST)
  })

  it('make nothing of a stroke of one point, and nothing of no strokes', () => {
    expect(dashedStrokes([line(5, 5)], 30, 10)).toEqual([])
    expect(dashedStrokes([], 30, 10)).toEqual([])
  })
})

/** A square of 100 walked clockwise from its upper left corner, that runs 30 past its start along its first side. */
const ROUND = line(0, 0, 100, 0, 100, 100, 0, 100, 0, 0, 30, 0)

describe('a stroke that runs past its start, once round', () => {
  it('ends where it comes back nearest to its start, and that much earlier that is asked to stay clear', () => {
    expect(Array.from(onceRound(ROUND))).toEqual([0, 0, 100, 0, 100, 100, 0, 100, 0, 0])
    expect(Array.from(onceRound(ROUND, 20))).toEqual([0, 0, 100, 0, 100, 100, 0, 100, 0, 20])
    expect(Array.from(onceRound(ROUND, 150))).toEqual([0, 0, 100, 0, 100, 100, 50, 100])
  })

  it('comes back near its start, not onto it: it ends at the place of its last quarter that is nearest', () => {
    const near = line(0, 0, 100, 0, 100, 100, 0, 100, 4, 3, 30, -2)
    const ended = Array.from(onceRound(near))
    expect(ended.slice(0, 8)).toEqual([0, 0, 100, 0, 100, 100, 0, 100])
    expect(Math.sqrt(ended[8]! * ended[8]! + ended[9]! * ended[9]!)).toBeLessThan(5)
  })

  it('is handed back as it is where it does not come back: a side, a free line, a stroke with no way', () => {
    for (const open of [line(0, 0, 100, 0), line(0, 0, 100, 0, 100, 100), line(5, 5), line(0, 0, Number.NaN, 0)]) expect(onceRound(open, 9)).toBe(open)
  })

  it('is nothing where what must stay clear is the whole way', () => {
    expect(Array.from(onceRound(ROUND, 400))).toEqual([])
  })
})

describe('the dashes of a line round a ring', () => {
  it('end half a gap before the start of the line: no dash lies on the first, and none on the stretch past the start', () => {
    const dashes = dashesRound([ROUND], 30, 20)
    // The way round is 400; dashes begin every 50; the one from 350 would end at 380, and is cut at 390 less nothing: whole.
    expect(dashes).toHaveLength(8)
    expect(Array.from(dashes[7]!)).toEqual([0, 50, 0, 20])
    // With a gap of 30 the way of dashes ends at 385: the dash from 360 is cut there.
    expect(Array.from(dashesRound([ROUND], 30, 30)[6]!)).toEqual([0, 40, 0, 15])
  })

  it('cut each dash shorter by what its ends are seen longer, and stay clear by that much more', () => {
    const dashes = dashesRound([ROUND], 30, 20, 6)
    expect(Array.from(dashes[0]!)).toEqual([0, 0, 24, 0])
    expect(Array.from(dashes[1]!)).toEqual([50, 0, 74, 0])
    // The way of dashes ends at 400 - 10 - 6: the last dash, from 350, ends at 374, seen to 377: 20 and a half width before the start of the first as it is seen.
    expect(Array.from(dashes[dashes.length - 1]!)).toEqual([0, 50, 0, 26])
  })
})
