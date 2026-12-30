import { describe, expect, it } from 'vitest'
import { rectsIntersect } from './geometry'
import type { Rect2 } from './geometry'
import type { Vec2 } from './types'
import { freePlace } from './unwrap'

/** The free place nearest to a point for a block of shapes (`freePlace`), held against the search that asks every step. */

const STEP = 20

/** Every step of every ring, asked one by one: right, and slow. */
function asked(box: Rect2, around: Vec2, staying: readonly Rect2[]): Vec2 {
  const base = { x: around.x - (box.minX + box.maxX) / 2, z: around.z - (box.minZ + box.maxZ) / 2 }
  const free = ({ x, z }: Vec2): boolean => !staying.some((rect) => rectsIntersect({ minX: box.minX + x - STEP, maxX: box.maxX + x + STEP, minZ: box.minZ + z - STEP, maxZ: box.maxZ + z + STEP }, rect))
  for (let ring = 0; ; ring += 1) {
    const cells: [number, number][] = []
    for (let i = -ring; i <= ring; i += 1) for (let j = -ring; j <= ring; j += 1) if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push([i, j])
    cells.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || b[1] - a[1] || b[0] - a[0])
    const at = cells.map(([i, j]) => ({ x: base.x + i * STEP, z: base.z + j * STEP })).find(free)
    if (at) return at
  }
}

const boxAt = (x: number, z: number, width: number, depth: number): Rect2 => ({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 })

describe('the free place for a block of shapes', () => {
  it('is the one that asking every step finds, on 300 drawings dealt by chance', () => {
    let state = 7
    const deal = (below: number): number => {
      state = (state * 48_271) % 2_147_483_647
      return state % below
    }
    for (let drawing = 0; drawing < 300; drawing += 1) {
      const staying = Array.from({ length: 1 + deal(9) }, () => boxAt(deal(60) * 10 - 300, deal(60) * 10 - 300, 20 + deal(20) * 10, 20 + deal(20) * 10))
      const box = boxAt(deal(1_000), deal(1_000), 20 + deal(30) * 10, 20 + deal(30) * 10)
      const around = { x: deal(400) - 200, z: deal(400) - 200 }
      expect(freePlace(box, around, staying, STEP, false), `drawing ${drawing}`).toEqual(asked(box, around, staying))
    }
  })

  it('is found for a block two million wide without asking every step on the way', () => {
    const staying = [boxAt(0, 0, 160, 80), boxAt(900, 900, 500, 400)]
    const { x, z } = freePlace(boxAt(0, 0, 2_000_000, 2_000_000), { x: 0, z: 0 }, staying, STEP, false)
    const moved = boxAt(x, z, 2_000_000, 2_000_000)
    expect(staying.some((rect) => rectsIntersect(moved, rect))).toBe(false)
    expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(1_001_500)
  })
})
