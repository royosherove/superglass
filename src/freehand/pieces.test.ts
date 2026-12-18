import { describe, expect, it } from 'vitest'
import { FREEHAND, freehandLine, freehandSides } from './line'
import { strokesOf } from './pieces'
import { chance, seedOf } from './seed'

/** Two cubics that share an end, then one that stands apart. */
const JOINED_THEN_APART = Float64Array.of(0, 0, 10, 4, 20, -4, 30, 0, 30, 0, 40, 6, 50, 6, 60, 0, 60.5, 0, 70, 1, 80, 1, 90, 0)

/** The point of a cubic at `t`. */
function pointAt(cubic: ArrayLike<number>, t: number): [number, number] {
  const s = 1 - t
  const weights = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
  return [0, 1].map((axis) => weights.reduce((sum, weight, i) => sum + weight * cubic[i * 2 + axis], 0)) as [number, number]
}

/** How far a point lies from the straight piece between two points. */
function awayFromPiece(p: readonly [number, number], ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const share = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz)))
  return Math.sqrt((p[0] - ax - dx * share) ** 2 + (p[1] - az - dz * share) ** 2)
}

describe('the straight pieces of cubics', () => {
  it('cuts a cubic into six pieces whose ends are the ends of the cubic to the bit', () => {
    const cubic = Float64Array.of(0.1, 0.2, 10.3, 4.7, 20.9, -4.1, 30.3, 0.7)
    const [stroke, ...more] = strokesOf(cubic)
    expect(more).toEqual([])
    expect(stroke).toHaveLength((FREEHAND.pieces + 1) * 2)
    expect([stroke[0], stroke[1]]).toEqual([0.1, 0.2])
    expect([stroke[12], stroke[13]]).toEqual([30.3, 0.7])
    for (let piece = 1; piece < 6; piece++) {
      const [x, z] = pointAt(cubic, piece / 6)
      expect(stroke[piece * 2]).toBeCloseTo(x, 12)
      expect(stroke[piece * 2 + 1]).toBeCloseTo(z, 12)
    }
  })

  it('makes one stroke of cubics that share an end point to the bit', () => {
    const strokes = strokesOf(JOINED_THEN_APART)
    expect(strokes.map((stroke) => stroke.length)).toEqual([(2 * 6 + 1) * 2, (6 + 1) * 2])
    expect([strokes[0][12], strokes[0][13]]).toEqual([30, 0])
    expect([strokes[0][24], strokes[0][25]]).toEqual([60, 0])
    expect([strokes[1][0], strokes[1][1]]).toEqual([60.5, 0])
  })

  it('makes a stroke of every side of a ring by hand, pass by pass: its corners cross', () => {
    const out: number[] = []
    freehandSides('n1|side|0', [{ x: -60, z: -40 }, { x: 60, z: -40 }, { x: 60, z: 40 }, { x: -60, z: 40 }], 2, 1, out)
    const strokes = strokesOf(Float64Array.from(out))
    expect(strokes).toHaveLength(8)
    for (const stroke of strokes) expect(stroke).toHaveLength(14)
  })

  it('strays under 0.15 from every line by hand, and under 0.05 from the middle one of each length', () => {
    for (const length of [1, 12, 19.2, 50, 160, 161, 350, 1_000, 100_000]) {
      const strays: number[] = []
      for (let seed = 0; seed < 400; seed++) {
        const out: number[] = []
        freehandLine(chance(seedOf(`n${seed}|side|0|0`)), 0, 0, length * 0.6, length * 0.8, { passes: 2, over: true }, out)
        const cubics = Float64Array.from(out)
        for (const first of [0, 8]) {
          const cubic = cubics.subarray(first, first + 8)
          const [stroke] = strokesOf(cubic)
          let stray = 0
          for (let piece = 0; piece < 6; piece++) {
            for (let step = 1; step < 16; step++) {
              stray = Math.max(stray, awayFromPiece(pointAt(cubic, (piece + step / 16) / 6), stroke[piece * 2], stroke[piece * 2 + 1], stroke[piece * 2 + 2], stroke[piece * 2 + 3]))
            }
          }
          strays.push(stray)
        }
      }
      strays.sort((a, b) => a - b)
      expect(strays[strays.length - 1], `the most, ${length} long`).toBeLessThan(0.15)
      expect(strays[strays.length / 2], `the middle one, ${length} long`).toBeLessThan(0.05)
    }
  })

  it('cuts into as many pieces as it is asked for, one at the least and 64 at the most', () => {
    const lengths = (each: number): number[] => strokesOf(JOINED_THEN_APART, each).map((stroke) => stroke.length)
    expect(lengths(3)).toEqual([(2 * 3 + 1) * 2, (3 + 1) * 2])
    expect(lengths(3.9)).toEqual(lengths(3))
    expect(lengths(0)).toEqual([(2 + 1) * 2, (1 + 1) * 2])
    expect(lengths(-4)).toEqual(lengths(0))
    expect(lengths(Number.NaN)).toEqual(lengths(0))
    expect(lengths(1e9)).toEqual([(2 * 64 + 1) * 2, (64 + 1) * 2])
    expect(lengths(Number.POSITIVE_INFINITY)).toEqual(lengths(1e9))
  })

  it('reads whole cubics alone and makes nothing of none', () => {
    expect(strokesOf(new Float64Array(0))).toEqual([])
    expect(strokesOf(new Float64Array(7))).toEqual([])
    expect(strokesOf(JOINED_THEN_APART.subarray(0, 21)).map((stroke) => stroke.length)).toEqual([(2 * 6 + 1) * 2])
  })
})
