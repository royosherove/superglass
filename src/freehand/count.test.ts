import { describe, expect, it, vi } from 'vitest'
import type { Vec2 } from '../model/types'
import { freehandSides } from './line'

/*
 * What a line by hand costs, held by counting: the cubics that it appends and the numbers that it takes from
 * its generators. The count is made here, by a generator that stands in for the folder's own and takes every
 * number from it.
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

/** A box about the origin. */
function box(width: number, depth: number): Vec2[] {
  return [
    { x: -width / 2, z: -depth / 2 },
    { x: width / 2, z: -depth / 2 },
    { x: width / 2, z: depth / 2 },
    { x: -width / 2, z: depth / 2 },
  ]
}

/** What the sides of some rings cost: the cubics appended, the numbers taken and the generators made. */
function costOf(rings: number, ring: (at: number) => readonly Vec2[], passes: 1 | 2): { cubics: number; taken: number; generators: number } {
  count.taken = 0
  count.generators = 0
  const out: number[] = []
  for (let at = 0; at < rings; at++) freehandSides(`n${at}|side|0`, ring(at), passes, 1, out)
  return { cubics: out.length / 8, taken: count.taken, generators: count.generators }
}

describe('what the sides of rings cost', () => {
  it('is 80,000 cubics and 720,000 numbers for 20,000 rings of 4 sides in one pass', () => {
    expect(costOf(20_000, (at) => box(40 + (at % 400), 30 + (at % 90)), 1)).toEqual({ cubics: 80_000, taken: 720_000, generators: 80_000 })
  })

  it('is twice the cubics and 17 numbers a side in two passes', () => {
    expect(costOf(1_000, () => box(160, 100), 2)).toEqual({ cubics: 8_000, taken: 68_000, generators: 4_000 })
  })

  it('is the same for a ring a thousand times as large', () => {
    expect(costOf(100, () => box(100_000, 60_000), 1)).toEqual({ cubics: 400, taken: 3_600, generators: 400 })
  })

  it('is nothing for a ring that is not drawn side by side', () => {
    const round = Array.from({ length: 2_048 }, (_, i) => ({ x: i, z: (i * 7) % 13 }))
    expect(costOf(50, () => round, 2)).toEqual({ cubics: 0, taken: 0, generators: 0 })
    expect(costOf(50, () => [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: Number.NaN, z: 1 }], 2)).toEqual({ cubics: 0, taken: 0, generators: 0 })
  })
})
