import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { pairOfLines } from './flat/connectors'
import { atOneHeight, ONE_HEIGHT, pairInSpace, pairReach, pulledBack, runLength } from './pairInSpace'

const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z })
const far = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

describe('the two lines of a pair along a run that lies at one height', () => {
  it('are the two lines that the flat files lay over its plan, at its height', () => {
    const run = [at(0, 7, 0), at(100, 7, 0), at(100, 7, 80), at(40, 7, 120)]
    const [left, right] = pairInSpace(run, 3.25)!
    const plan = pairOfLines(
      run.map(({ x, z }) => ({ x, y: z })),
      3.25,
    )
    expect(left.map(({ x, z }) => ({ x, y: z }))).toEqual(plan[0])
    expect(right.map(({ x, z }) => ({ x, y: z }))).toEqual(plan[1])
    for (const point of [...left, ...right]) expect(point.y).toBe(7)
  })

  it('counts heights within the bound as one height', () => {
    expect(atOneHeight([at(0, 5, 0), at(9, 5 + ONE_HEIGHT / 2, 0)])).toBe(true)
    expect(atOneHeight([at(0, 5, 0), at(9, 5 + ONE_HEIGHT * 2, 0)])).toBe(false)
  })

  it('lays no pair along a run without length or with a number that is not finite', () => {
    expect(pairInSpace([at(0, 0, 0)], 3)).toBeNull()
    expect(pairInSpace([at(4, 0, 4), at(4, 0, 4)], 3)).toBeNull()
    expect(pairInSpace([at(0, 0, 0), at(Number.NaN, 0, 0)], 3)).toBeNull()
    expect(pairInSpace([at(0, 0, 0), at(Infinity, 30, 0)], 3)).toBeNull()
    expect(pairInSpace([at(0, 0, 0), at(10, 0, 0)], Number.NaN)).toBeNull()
  })
})

describe('the two lines of a pair along a run that rises', () => {
  it('lie level beside a slanted line, apart across it at every point', () => {
    const run = [at(0, 0, 0), at(30, 40, 40), at(60, 80, 80)]
    const [left, right] = pairInSpace(run, 4)!
    left.forEach((point, i) => {
      expect(point.y).toBe(run[i].y)
      expect(right[i].y).toBe(run[i].y)
      expect(far(point, right[i])).toBeCloseTo(4, 9)
      // Across the line: the way from one to the other is square to the way of the line.
      expect((right[i].x - point.x) * 30 + (right[i].z - point.z) * 40).toBeCloseTo(0, 9)
    })
  })

  it('go up an upright piece on the side of the leg before it, without a twist', () => {
    const run = [at(0, 0, 0), at(50, 0, 0), at(50, 90, 0), at(120, 90, 0)]
    const [left, right] = pairInSpace(run, 6)!
    expect(left).toEqual([at(0, 0, 3), at(50, 0, 3), at(50, 90, 3), at(120, 90, 3)])
    expect(right).toEqual([at(0, 0, -3), at(50, 0, -3), at(50, 90, -3), at(120, 90, -3)])
  })

  it('take the side of the first leg after an upright piece that begins the run, and the x axis where all of it stands on end', () => {
    const [left] = pairInSpace([at(0, 0, 0), at(0, 60, 0), at(0, 60, 40)], 2)!
    expect(left.map(({ x }) => x)).toEqual([-1, -1, -1])
    const [up, down] = pairInSpace([at(5, 0, 5), at(5, 80, 5)], 2)!
    expect(up).toEqual([at(6, 0, 5), at(6, 80, 5)])
    expect(down).toEqual([at(4, 0, 5), at(4, 80, 5)])
  })

  it('meet at a corner as seen from above on the line that halves it, as far out as twice the half distance', () => {
    const square = pairInSpace([at(0, 0, 0), at(40, 10, 0), at(40, 20, 40)], 2)!
    expect(far(square[0][1], square[1][1])).toBeCloseTo(2 * Math.SQRT2, 9)
    const sharp = pairInSpace([at(0, 0, 0), at(40, 10, 0), at(0, 20, 1)], 2)!
    expect(far(sharp[0][1], sharp[1][1])).toBeCloseTo(4, 9)
    for (const point of [...sharp[0], ...sharp[1]]) expect(Number.isFinite(point.x + point.y + point.z)).toBe(true)
  })
})

describe('where the two lines of a pair end at an arrowhead', () => {
  it('is where the head is as wide as the whole pair, and never past its base', () => {
    expect(pairReach({ length: 20, width: 10 }, 5)).toBe(10)
    expect(pairReach({ length: 20, width: 10 }, 5, 0.5)).toBe(20)
    expect(pairReach({ length: 20, width: 10 }, 40)).toBe(20)
    expect(pairReach({ length: 0, width: 10 }, 5)).toBe(0)
    expect(pairReach({ length: 20, width: 0 }, 5)).toBe(0)
  })

  it('pulls a line back to there from both ends and leaves a run that ends farther off as it is', () => {
    const run = [at(6, 0, 0), at(50, 0, 0), at(94, 0, 0)]
    const pulled = pulledBack([run], { tip: at(0, 0, 0), reach: 10 }, { tip: at(100, 0, 0), reach: 4 })
    expect(pulled).toEqual([[at(10, 0, 0), at(50, 0, 0), at(94, 0, 0)]])
    expect(pulledBack([run], null, null)).toEqual([run])
  })

  it('leaves out a run of which nothing is left, and goes on into the next', () => {
    const runs = [
      [at(6, 0, 0), at(9, 0, 0)],
      [at(12, 0, 0), at(40, 0, 0)],
    ]
    expect(pulledBack(runs, { tip: at(0, 0, 0), reach: 15 }, null)).toEqual([[at(15, 0, 0), at(40, 0, 0)]])
    expect(pulledBack(runs, { tip: at(0, 0, 0), reach: 60 }, null)).toEqual([])
    expect(runLength(runs[1])).toBe(28)
  })
})
