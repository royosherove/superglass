import { describe, expect, it } from 'vitest'
import {
  convexHull,
  distanceToPolygon,
  marqueeHits,
  pointInRect,
  polygonIntersectsRect,
  rectContainsPolygon,
  rectFromPoints,
  sameIds,
} from './marquee'
import type { ScreenPoint, ScreenRect } from './marquee'

const square = (x: number, y: number, size: number): ScreenPoint[] => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
]

/** A diamond (a square standing on a corner) centred on (cx, cy). */
const diamond = (cx: number, cy: number, r: number): ScreenPoint[] => [
  { x: cx, y: cy - r },
  { x: cx + r, y: cy },
  { x: cx, y: cy + r },
  { x: cx - r, y: cy },
]

const rect = (minX: number, minY: number, maxX: number, maxY: number): ScreenRect => ({ minX, minY, maxX, maxY })

describe('rectFromPoints', () => {
  it('normalises whichever way the marquee was dragged', () => {
    expect(rectFromPoints({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual(rect(10, 20, 50, 80))
    expect(rectFromPoints({ x: 10, y: 80 }, { x: 50, y: 20 })).toEqual(rect(10, 20, 50, 80))
  })

  it('contains its own corners', () => {
    const r = rect(0, 0, 10, 10)
    expect(pointInRect({ x: 0, y: 10 }, r)).toBe(true)
    expect(pointInRect({ x: 11, y: 5 }, r)).toBe(false)
  })
})

describe('convexHull', () => {
  it('keeps the outer points and drops the rest', () => {
    const hull = convexHull([...square(0, 0, 10), { x: 5, y: 5 }, { x: 5, y: 0 }, { x: 2, y: 8 }])
    expect(hull).toHaveLength(4)
    expect(hull).toEqual(expect.arrayContaining(square(0, 0, 10)))
  })

  it('handles the eight projected corners of a box (a hexagon on screen)', () => {
    // Top face and bottom face of a box seen at an angle: the bottom is the top shifted down and right.
    const top = diamond(100, 100, 40)
    const bottom = top.map((p) => ({ x: p.x + 10, y: p.y + 30 }))
    const hull = convexHull([...top, ...bottom])
    expect(hull).toHaveLength(6)
    expect(hull).not.toContainEqual({ x: 110, y: 90 })
    expect(hull).not.toContainEqual({ x: 100, y: 140 })
  })

  it('survives degenerate input', () => {
    expect(convexHull([])).toEqual([])
    expect(convexHull([{ x: 1, y: 1 }, { x: 1, y: 1 }])).toEqual([{ x: 1, y: 1 }])
    expect(convexHull([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }])).toHaveLength(2)
  })
})

describe('polygonIntersectsRect', () => {
  it('is true for overlap, containment either way and touching', () => {
    const poly = square(0, 0, 10)
    expect(polygonIntersectsRect(poly, rect(5, 5, 20, 20))).toBe(true)
    expect(polygonIntersectsRect(poly, rect(-5, -5, 20, 20))).toBe(true)
    expect(polygonIntersectsRect(poly, rect(4, 4, 6, 6))).toBe(true)
    expect(polygonIntersectsRect(poly, rect(10, 0, 20, 10))).toBe(true)
  })

  it('is false when apart', () => {
    expect(polygonIntersectsRect(square(0, 0, 10), rect(11, 0, 20, 10))).toBe(false)
    expect(polygonIntersectsRect(square(0, 0, 10), rect(0, -30, 10, -1))).toBe(false)
  })

  it('does not count the empty corners of a shape that is not a rectangle', () => {
    const d = diamond(50, 50, 40)
    // Inside the diamond's bounding box, but in the corner the diamond does not cover.
    expect(polygonIntersectsRect(d, rect(10, 10, 25, 25))).toBe(false)
    expect(polygonIntersectsRect(d, rect(10, 10, 32, 32))).toBe(true)
  })

  it('handles a point and a segment', () => {
    expect(polygonIntersectsRect([{ x: 5, y: 5 }], rect(0, 0, 10, 10))).toBe(true)
    expect(polygonIntersectsRect([{ x: 15, y: 5 }], rect(0, 0, 10, 10))).toBe(false)
    const segment = [{ x: -10, y: 5 }, { x: 20, y: 5 }]
    expect(polygonIntersectsRect(segment, rect(0, 0, 10, 10))).toBe(true)
    // A diagonal segment whose bounding box overlaps the rectangle but which passes it by.
    expect(polygonIntersectsRect([{ x: 0, y: 30 }, { x: 30, y: 0 }], rect(0, 0, 10, 10))).toBe(false)
    expect(polygonIntersectsRect([], rect(0, 0, 10, 10))).toBe(false)
  })
})

describe('rectContainsPolygon', () => {
  it('needs every point inside', () => {
    expect(rectContainsPolygon(rect(0, 0, 100, 100), square(10, 10, 50))).toBe(true)
    expect(rectContainsPolygon(rect(0, 0, 100, 100), square(60, 60, 50))).toBe(false)
    expect(rectContainsPolygon(rect(0, 0, 100, 100), [])).toBe(false)
  })
})

describe('distanceToPolygon', () => {
  const poly = square(0, 0, 10)

  it('is zero inside and on the outline', () => {
    expect(distanceToPolygon({ x: 5, y: 5 }, poly)).toBe(0)
    expect(distanceToPolygon({ x: 10, y: 5 }, poly)).toBe(0)
  })

  it('measures to the nearest edge or corner outside', () => {
    expect(distanceToPolygon({ x: 15, y: 5 }, poly)).toBe(5)
    expect(distanceToPolygon({ x: 13, y: 14 }, poly)).toBe(5)
  })

  it('handles a point, a segment and nothing', () => {
    expect(distanceToPolygon({ x: 3, y: 4 }, [{ x: 0, y: 0 }])).toBe(5)
    expect(distanceToPolygon({ x: 5, y: 3 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe(3)
    expect(distanceToPolygon({ x: 5, y: 3 }, [])).toBe(Infinity)
  })
})

describe('marqueeHits', () => {
  const shapes = [
    { id: 'a', hull: square(0, 0, 10), enclose: false },
    { id: 'b', hull: square(100, 0, 10), enclose: false },
    { id: 'zone', hull: square(-20, -20, 200), enclose: true },
  ]
  const connectors = [
    { id: 'ab', at: { x: 55, y: 5 } },
    { id: 'far', at: { x: 500, y: 500 } },
  ]

  it('catches shapes it touches and connectors whose label point it covers', () => {
    expect(marqueeHits(shapes, connectors, rect(5, -5, 60, 20))).toEqual({ nodeIds: ['a'], edgeIds: ['ab'] })
  })

  it('leaves a zone alone until it surrounds the whole zone', () => {
    // Dragged inside the zone, across both shapes: the zone itself is not picked up.
    expect(marqueeHits(shapes, connectors, rect(-5, -5, 115, 15)).nodeIds).toEqual(['a', 'b'])
    expect(marqueeHits(shapes, connectors, rect(-30, -30, 190, 190)).nodeIds).toEqual(['a', 'b', 'zone'])
  })

  it('catches nothing on empty space', () => {
    expect(marqueeHits(shapes, connectors, rect(300, 300, 320, 320))).toEqual({ nodeIds: [], edgeIds: [] })
  })
})

describe('sameIds', () => {
  it('compares as sets', () => {
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameIds(['a', 'b'], ['a'])).toBe(false)
    expect(sameIds(['a', 'b'], ['a', 'c'])).toBe(false)
    expect(sameIds([], [])).toBe(true)
  })
})
