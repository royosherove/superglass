import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vec3 } from '../model/types'
import { CUBIC_IN_SPACE, freehandEdge } from './edge'
import { FREEHAND } from './line'

/*
 * An edge by hand in space. What it costs is held by counting: the generator of the folder is stood in for by
 * one that counts itself, the texts that seeded it and every number taken from it.
 */

const count = vi.hoisted(() => ({ taken: 0, generators: 0, texts: [] as string[] }))

vi.mock('./seed', async (importOriginal) => {
  const real = await importOriginal<typeof import('./seed')>()
  return {
    ...real,
    seedOf: (text: string) => {
      count.texts.push(text)
      return real.seedOf(text)
    },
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

beforeEach(() => {
  count.taken = 0
  count.generators = 0
  count.texts = []
})

const LENGTHS = [1, 2, 5, 12, 19.2, 39, 40, 50, 160, 161, 350, 1_000, 10_000, 100_000]

/** Unit directions in space: up, down, along each ground axis, and leaning ones of whole-number triangles. */
const WAYS: readonly (readonly [number, number, number])[] = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0.6, 0.8, 0],
  [0, 0.6, -0.8],
  [2 / 3, 1 / 3, 2 / 3],
  [-3 / 13, 4 / 13, -12 / 13],
]

const FOOT: Vec3 = { x: 30, y: 0, z: -20 }

/** The point a length along a way from a point. */
function along(from: Vec3, way: readonly [number, number, number], length: number): Vec3 {
  return { x: from.x + way[0] * length, y: from.y + way[1] * length, z: from.z + way[2] * length }
}

/** The upright of a height at the foot. */
function upright(id: string, k: number, height: number, passes: 1 | 2 = 2): Float64Array {
  return freehandEdge(id, k, FOOT, along(FOOT, [0, 1, 0], height), passes)
}

/** The points of an answer, three numbers each. */
function pointsOf(cubics: Float64Array): Vec3[] {
  return Array.from({ length: cubics.length / 3 }, (_, at) => ({ x: cubics[at * 3], y: cubics[at * 3 + 1], z: cubics[at * 3 + 2] }))
}

/** How far a point stands from the clean edge from a to b: from the nearest place between its two ends. */
function strays(point: Vec3, a: Vec3, b: Vec3): number {
  const edge = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const from = { x: point.x - a.x, y: point.y - a.y, z: point.z - a.z }
  const share = Math.min(1, Math.max(0, (from.x * edge.x + from.y * edge.y + from.z * edge.z) / (edge.x * edge.x + edge.y * edge.y + edge.z * edge.z)))
  const off = { x: from.x - edge.x * share, y: from.y - edge.y * share, z: from.z - edge.z * share }
  return Math.sqrt(off.x * off.x + off.y * off.y + off.z * off.z)
}

describe('an edge by hand in space', () => {
  it('is 12 numbers a cubic: one cubic a pass', () => {
    expect(CUBIC_IN_SPACE).toBe(12)
    expect(upright('n1', 0, 60, 1)).toHaveLength(12)
    expect(upright('n1', 0, 60, 2)).toHaveLength(24)
    expect(upright('n1', 0, 60, 2)).toBeInstanceOf(Float64Array)
  })

  it('is the same edge at every asking, and another for another shape or another number', () => {
    expect(upright('n1', 2, 60)).toEqual(upright('n1', 2, 60))
    expect(upright('n1', 2, 60)).not.toEqual(upright('n1', 3, 60))
    expect(upright('n1', 2, 60)).not.toEqual(upright('n2', 2, 60))
  })

  it('is seeded by the shape and the number of the edge', () => {
    upright('n7', 3, 60)
    expect(count.texts).toEqual(['n7|edge|3'])
  })

  it('draws in its first pass of two the edge of one pass, to the bit', () => {
    for (const length of LENGTHS) {
      const two = upright('n1', 1, length, 2)
      expect(Array.from(two.subarray(0, CUBIC_IN_SPACE)), `${length}`).toEqual(Array.from(upright('n1', 1, length, 1)))
    }
  })

  it('moves with its two ends and keeps its line', () => {
    const here = upright('n1', 0, 64)
    const moved = { x: FOOT.x + 1024, y: FOOT.y + 16, z: FOOT.z - 512 }
    const there = freehandEdge('n1', 0, moved, along(moved, [0, 1, 0], 64), 2)
    pointsOf(there).forEach((point, at) => {
      expect(point.x - 1024).toBeCloseTo(pointsOf(here)[at].x, 9)
      expect(point.y - 16).toBeCloseTo(pointsOf(here)[at].y, 9)
      expect(point.z + 512).toBeCloseTo(pointsOf(here)[at].z, 9)
    })
  })

  it('pushes an upright along the ground alone: it runs past its foot and its top, and its two control points stand where the line puts them', () => {
    for (let seed = 0; seed < 200; seed++) {
      const [start, first, second, end] = pointsOf(upright(`n${seed}`, 0, 100, 1))
      expect(start.y).toBeLessThan(0)
      expect(start.y).toBeGreaterThanOrEqual(-FREEHAND.amp * FREEHAND.over[1])
      expect(end.y).toBeGreaterThan(100)
      expect(end.y).toBeLessThanOrEqual(100 + FREEHAND.amp * FREEHAND.over[1])
      expect(Math.abs(first.y - 100 * FREEHAND.at[0])).toBeLessThanOrEqual(100 * FREEHAND.atWithin)
      expect(Math.abs(second.y - 100 * FREEHAND.at[1])).toBeLessThanOrEqual(100 * FREEHAND.atWithin)
    }
  })

  it('wanders both ways across: along x and along z, each to both sides', () => {
    const sides = { left: 0, right: 0, near: 0, far: 0 }
    for (let seed = 0; seed < 200; seed++) {
      const [, first] = pointsOf(upright(`n${seed}`, 0, 100, 1))
      if (first.x < FOOT.x) sides.left += 1
      else sides.right += 1
      if (first.z < FOOT.z) sides.near += 1
      else sides.far += 1
    }
    for (const times of Object.values(sides)) expect(times).toBeGreaterThan(50)
  })

  it('is never further than 5.2 from its clean edge, whatever its length and its way', () => {
    let most = 0
    for (const length of LENGTHS) {
      for (const way of WAYS) {
        const to = along(FOOT, way, length)
        for (let seed = 0; seed < 150; seed++) {
          for (const point of pointsOf(freehandEdge(`n${seed}`, seed % 7, FOOT, to, 2))) most = Math.max(most, strays(point, FOOT, to))
        }
      }
    }
    expect(most).toBeLessThan(5.2)
    expect(most).toBeGreaterThan(3)
  })

  it('bows no further than a line does: the middle of a long edge stays within the most bow and the push', () => {
    const height = 100_000
    for (let seed = 0; seed < 150; seed++) {
      const [, first, second] = pointsOf(upright(`n${seed}`, 0, height, 1))
      for (const point of [first, second]) {
        const off = Math.sqrt((point.x - FOOT.x) * (point.x - FOOT.x) + (point.z - FOOT.z) * (point.z - FOOT.z))
        expect(off).toBeLessThanOrEqual(FREEHAND.bowMost + FREEHAND.amp * FREEHAND.gainLeast + 1e-9)
      }
    }
  })

  it('is calmer under a length of 40: an end wanders half as far as the same end of an edge of 40', () => {
    for (let seed = 0; seed < 50; seed++) {
      const [short] = pointsOf(upright(`n${seed}`, 0, 39.999, 1))
      const [long] = pointsOf(upright(`n${seed}`, 0, 40, 1))
      expect(short.x - FOOT.x).toBeCloseTo((long.x - FOOT.x) / 2, 9)
      expect(short.z - FOOT.z).toBeCloseTo((long.z - FOOT.z) / 2, 9)
      expect(short.y).toBeCloseTo(long.y / 2, 9)
    }
    const [, , , top] = pointsOf(upright('n1', 0, 40, 1))
    // 39 and not 20: an edge of 20 is held by the twelfth of its length before it is calmed
    const [, , , calmTop] = pointsOf(upright('n1', 0, 39, 1))
    expect(calmTop.y - 39).toBeCloseTo((top.y - 40) / 2, 9)
  })

  it('is nothing for an edge of no length or with a number that is not finite, and takes no number', () => {
    const nowhere = [
      freehandEdge('n1', 0, FOOT, FOOT, 2),
      freehandEdge('n1', 0, FOOT, { ...FOOT, y: Number.NaN }, 2),
      freehandEdge('n1', 0, { ...FOOT, x: Number.POSITIVE_INFINITY }, FOOT, 2),
      freehandEdge('n1', 0, FOOT, { ...FOOT, y: 1e200 }, 2),
      freehandEdge('n1', 0, FOOT, { ...FOOT, y: 1e-200 }, 2),
    ]
    for (const edge of nowhere) expect(edge).toHaveLength(0)
    expect(count).toMatchObject({ taken: 0, generators: 0 })
  })
})

describe('what edges by hand cost', () => {
  it('is one generator and 34 numbers an edge, whatever its length and its passes', () => {
    for (const passes of [1, 2] as const) {
      for (const length of LENGTHS) {
        count.taken = 0
        count.generators = 0
        upright('n1', 0, length, passes)
        expect(count, `${length} in ${passes}`).toMatchObject({ taken: 34, generators: 1 })
      }
    }
  })

  it('is 8 cubics for the four uprights of a box in two passes', () => {
    let numbers = 0
    for (let k = 0; k < 4; k++) numbers += upright('box', k, 60, 2).length
    expect(numbers / CUBIC_IN_SPACE).toBe(8)
  })

  it('is 80,000 cubics for the uprights of 20,000 boxes in one pass', () => {
    let numbers = 0
    for (let shape = 0; shape < 20_000; shape++) {
      for (let k = 0; k < 4; k++) numbers += upright(`n${shape}`, k, 20 + (shape % 90), 1).length
    }
    expect(numbers / CUBIC_IN_SPACE).toBe(80_000)
    expect(count).toMatchObject({ taken: 80_000 * 34, generators: 80_000 })
  })
})
