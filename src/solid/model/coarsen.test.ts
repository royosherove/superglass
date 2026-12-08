import { describe, expect, it } from 'vitest'
import { coarsen, GRIDS } from './coarsen'
import { MODEL_LIMITS } from './limits'
import { LATTICE } from './stored'
import type { StoodModel } from './stored'
import { ball, heap, standing } from './testing/figures'

/** A model whose corners are given on the lattice as they are, in a box of side 1. */
const onLattice = (corners: number[]): StoodModel => ({ corners: Uint16Array.from(corners), box: [1, 1, 1], had: corners.length / 9 })

/** The place that this folder's first arithmetic, the same for every model, gave a triangle in the table of the finest grid. */
function firstPlaceOf(low: number, middle: number, high: number): number {
  const mixed = Math.imul(low, 0x9e3779b1) ^ Math.imul(middle, 0x85ebca6b) ^ Math.imul(high, 0xc2b2ae35)
  return Math.imul(mixed ^ (mixed >>> 15), 0x2c1b3c6d) >>> 14
}

/** Triangles written to crowd one stretch of that table: the three cells of each took a place among the same 2,048 of its 262,144. */
function crowding(triangles: number): StoodModel {
  const corners = new Uint16Array(9 * triangles)
  let seed = 3
  const cell = (): number => (seed = (seed * 48271) % 2147483647) & 0x3fffffff
  for (let found = 0; found < triangles; ) {
    const cells = [cell(), cell(), cell()]
    const [low, middle, high] = cells.toSorted((one, other) => one - other)
    if (low === middle || middle === high || firstPlaceOf(low, middle, high) >= 2048) continue
    // The middle of each cell of the finest grid, which has 1,024 cells a side.
    cells.forEach((at, corner) => corners.set([64 * (at & 1023) + 32, 64 * ((at >>> 10) & 1023) + 32, 64 * (at >>> 20) + 32], 9 * found + 3 * corner))
    found++
  }
  return { corners, box: [1, 1, 1], had: triangles }
}

/** Three corners that each fall in a cell of their own on every grid, and reach every side of the box. */
const FAR = [LATTICE, 0, 0, 0, LATTICE, 0, 0, 0, LATTICE]

describe('a model too fine to keep is made coarser', () => {
  it('the grids are eleven, from 1,024 cells a side down to 29, each coarser than the one before', () => {
    expect(GRIDS).toEqual([1024, 717, 502, 351, 246, 172, 120, 84, 59, 41, 29])
  })

  it('a ball of 400,000 triangles comes out with no more than are kept, and its box within one cell', () => {
    const coarse = coarsen(standing(ball(500, 401), 'y'))
    if (!coarse.ok) throw new Error(coarse.why)
    const triangles = coarse.model.corners.length / 9
    expect(triangles).toBeLessThanOrEqual(MODEL_LIMITS.trianglesKept)
    expect(triangles).toBeGreaterThan(MODEL_LIMITS.trianglesKept / 4)
    expect(coarse.model.had).toBe(400_000)
    expect(coarse.passes).toBeLessThanOrEqual(11)
    for (const side of coarse.model.box) expect(Math.abs(side - 1)).toBeLessThanOrEqual(1 / GRIDS[coarse.passes - 1])
    // It stands again: along x, y and z it begins at 0 and reaches the side of its box.
    const [width, depth, height] = coarse.model.box
    ;[width, height, depth].forEach((side, axis) => {
      const along = coarse.model.corners.filter((_, at) => at % 3 === axis)
      expect(along.reduce((a, b) => Math.min(a, b))).toBe(0)
      expect(Math.abs(along.reduce((a, b) => Math.max(a, b)) - side * LATTICE)).toBeLessThanOrEqual(1)
    })
  })

  it('a painted ball keeps the colour of every triangle that is left, and a plain one stays plain', () => {
    const fine = standing(ball(500, 401), 'y')
    // The upper half of the ball is red and the lower half blue: a triangle's colour says where it was.
    const [upper, lower] = [0xf800, 0x001f]
    const heightOf = (corners: Uint16Array, triangle: number): number => (corners[9 * triangle + 1] + corners[9 * triangle + 4] + corners[9 * triangle + 7]) / 3
    const colours = Uint16Array.from({ length: fine.had }, (_, triangle) => (heightOf(fine.corners, triangle) > LATTICE / 2 ? upper : lower))
    const coarse = coarsen({ ...fine, colours })
    if (!coarse.ok || !coarse.model.colours) throw new Error('no painted model came out')
    const { corners, colours: kept } = coarse.model
    expect(kept).toHaveLength(corners.length / 9)
    // A gathered corner stays in its cell, so only a triangle within two cells of the middle may have changed sides.
    const near = (2 * LATTICE) / GRIDS[coarse.passes - 1]
    const counted = { upper: 0, lower: 0, wrong: 0 }
    kept.forEach((colour, triangle) => {
      const height = heightOf(corners, triangle)
      if (colour === upper) counted.upper++
      if (colour === lower) counted.lower++
      if (Math.abs(height - LATTICE / 2) > near && colour !== (height > LATTICE / 2 ? upper : lower)) counted.wrong++
    })
    expect(counted.wrong).toBe(0)
    expect(counted.upper + counted.lower).toBe(kept.length)
    expect(Math.abs(counted.upper - counted.lower)).toBeLessThan(kept.length / 20)

    const plain = coarsen(fine)
    expect(plain.ok && plain.model.colours).toBeUndefined()
  })

  it('a triangle that repeats another is dropped, and one whose corners fall in fewer than three cells', () => {
    const [first, again] = [FAR, [0, LATTICE, 0, LATTICE, 0, 0, 0, 0, LATTICE]]
    const sliver = [5, 5, 5, 9, 9, 9, LATTICE, LATTICE, LATTICE]
    const coarse = coarsen(onLattice([...first, ...again, ...sliver]))
    expect(coarse).toMatchObject({ ok: true, passes: 1 })
    if (coarse.ok) expect(Array.from(coarse.model.corners)).toEqual(FAR)
  })

  it('lays a corner at the mean of the corners that fell in its cell, and keeps how a triangle is wound', () => {
    // Two triangles meet in the first cell, at (10, 10, 10) and at (30, 30, 30); every other corner is alone in its cell.
    const one = [10, 10, 10, LATTICE, 0, 0, 0, LATTICE, 0]
    const other = [30, 30, 30, 0, 0, LATTICE, LATTICE, LATTICE, 0]
    const coarse = coarsen(onLattice([...one, ...other]))
    if (!coarse.ok) throw new Error(coarse.why)
    expect(Array.from(coarse.model.corners)).toEqual([20, 20, 20, LATTICE, 0, 0, 0, LATTICE, 0, 20, 20, 20, 0, 0, LATTICE, LATTICE, LATTICE, 0])
  })

  it('triangles written to crowd one stretch of a table are found in a step or two each: every model draws its own places', () => {
    const coarse = coarsen(crowding(3000))
    if (!coarse.ok) throw new Error(coarse.why)
    expect(coarse.model.corners).toHaveLength(9 * 3000)
    expect(coarse.steps).toBeLessThan(3000)
  })

  it('1,000,000 triangles that are all one point are refused as empty', () => {
    expect(coarsen({ corners: new Uint16Array(9_000_000), box: [1, 1, 1], had: 1_000_000 })).toEqual({ ok: false, why: 'empty' })
  })

  it('triangles that belong to nothing are too fine on every grid: refused after the eleventh', () => {
    expect(coarsen(standing(heap(150_000), 'y'))).toEqual({ ok: false, why: 'too-fine' })
  })
})
