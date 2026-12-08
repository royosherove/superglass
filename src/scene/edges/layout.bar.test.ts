import { describe, expect, it } from 'vitest'
import { measurePath, pointAtDistance, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { Vec3 } from '../../model/types'
import { layoutEdge } from './layout'
import type { EdgeGeometryStyle } from './layout'
import { arrowSize } from './look'

/**
 * A bar as an end of a connector: a short line across the end, lying against the shape, as thick as the
 * connector's line and as wide across as its arrowhead would be. Where the layout puts it and where the line stops.
 */

function routeAlong(samples: Vec3[]): RoutedEdge {
  const path = measurePath(samples)
  return {
    id: 'e',
    points: samples,
    samples,
    length: path.length,
    pointAt: (t) => pointAtDistance(path, t * path.length),
    tangentAt: (t) => tangentAtDistance(path, t * path.length),
    labelAt: pointAtDistance(path, path.length / 2),
    sourceSide: 'e',
    targetSide: 'w',
  }
}

const STRAIGHT = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 200, y: 12, z: 0 },
])

const PLAIN: EdgeGeometryStyle = { width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'none' }
const NO_EXTRAS = { sheets: [], label: null }
const farthest = (segments: readonly Vec3[]) => Math.max(0, ...segments.map((p) => p.x))
const nearest = (segments: readonly Vec3[]) => Math.min(...segments.map((p) => p.x))

describe('a bar as an end', () => {
  it('lies against the shape: as thick as the line, as wide across as an arrowhead, and the line runs to its middle', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, arrowEnd: 'bar' }, NO_EXTRAS)
    expect(layout.heads).toHaveLength(1)
    const [head] = layout.heads
    expect(head.kind).toBe('bar')
    // The middle of the face that lies against the shape is on the outline, and the bar faces the shape.
    expect(head.at).toEqual({ x: 200, y: 12, z: 0 })
    expect(head.direction).toEqual({ x: 1, y: 0, z: 0 })
    expect(head.length).toBe(2.5)
    expect(head.width).toBe(arrowSize(2.5).width)
    // Lying on a layer it is no taller than its line.
    expect(head.thickness).toBe(2.5)
    // The line begins at the other shape and stops in the middle of the bar: no gap, and nothing past the bar.
    expect(nearest(layout.segments)).toBe(0)
    expect(farthest(layout.segments)).toBeCloseTo(200 - 2.5 / 2, 9)
    expect(layout.drawnLength).toBeCloseTo(200 - 2.5 / 2, 9)
  })

  it('stands at either end, each facing the shape there', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, arrowStart: 'bar', arrowEnd: 'bar' }, NO_EXTRAS)
    expect(layout.heads.map((head) => head.kind)).toEqual(['bar', 'bar'])
    expect(layout.heads.map((head) => head.at.x)).toEqual([0, 200])
    expect(layout.heads[0].direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(layout.heads[1].direction).toEqual({ x: 1, y: 0, z: 0 })
    expect(nearest(layout.segments)).toBeCloseTo(1.25, 9)
    expect(farthest(layout.segments)).toBeCloseTo(198.75, 9)
  })

  it('goes with any other end: an arrowhead at the far end is what it was', () => {
    const alone = layoutEdge(STRAIGHT, { ...PLAIN, arrowEnd: 'arrow' }, NO_EXTRAS)
    const both = layoutEdge(STRAIGHT, { ...PLAIN, arrowStart: 'bar', arrowEnd: 'arrow' }, NO_EXTRAS)
    expect(both.heads.map((head) => head.kind)).toEqual(['bar', 'arrow'])
    expect(both.heads[1]).toEqual(alone.heads[0])
    expect(farthest(both.segments)).toBe(farthest(alone.segments))
  })

  it('grows with its line: a heavier line has a thicker bar and a wider one, always wider than it is thick', () => {
    for (const width of [0.5, 1.5, 2.5, 4, 6, 12, 40]) {
      const [head] = layoutEdge(STRAIGHT, { ...PLAIN, width, arrowEnd: 'bar' }, NO_EXTRAS).heads
      expect(head.length, `${width}`).toBe(width)
      expect(head.width, `${width}`).toBe(arrowSize(width).width)
      expect(head.width, `${width}`).toBeGreaterThan(head.length * 2)
    }
  })

  it('leaves the height of the line alone: a bar lifts nothing off its layer', () => {
    const plain = layoutEdge(STRAIGHT, PLAIN, { sheets: [0], label: null })
    const barred = layoutEdge(STRAIGHT, { ...PLAIN, arrowStart: 'bar', arrowEnd: 'bar' }, { sheets: [0], label: null })
    expect(barred.halfThickness).toBe(plain.halfThickness)
    expect(barred.path.samples).toEqual(plain.path.samples)
  })

  it('stops a dotted line short of it, so the last dot stays whole', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, dash: 'dotted', arrowEnd: 'bar' }, NO_EXTRAS)
    expect(farthest(layout.segments)).toBeLessThan(200 - 2.5)
    expect(farthest(layout.segments)).toBeGreaterThan(200 - 2.5 - 2.5)
    expect(layout.dash!.round).toBe(true)
  })

  it('never takes more than its share of a very short connector, and leaves some line between two bars', () => {
    const short = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 4, y: 12, z: 0 },
    ])
    const layout = layoutEdge(short, { ...PLAIN, arrowStart: 'bar', arrowEnd: 'bar' }, NO_EXTRAS)
    for (const head of layout.heads) {
      expect(head.length).toBeCloseTo(4 * 0.45, 9)
      // It stays as wide across as on any connector: it is the width that makes it a bar.
      expect(head.width).toBe(arrowSize(2.5).width)
    }
    expect(layout.drawnLength).toBeGreaterThan(0)
    expect(nearest(layout.segments)).toBeCloseTo(0.9, 9)
    expect(farthest(layout.segments)).toBeCloseTo(3.1, 9)
  })

  it('is a plate on the shape where the line stands on end, as wide every way as the bar is across', () => {
    const riser = routeAlong([
      { x: 0, y: 200, z: 0 },
      { x: 0, y: 40, z: 0 },
    ])
    const [head] = layoutEdge(riser, { ...PLAIN, arrowEnd: 'bar' }, NO_EXTRAS).heads
    expect(head.at).toEqual({ x: 0, y: 40, z: 0 })
    expect(head.direction).toEqual({ x: 0, y: -1, z: 0 })
    expect(head.length).toBe(2.5)
    expect(head.thickness).toBe(head.width)
    // Half way between lying and standing it is half way between the two.
    const slope = routeAlong([
      { x: 0, y: 100, z: 0 },
      { x: 100, y: 0, z: 0 },
    ])
    const [climbing] = layoutEdge(slope, { ...PLAIN, arrowEnd: 'bar' }, NO_EXTRAS).heads
    expect(climbing.thickness).toBeGreaterThan(2.5)
    expect(climbing.thickness).toBeLessThan(climbing.width)
  })

  it('is not there while the connector is on its way, and grows out of the line as the line gets there', () => {
    const style: EdgeGeometryStyle = { ...PLAIN, arrowStart: 'bar', arrowEnd: 'bar' }
    const full = layoutEdge(STRAIGHT, style, NO_EXTRAS)
    const half = layoutEdge(STRAIGHT, style, { ...NO_EXTRAS, reveal: 0.5 })
    // The bar at the source is there from the start; the one at the target is not there yet.
    expect(half.heads).toHaveLength(1)
    expect(half.heads[0]).toEqual(full.heads[0])
    const nearly = layoutEdge(STRAIGHT, style, { ...NO_EXTRAS, reveal: 1 - 2.5 / 2 / 200 })
    expect(nearly.heads).toHaveLength(2)
    expect(nearly.heads[1].at).toEqual(full.heads[1].at)
    expect(nearly.heads[1].length).toBeCloseTo(2.5 / 2, 6)
    expect(nearly.heads[1].width).toBeCloseTo(full.heads[1].width / 2, 6)
    expect(layoutEdge(STRAIGHT, style, { ...NO_EXTRAS, reveal: 1 }).heads).toEqual(full.heads)
    expect(layoutEdge(STRAIGHT, style, { ...NO_EXTRAS, reveal: 0 }).heads).toEqual([])
  })

  it('never produces a bar with no place, or NaN', () => {
    const degenerate = routeAlong([
      { x: 5, y: 12, z: 5 },
      { x: 5, y: 12, z: 5 },
    ])
    const layout = layoutEdge(degenerate, { ...PLAIN, arrowStart: 'bar', arrowEnd: 'bar', dash: 'dotted' }, { sheets: [0], label: { halfWidth: 9, halfHeight: 4 } })
    expect(layout.segments).toEqual([])
    expect(layout.heads).toEqual([])
    const thin = layoutEdge(STRAIGHT, { ...PLAIN, width: 0, arrowEnd: 'bar' }, NO_EXTRAS)
    for (const head of thin.heads) {
      for (const value of [head.at.x, head.at.y, head.at.z, head.length, head.width, head.thickness]) expect(Number.isFinite(value)).toBe(true)
      expect(head.length).toBeGreaterThan(0)
    }
  })
})
