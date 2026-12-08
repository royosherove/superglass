import { describe, expect, it } from 'vitest'
import type { ShapeKind } from '../model/types'
import { clampOffset, footprintOutline, isCompassSide, nearestAnchor, outlineExit, sideAnchor } from './outline'
import type { CompassSide } from './outline'

const SIDES: readonly CompassSide[] = ['n', 'e', 's', 'w']
const OUT: Record<CompassSide, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }

describe('sideAnchor', () => {
  it('is the middle of the side at offset 0: the same point as going straight out of the centre', () => {
    for (const kind of ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'cloud', 'parallelogram'] as ShapeKind[]) {
      const outline = footprintOutline(kind, 160, 90)
      for (const side of SIDES) {
        const anchor = sideAnchor(outline, side)
        const exit = outlineExit(outline, OUT[side][0], OUT[side][1])
        expect(anchor.x, `${kind} ${side} x`).toBeCloseTo(exit.x, 6)
        expect(anchor.z, `${kind} ${side} z`).toBeCloseTo(exit.z, 6)
      }
    }
  })

  it('runs along a box: west to east on the north and south sides, north to south on the east and west sides', () => {
    const box = footprintOutline('box', 100, 60)
    expect(sideAnchor(box, 'n', -1)).toEqual({ x: -49, z: -30 })
    expect(sideAnchor(box, 'n', 0.5)).toEqual({ x: 24.5, z: -30 })
    expect(sideAnchor(box, 's', 1)).toEqual({ x: 49, z: 30 })
    expect(sideAnchor(box, 'e', -1)).toEqual({ x: 50, z: -29.4 })
    expect(sideAnchor(box, 'w', 0.5)).toEqual({ x: -50, z: 14.7 })
    // Beyond the ends is the end.
    expect(sideAnchor(box, 'n', 7)).toEqual(sideAnchor(box, 'n', 1))
    expect(sideAnchor(box, 'n', Number.NaN)).toEqual(sideAnchor(box, 'n', 0))
  })

  it('lies on the outline itself: on the slanted edge of a diamond, on the curve of an ellipse', () => {
    const diamond = footprintOutline('diamond', 120, 80)
    const onEdge = sideAnchor(diamond, 'n', 0.5)
    expect(onEdge.x).toBeCloseTo(29.4, 6)
    // The north-east edge runs from the top tip (0, -40) to the east tip (60, 0).
    expect(onEdge.z).toBeCloseTo(-40 + (29.4 / 60) * 40, 6)
    const ellipse = footprintOutline('ellipse', 200, 100)
    const p = sideAnchor(ellipse, 'e', 0.5)
    expect((p.x / 100) ** 2 + (p.z / 50) ** 2).toBeCloseTo(1, 2)
    expect(p.x).toBeGreaterThan(0)
    expect(p.z).toBeCloseTo(24.5, 6)
  })

  it('meets a dented outline where a line coming in from that side first touches it', () => {
    // A box with a notch cut out of its north side between x = -10 and x = 10, down to z = 0.
    const notched = [
      { x: -50, z: -30 },
      { x: -10, z: -30 },
      { x: -10, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: -30 },
      { x: 50, z: -30 },
      { x: 50, z: 30 },
      { x: -50, z: 30 },
    ]
    expect(sideAnchor(notched, 'n', 0)).toEqual({ x: 0, z: 0 })
    expect(sideAnchor(notched, 'n', 0.5)).toEqual({ x: 24.5, z: -30 })
    expect(sideAnchor(notched, 's', 0)).toEqual({ x: 0, z: 30 })
  })
})

describe('nearestAnchor', () => {
  it('finds the side and the place along it that a point is nearest to: the inverse of sideAnchor', () => {
    const box = footprintOutline('box', 100, 60)
    const east = nearestAnchor(box, { x: 58, z: 10 })
    expect(east.side).toBe('e')
    expect(east.offset).toBeCloseTo(10 / 29.4, 6)
    expect(east.point).toEqual({ x: 50, z: 10 })
    expect(east.distance).toBeCloseTo(8, 6)
    const north = nearestAnchor(box, { x: -20, z: -33 })
    expect(north.side).toBe('n')
    expect(north.point.x).toBeCloseTo(-20, 6)
    for (const side of SIDES) {
      for (const offset of [-1, -0.4, 0, 0.3, 1]) {
        const at = sideAnchor(box, side, offset)
        // Nudged outward, so the corner cases are not a tie between two sides.
        const found = nearestAnchor(box, { x: at.x + OUT[side][0] * 3, z: at.z + OUT[side][1] * 3 })
        expect(found.side).toBe(side)
        expect(found.offset).toBeCloseTo(offset, 6)
      }
    }
  })
})

describe('offsets and sides', () => {
  it('holds offsets to -1 … 1 and knows the four sides an end can be put on by hand', () => {
    expect([clampOffset(0.25), clampOffset(-3), clampOffset(3), clampOffset('x'), clampOffset(Number.NaN)]).toEqual([0.25, -1, 1, 0, 0])
    expect(SIDES.every(isCompassSide)).toBe(true)
    expect(['auto', 'up', 'down', undefined, 3].some(isCompassSide)).toBe(false)
  })
})
