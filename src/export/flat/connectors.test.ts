import { describe, expect, it } from 'vitest'
import {
  dashPattern,
  distanceToPolyline,
  endDirections,
  headPath,
  headSize,
  leaveShape,
  planPolyline,
  pointAlong,
  polylineLength,
  shortenPolyline,
  simplifyPolyline,
} from './connectors'
import { flatten } from './path'

describe('planPolyline', () => {
  it('projects world points onto the plan and drops risers', () => {
    const route = [
      { x: 0, y: 12, z: 0 },
      { x: 100, y: 12, z: 0 },
      { x: 100, y: 252, z: 0 }, // straight up: the same spot seen from above
      { x: 100, y: 252, z: 80 },
    ]
    expect(planPolyline(route)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ])
  })

  it('ignores points that are not finite', () => {
    expect(planPolyline([{ x: 0, y: 0, z: 0 }, { x: Number.NaN, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }])).toHaveLength(2)
  })
})

describe('polyline measures', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
  ]

  it('measures length and finds points along the way', () => {
    expect(polylineLength(path)).toBe(150)
    expect(pointAlong(path, 0).point).toEqual({ x: 0, y: 0 })
    expect(pointAlong(path, 60)).toEqual({ point: { x: 60, y: 0 }, direction: { x: 1, y: 0 } })
    expect(pointAlong(path, 125)).toEqual({ point: { x: 100, y: 25 }, direction: { x: 0, y: 1 } })
    expect(pointAlong(path, 999).point).toEqual({ x: 100, y: 50 })
  })

  it('measures the distance from a point to the path', () => {
    expect(distanceToPolyline({ x: 50, y: 7 }, path)).toBeCloseTo(7, 9)
    expect(distanceToPolyline({ x: 103, y: 54 }, path)).toBeCloseTo(5, 9)
    expect(distanceToPolyline({ x: 1, y: 1 }, [])).toBe(Infinity)
  })

  it('reports the directions at both ends', () => {
    const { start, end } = endDirections(path)
    expect(start).toEqual({ x: -1, y: 0 }) // pointing back out of the path
    expect(end).toEqual({ x: 0, y: 1 })
    const doubled = endDirections([path[0], path[0], path[1]])
    expect(doubled.start).toEqual({ x: -1, y: 0 })
  })
})

describe('simplifyPolyline', () => {
  it('merges collinear points and keeps corners', () => {
    const dense = [
      { x: 0, y: 0 },
      { x: 25, y: 0 },
      { x: 50, y: 0.01 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 100, y: 80 },
    ]
    expect(simplifyPolyline(dense, 0.05)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ])
  })

  it('keeps a curve within the tolerance', () => {
    const arc = Array.from({ length: 91 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 180) * 100, y: Math.sin((i * Math.PI) / 180) * 100 }))
    const simple = simplifyPolyline(arc, 0.5)
    expect(simple.length).toBeLessThan(arc.length / 4)
    expect(simple.length).toBeGreaterThan(4)
    for (const p of arc) expect(distanceToPolyline(p, simple)).toBeLessThanOrEqual(0.5 + 1e-9)
  })
})

describe('leaveShape', () => {
  const insideCircle = (p: { x: number; y: number }) => Math.hypot(p.x, p.y) < 50

  it('starts the path where it crosses the outline', () => {
    const cut = leaveShape(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 200, y: 0 },
      ],
      insideCircle,
    )
    expect(cut).toHaveLength(2)
    expect(cut?.[0].x).toBeCloseTo(50, 3)
    expect(cut?.[1]).toEqual({ x: 200, y: 0 })
  })

  it('leaves a path that starts outside alone', () => {
    const path = [
      { x: 60, y: 0 },
      { x: 200, y: 0 },
    ]
    expect(leaveShape(path, insideCircle)).toEqual(path)
  })

  it('returns null for a path that never comes out', () => {
    expect(leaveShape([{ x: 0, y: 0 }, { x: 10, y: 10 }], insideCircle)).toBeNull()
  })
})

describe('shortenPolyline', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
  ]

  it('trims both ends along the path', () => {
    expect(shortenPolyline(path, 10, 20)).toEqual([
      { x: 10, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 30 },
    ])
    expect(shortenPolyline(path, 0, 0)).toEqual(path)
  })

  it('can trim past a corner', () => {
    expect(shortenPolyline(path, 0, 70)).toEqual([
      { x: 0, y: 0 },
      { x: 80, y: 0 },
    ])
  })

  it('returns null when nothing is left', () => {
    expect(shortenPolyline(path, 100, 50)).toBeNull()
    expect(shortenPolyline(path, 200, 0)).toBeNull()
  })
})

describe('line ends', () => {
  it('grows heads with the line, within limits', () => {
    expect(headSize('none', 5)).toEqual({ length: 0, halfWidth: 0, inset: 0 })
    expect(headSize('arrow', 2.5).length).toBe(13)
    expect(headSize('arrow', 0.1).length).toBe(8)
    expect(headSize('arrow', 100).length).toBe(40)
    expect(headSize('dot', 2.5).halfWidth).toBe(4)
    // The stroke stops inside the head, where the head is still wider than the stroke.
    const head = headSize('arrow', 4)
    expect((head.halfWidth * head.inset) / head.length).toBeGreaterThan(2)
  })

  it('draws an arrow as a triangle with its tip at the end of the line', () => {
    const tri = flatten(headPath('arrow', { x: 100, y: 0 }, { x: 1, y: 0 }, 2.5)!)[0]
    expect(tri).toEqual([
      { x: 100, y: 0 },
      { x: 87, y: 5.2 },
      { x: 87, y: -5.2 },
    ])
  })

  it('draws a dot that touches the end of the line', () => {
    const dot = flatten(headPath('dot', { x: 0, y: 100 }, { x: 0, y: 1 }, 2.5)!, 16)[0]
    const ys = dot.map((p) => p.y)
    expect(Math.max(...ys)).toBeCloseTo(100, 6)
    expect(Math.min(...ys)).toBeCloseTo(92, 6)
    expect(headPath('none', { x: 0, y: 0 }, { x: 1, y: 0 }, 2)).toBeNull()
  })

  it('scales dashes with the line and makes dots round', () => {
    expect(dashPattern('solid', 3)).toBeNull()
    expect(dashPattern('dashed', 2.5)).toEqual([8, 6])
    const dotted = dashPattern('dotted', 2.5)!
    expect(dotted[0]).toBeLessThan(0.1)
    expect(dotted[1]).toBeCloseTo(5.5, 9)
  })
})
