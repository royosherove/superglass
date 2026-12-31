import { describe, expect, it } from 'vitest'
import { rectsIntersect, rectsOverlap } from './geometry'
import type { Rect2 } from './geometry'

const box = (minX: number, minZ: number): Rect2 => ({ minX, maxX: minX + 100, minZ, maxZ: minZ + 60 })

describe('whether two rectangles meet', () => {
  it('two that only touch at an edge or a corner intersect and do not overlap', () => {
    for (const beside of [box(100, 0), box(-100, 0), box(0, 60), box(0, -60), box(100, 60)]) {
      expect(rectsIntersect(box(0, 0), beside)).toBe(true)
      expect(rectsOverlap(box(0, 0), beside)).toBe(false)
    }
  })

  it('two that lie on one another do both, two that are apart do neither', () => {
    expect([rectsIntersect(box(0, 0), box(99, 59)), rectsOverlap(box(0, 0), box(99, 59))]).toEqual([true, true])
    expect([rectsIntersect(box(0, 0), box(101, 0)), rectsOverlap(box(0, 0), box(101, 0))]).toEqual([false, false])
  })

  it('with room asked for, two overlap that are nearer than it on both axes', () => {
    expect(rectsOverlap(box(0, 0), box(110, 65), 12)).toBe(true)
    expect(rectsOverlap(box(0, 0), box(112, 0), 12)).toBe(false)
  })
})
