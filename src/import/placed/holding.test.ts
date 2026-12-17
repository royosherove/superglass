import { describe, expect, it } from 'vitest'
import type { Rect2 } from '../../model/geometry'
import { holders } from './holding'
import type { Standing } from './holding'

/** The bounds of a rectangle by its middle and its sides. */
const around = (x: number, z: number, width: number, depth: number): Rect2 => ({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 })

const on = (layer: number, ...bounds: Rect2[]): Standing[] => bounds.map((each) => ({ bounds: each, layer }))

const all = (): boolean => true

describe('the rule of holding', () => {
  it('names the rectangle that wholly holds two others, and neither of the two', () => {
    const standing = on(0, around(0, 0, 400, 300), around(-100, 0, 100, 60), around(100, 0, 100, 60))
    expect([...holders(standing, all)]).toEqual([0])
  })

  it('does not name a rectangle that another only overlaps', () => {
    const standing = on(0, around(0, 0, 400, 300), around(200, 0, 100, 60))
    expect(holders(standing, all).size).toBe(0)
  })

  it('names a rectangle that holds one whose side lies on its own side', () => {
    const standing = on(0, around(0, 0, 400, 300), around(-150, 0, 100, 300))
    expect([...holders(standing, all)]).toEqual([0])
  })

  it('names neither of two rectangles that are the same', () => {
    const standing = on(0, around(0, 0, 160, 80), around(0, 0, 160, 80))
    expect(holders(standing, all).size).toBe(0)
  })

  it('names every rectangle of a nest but the innermost', () => {
    const standing = on(0, around(0, 0, 100, 60), around(0, 0, 300, 200), around(0, 0, 600, 400))
    expect([...holders(standing, all)]).toEqual([1, 2])
  })

  it('does not name a rectangle for what lies on another layer', () => {
    const standing = [...on(0, around(0, 0, 400, 300)), ...on(1, around(0, 0, 100, 60))]
    expect(holders(standing, all).size).toBe(0)
  })

  it('does not name a rectangle that may not hold', () => {
    const standing = on(0, around(0, 0, 400, 300), around(0, 0, 100, 60))
    expect(holders(standing, (at) => at !== 0).size).toBe(0)
  })

  it('asks each of 1,000 shapes that hold nothing against every other once: under a million askings', () => {
    let asked = 0
    const standing = Array.from({ length: 1000 }, (_, at) => ({
      bounds: around(at * 200, 0, 160, 80),
      get layer(): number {
        asked++
        return 0
      },
    }))
    expect(holders(standing, all).size).toBe(0)
    expect(asked).toBeGreaterThan(0)
    expect(asked).toBeLessThanOrEqual(1_000_000)
  })
})
