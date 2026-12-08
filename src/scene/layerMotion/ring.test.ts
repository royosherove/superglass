import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { easeInOut } from '../../remote/glide'
import { RING, ringCorners, ringOut, ringSegments } from './ring'

describe('where the ring of the flat view stands', () => {
  it('is the full way out while a layer or more is still to go, and closes with the last layer of the way', () => {
    expect(ringOut(3, 2)).toBe(RING.out / 2)
    expect(ringOut(-1, 2)).toBe(RING.out / 2)
    expect(ringOut(0.5, 2)).toBe(RING.out / 4)
    expect(ringOut(0, 2)).toBe(0)
    // More pixels a unit, fewer units for the same pixels.
    expect(ringOut(1, 4)).toBe(RING.out / 4)
  })

  it('is 32 px out and 3 px wide: the numbers the strip was tuned to', () => {
    expect(RING).toEqual({ out: 32, width: 3 })
  })

  it('stands 8 px or more outside the shape for six tenths of a travel of one layer, by the course of a shape from rest', () => {
    const toGo = (share: number) => 1 - easeInOut(share)
    expect(ringOut(toGo(0.5), 1)).toBe(RING.out / 2)
    expect(ringOut(toGo(0.6), 1)).toBeGreaterThanOrEqual(8)
    expect(ringOut(toGo(0.7), 1)).toBeLessThan(8)
  })

  it('is the rectangle of the footprint grown on every side, also for a shape that is turned', () => {
    const upright = createNode({ id: 'n', layerId: 'l0', kind: 'box', x: 0, z: 0, size: { width: 100, depth: 60 } })
    expect(ringCorners(upright, 10)).toEqual([
      { x: -60, z: -40 },
      { x: 60, z: -40 },
      { x: 60, z: 40 },
      { x: -60, z: 40 },
    ])
    expect(ringCorners(upright, 0)).toEqual([
      { x: -50, z: -30 },
      { x: 50, z: -30 },
      { x: 50, z: 30 },
      { x: -50, z: 30 },
    ])
    // Turned a quarter: the rectangle is 60 wide and 100 deep on the page, and grows by 10 on every side.
    const turned = ringCorners({ ...upright, rotation: 90 }, 10)
    expect(Math.max(...turned.map((corner) => Math.abs(corner.x)))).toBeCloseTo(40, 6)
    expect(Math.max(...turned.map((corner) => Math.abs(corner.z)))).toBeCloseTo(60, 6)
  })

  it('does not grow a footprint that has no width along the way it has none', () => {
    const flat = createNode({ id: 'n', layerId: 'l0', kind: 'box', x: 0, z: 0, size: { width: 0, depth: 60 } })
    expect(ringCorners(flat, 10).map((corner) => corner.x)).toEqual([0, 0, 0, 0])
  })

  it('is a closed outline of four segments at one height', () => {
    const corners = [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 1 },
      { x: 0, z: 1 },
    ]
    expect(ringSegments(corners, 5)).toEqual([0, 5, 0, 2, 5, 0, 2, 5, 0, 2, 5, 1, 2, 5, 1, 0, 5, 1, 0, 5, 1, 0, 5, 0])
  })
})
