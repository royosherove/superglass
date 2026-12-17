import { describe, expect, it } from 'vitest'
import { ZONE_PADDING, ZONE_TITLE } from '../../api/layout'
import { KINDS } from '../../model/defaults'
import { seated } from './seat'

const BOX = { width: 160, depth: 80 }
const outline = (at: { x: number; z: number }, size: { width: number; depth: number }) => ({ minX: at.x - size.width / 2, maxX: at.x + size.width / 2, minZ: at.z - size.depth / 2, maxZ: at.z + size.depth / 2 })
const apart = (a: ReturnType<typeof outline>, b: ReturnType<typeof outline>): boolean => a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ
const within = (inner: ReturnType<typeof outline>, outer: ReturnType<typeof outline>, air: number): boolean =>
  inner.minX >= outer.minX + air && inner.maxX <= outer.maxX - air && inner.minZ >= outer.minZ + air && inner.maxZ <= outer.maxZ - air

describe('the first places of a drawing, before it is laid out', () => {
  it('sets loose shapes side by side in rows round the middle, none on another, each on the grid', () => {
    const seats = seated({ shapes: Array.from({ length: 7 }, () => ({})), zones: [] }, Array.from({ length: 7 }, () => BOX), 20)
    const outlines = seats.shapes.map((at) => outline(at, BOX))
    outlines.forEach((a, i) => outlines.forEach((b, j) => expect(i === j || apart(a, b)).toBe(true)))
    for (const at of seats.shapes) expect([at.x % 20, at.z % 20].map(Math.abs)).toEqual([0, 0])
    expect(new Set(seats.shapes.map((at) => at.z)).size).toBe(3)
    expect(Math.abs(seats.shapes.reduce((sum, at) => sum + at.x, 0) / 7)).toBeLessThan(200)
  })

  it('fits a zone round what stands in it, with its margin, and a zone round that zone', () => {
    const drawn = { shapes: [{ zone: 1 }, { zone: 1 }, { zone: 0 }], zones: [{}, { zone: 0 }] }
    const seats = seated(drawn, [BOX, BOX, BOX], 20)
    const zones = seats.zones.map((zone) => outline(zone.at, zone.size))
    expect(within(zones[1], zones[0], ZONE_PADDING - 20)).toBe(true)
    for (const at of [seats.shapes[0], seats.shapes[1]]) expect(within(outline(at, BOX), zones[1], ZONE_PADDING - 20)).toBe(true)
    expect(within(outline(seats.shapes[2], BOX), zones[0], ZONE_PADDING - 20)).toBe(true)
    expect(apart(outline(seats.shapes[2], BOX), zones[1])).toBe(true)
    expect(seats.zones[1].size.depth).toBeGreaterThanOrEqual(BOX.depth + 2 * ZONE_PADDING + ZONE_TITLE)
  })

  it('gives a zone with nothing in it the usual size of a zone', () => {
    const seats = seated({ shapes: [{}], zones: [{}] }, [BOX], 20)
    expect(seats.zones[0].size).toEqual({ width: KINDS.zone.size.width, depth: KINDS.zone.size.depth })
    expect(apart(outline(seats.shapes[0], BOX), outline(seats.zones[0].at, seats.zones[0].size))).toBe(true)
  })
})
