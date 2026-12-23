import { describe, expect, it } from 'vitest'
import {
  dashPattern,
  distanceToPolyline,
  endDirections,
  headPath,
  headSize,
  headSizeOn,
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

  it('keeps a line end whole on a line with room for it, and 0.45 of a shorter line while that is three times the line across', () => {
    // An arrowhead of 13 has room on a line of 29: 0.45 of the line is its most.
    expect(headSizeOn('arrow', 2.5, 29, false)).toEqual(headSize('arrow', 2.5))
    expect(headSizeOn('arrow', 2.5, 29, true)).toEqual(headSize('arrow', 2.5))
    const shared = headSizeOn('arrow', 2.5, 25, false)
    expect(shared.length).toBeCloseTo(11.25, 9)
    expect(shared.halfWidth).toBeCloseTo(4.5, 9)
    expect(shared.inset).toBeCloseTo(6.75, 9)
    expect(headSizeOn('none', 2.5, 0, false)).toEqual(headSize('none', 2.5))
  })

  it('keeps an arrowhead and a dot three times the line across on a short line, and no longer than the line', () => {
    // Three times a line of 2.5 across is an arrowhead of 9.375: on a line of 10 it has room, on a line of 6 it is as long as the line.
    const kept = headSizeOn('arrow', 2.5, 10, false)
    expect(kept.length).toBeCloseTo(9.375, 9)
    expect(kept.halfWidth).toBeCloseTo(3.75, 9)
    expect(kept.inset).toBeCloseTo(5.625, 9)
    const arrow = headSizeOn('arrow', 2.5, 6, false)
    expect(arrow.length).toBe(6)
    expect(arrow.halfWidth).toBeCloseTo(3.75, 9)
    expect(arrow.inset).toBeCloseTo(3.6, 9)
    // Beside another line end it has half the line.
    expect(headSizeOn('arrow', 2.5, 6, true).length).toBe(3)
    expect(headSizeOn('arrow', 2.5, 6, true).halfWidth).toBeCloseTo(3.75, 9)
    // A dot stays round: as wide as the line is long where the line is shorter than that.
    expect(headSizeOn('dot', 2.5, 10, false)).toEqual({ length: 7.5, halfWidth: 3.75, inset: 3.75 })
    expect(headSizeOn('dot', 2.5, 6, false)).toEqual({ length: 6, halfWidth: 3, inset: 3 })
    expect(headSizeOn('dot', 2.5, 3, false).halfWidth).toBe(1.5)
  })

  it('makes a bar on a short line thinner along the line and leaves it as wide across', () => {
    expect(headSizeOn('bar', 2.5, 6, false)).toEqual(headSize('bar', 2.5))
    const bar = headSizeOn('bar', 2.5, 4, false)
    expect(bar.length).toBeCloseTo(1.8, 9)
    expect(bar.inset).toBeCloseTo(0.9, 9)
    expect(bar.halfWidth).toBe(headSize('bar', 2.5).halfWidth)
  })

  it('leaves a line between two line ends at every length', () => {
    for (const kind of ['arrow', 'dot', 'bar'] as const) {
      for (let length = 1; length <= 40; length += 0.5) {
        const { inset } = headSizeOn(kind, 2.5, length, true)
        expect(shortenPolyline([{ x: 0, y: 0 }, { x: length, y: 0 }], inset, inset)).not.toBeNull()
      }
    }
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
