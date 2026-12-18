import { describe, expect, it } from 'vitest'
import { freehandHead } from './head'
import { CUBIC, FREEHAND, freehandLine } from './line'
import { strokesOf } from './pieces'
import { chance, seedOf } from './seed'

const TURN = (FREEHAND.headTurn * Math.PI) / 180

/** Where a stroke of a head ends when it is drawn clean: `length` back from the tip, turned off the line to one side. */
function cleanEnd(tipX: number, tipZ: number, heading: number, length: number, side: 1 | -1): [number, number] {
  const back = heading + Math.PI + side * TURN
  return [tipX + Math.cos(back) * length, tipZ + Math.sin(back) * length]
}

/** The push of a stroke of a head of a length. */
function pushOf(length: number): number {
  return Math.min(FREEHAND.amp, length * FREEHAND.ampShare) * FREEHAND.headCalm
}

describe('an open arrowhead by hand', () => {
  it('is two strokes of two passes: 4 cubics', () => {
    expect(freehandHead('c1', 'end', 100, 50, 1, 0, 13.4)).toHaveLength(4 * CUBIC)
  })

  it('draws each stroke as a free line from the tip, by the seed of its end and its letter', () => {
    const [tipX, tipZ, heading, length] = [100, 50, 0.7, 13.4]
    for (const end of ['start', 'end'] as const) {
      const expected: number[] = []
      for (const [letter, side] of [
        ['a', 1],
        ['b', -1],
      ] as const) {
        const [endX, endZ] = cleanEnd(tipX, tipZ, heading, length, side)
        freehandLine(chance(seedOf(`c1|head|${end}|${letter}`)), tipX, tipZ, endX, endZ, { passes: 2, calm: FREEHAND.headCalm }, expected)
      }
      const head = freehandHead('c1', end, tipX, tipZ, Math.cos(heading), Math.sin(heading), length)
      expected.forEach((number, at) => expect(head[at]).toBeCloseTo(number, 2))
    }
  })

  it('turns each stroke headTurn off the line, one to each side, and makes each as long as the head', () => {
    const length = 20
    for (let seed = 0; seed < 200; seed++) {
      const heading = seed * 0.37
      const head = freehandHead(`c${seed}`, 'end', 10, -30, Math.cos(heading), Math.sin(heading), length)
      const reach = pushOf(length) / 2 + 0.02
      for (let cubic = 0; cubic < 4; cubic++) {
        const [endX, endZ] = cleanEnd(10, -30, heading, length, cubic < 2 ? 1 : -1)
        const at = cubic * CUBIC
        expect(Math.hypot(head[at] - 10, head[at + 1] + 30)).toBeLessThanOrEqual(reach)
        expect(Math.hypot(head[at + 6] - endX, head[at + 7] - endZ)).toBeLessThanOrEqual(reach)
      }
    }
  })

  it('is as wide as the head of today and nine tenths as long', () => {
    const head = freehandHead('c1', 'end', 0, 0, 1, 0, 100)
    const [a, b] = [head.slice(6, 8), head.slice(2 * CUBIC + 6, 2 * CUBIC + 8)]
    expect(Math.abs(Math.abs(a[1] - b[1]) - 88)).toBeLessThan(1.5)
    expect(Math.abs(-a[0] - 90)).toBeLessThan(1)
    expect(Math.abs(-b[0] - 90)).toBeLessThan(1)
  })

  it('is the same head whatever the length of the direction it is handed', () => {
    const unit = freehandHead('c1', 'end', 0, 0, 0.6, 0.8, 15)
    const long = freehandHead('c1', 'end', 0, 0, 300, 400, 15)
    unit.forEach((number, at) => expect(long[at]).toBeCloseTo(number, 9))
  })

  it('is the same head at every call, another at the other end and for another connector', () => {
    const head = freehandHead('c1', 'end', 0, 0, 1, 0, 15)
    expect(freehandHead('c1', 'end', 0, 0, 1, 0, 15)).toEqual(head)
    expect(freehandHead('c1', 'start', 0, 0, 1, 0, 15)).not.toEqual(head)
    expect(freehandHead('c2', 'end', 0, 0, 1, 0, 15)).not.toEqual(head)
    expect(head.slice(0, 2 * CUBIC)).not.toEqual(head.slice(2 * CUBIC))
  })

  it('stays within its length and the push of a line from its tip', () => {
    for (let seed = 0; seed < 300; seed++) {
      const head = freehandHead(`c${seed}`, seed % 2 === 0 ? 'end' : 'start', 0, 0, 1, 0, 11 + (seed % 30))
      for (let at = 0; at < head.length; at += 2) expect(Math.hypot(head[at], head[at + 1])).toBeLessThanOrEqual(11 + (seed % 30) + 3)
    }
  })

  it('is each stroke once for a pen of one pass: the first pass of the two', () => {
    const twice = freehandHead('c1', 'end', 100, 50, 1, 0, 13.4)
    const once = freehandHead('c1', 'end', 100, 50, 1, 0, 13.4, 1)
    expect(Array.from(once)).toEqual([...twice.subarray(0, CUBIC), ...twice.subarray(2 * CUBIC, 3 * CUBIC)])
  })

  it('is cut into 4 strokes of 7 points', () => {
    const strokes = strokesOf(freehandHead('c1', 'end', 0, 0, 1, 0, 15))
    expect(strokes.map((stroke) => stroke.length)).toEqual([14, 14, 14, 14])
  })

  it('is nothing where its direction or its length is nought or not finite', () => {
    const none = new Float64Array(0)
    expect(freehandHead('c1', 'end', 0, 0, 0, 0, 15)).toEqual(none)
    expect(freehandHead('c1', 'end', 0, 0, 1, 0, 0)).toEqual(none)
    expect(freehandHead('c1', 'end', 0, 0, 1, 0, -4)).toEqual(none)
    expect(freehandHead('c1', 'end', 0, 0, Number.NaN, 0, 15)).toEqual(none)
    expect(freehandHead('c1', 'end', Infinity, 0, 1, 0, 15)).toEqual(none)
    expect(freehandHead('c1', 'end', 0, 0, 1, 0, Infinity)).toEqual(none)
  })
})
