import { describe, expect, it, vi } from 'vitest'
import type { Vec3 } from '../model/types'
import { freehandHead } from './head'
import { freehandRun } from './run'

/*
 * What the line and the head of a connector by hand cost, held by counting: the pieces that come back and the
 * numbers taken from the generators. The count is made here, by a generator that stands in for the folder's own.
 */

const count = vi.hoisted(() => ({ taken: 0, generators: 0 }))

vi.mock('./seed', async (importOriginal) => {
  const real = await importOriginal<typeof import('./seed')>()
  return {
    ...real,
    chance: (seed: number) => {
      const next = real.chance(seed)
      count.generators += 1
      return () => {
        count.taken += 1
        return next()
      }
    },
  }
})

/** A level way of a length, turned a little more for each number. */
function levelWay(length: number, at = 0): Vec3[] {
  const [x, z] = at % 2 === 0 ? [length, 0] : [0, length]
  return [
    { x: at, y: at % 7, z: -at },
    { x: at + x, y: at % 7, z: -at + z },
  ]
}

/** What some work costs: what it counted, with the numbers taken and the generators made meanwhile. */
function costOf(work: () => number): { counted: number; taken: number; generators: number } {
  count.taken = 0
  count.generators = 0
  return { counted: work(), taken: count.taken, generators: count.generators }
}

/** The pieces of the whole lines of some ways of a length, in one pass. */
function piecesOf(ways: number, length: number, pass: 1 | 2): number {
  let pieces = 0
  for (let at = 0; at < ways; at++) pieces += freehandRun(`c${at}`, levelWay(length, at), 0, length, pass).length - 1
  return pieces
}

describe('what the lines of connectors by hand cost', () => {
  it('is 720,000 pieces and 160,000 numbers for 40,000 ways of 300 in one pass', () => {
    expect(costOf(() => piecesOf(40_000, 300, 1))).toEqual({ counted: 720_000, taken: 160_000, generators: 160_000 })
  })

  it('is as much again for their second pass', () => {
    expect(costOf(() => piecesOf(40_000, 300, 2))).toEqual({ counted: 720_000, taken: 160_000, generators: 160_000 })
  })

  it('is 64 knots at the most a pass, however long the way', () => {
    for (const length of [6_400, 100_000, 10_000_000]) {
      for (const pass of [1, 2] as const) {
        const cost = costOf(() => piecesOf(1, length, pass))
        expect([length, pass, cost.generators, cost.taken]).toEqual([length, pass, 64, 64])
      }
    }
    expect(costOf(() => piecesOf(1, 100_000, 1)).counted).toBe(384)
  })

  it('is the two knots that a trimmed line stands between', () => {
    const trimmed = costOf(() => freehandRun('c1', levelWay(5_000), 1_210, 1_290, 1).length - 1)
    expect(trimmed).toEqual({ counted: 6, taken: 2, generators: 2 })
  })

  it('is the knots of the cable on the trunk of a strand and its own beside it: 64 of each at the most a pass', () => {
    const cable = { seed: 'c0', lane: 0, turned: false }
    const short = costOf(() => freehandRun('c1', levelWay(900), 0, 900, 1, undefined, undefined, { ...cable, from: 300, to: 600 }).length - 1)
    // Its own knots 0 to 3 and 6 to 9, and the knots 0 to 4 of the cable: the four on a trunk of 300 and the next, where the strand leaves it.
    expect(short).toEqual({ counted: 54, taken: 13, generators: 13 })
    for (const pass of [1, 2] as const) {
      const long = costOf(() => freehandRun('c1', levelWay(10_000_000), 0, 10_000_000, pass, undefined, undefined, { ...cable, from: 1_000, to: 9_999_000 }).length - 1)
      expect(long.counted).toBe(384)
      expect(long.generators).toBeLessThanOrEqual(128)
      expect(long.taken).toBe(long.generators)
    }
  })

  it('is no number for a way that comes back clean', () => {
    expect(costOf(() => freehandRun('c1', [{ x: 0, y: 0, z: 0 }], 0, 10, 1).length)).toEqual({ counted: 1, taken: 0, generators: 0 })
    expect(costOf(() => freehandRun('c1', levelWay(300), Number.NaN, 10, 1).length)).toEqual({ counted: 2, taken: 0, generators: 0 })
    expect(costOf(() => freehandRun('c1', [{ x: 0, y: 0, z: 0 }, { x: 0, y: 300, z: 0 }], 0, 300, 1).length)).toEqual({ counted: 19, taken: 0, generators: 0 })
  })
})

describe('what the open heads of connectors by hand cost', () => {
  it('is 4 cubics and 34 numbers a head, whatever its size', () => {
    for (const length of [11, 40, 4_000]) {
      const cost = costOf(() => freehandHead('c1', 'end', 0, 0, 1, 0, length).length / 8)
      expect(cost).toEqual({ counted: 4, taken: 34, generators: 2 })
    }
    expect(costOf(() => freehandHead('c1', 'end', 0, 0, 0, 0, 15).length)).toEqual({ counted: 0, taken: 0, generators: 0 })
  })
})
