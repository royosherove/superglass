import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput } from '../model/defaults'
import { edgeAttachY, nodeBaseY, nodeTopY } from '../model/geometry'
import type { AnchorSide, ArchDocument, EdgeRouting, Vec3 } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { getRoutes } from './routing'

/** A connector meets the wall of its shape at the height its end says (`EdgeEnd.rise`), and keeps its way seen from above. */

const ROUTINGS: EdgeRouting[] = ['orthogonal', 'straight', 'curved']
const TALL = 160

type Rises = { source?: number; target?: number }
type Line = Partial<Pick<NewEdgeInput, 'routing' | 'sourceSide' | 'targetSide' | 'sourceOffset' | 'targetOffset'>> & { to?: string }

/** Two tall shapes `a` and `b` and a low one `c` on one level, with the connector `e` from `a`, its ends at those rises. */
function drawing(line: Line = {}, rises: Rises = {}, heights: { a?: number; b?: number } = {}): ArchDocument {
  const doc = createDocument('Rises')
  const layerId = doc.layers[0].id
  const a = createNode({ id: 'a', layerId, x: 0, z: 0 })
  const b = createNode({ id: 'b', layerId, x: 420, z: 260 })
  const c = createNode({ id: 'c', layerId, x: -400, z: 300 })
  a.size.height = heights.a ?? TALL
  b.size.height = heights.b ?? TALL
  doc.nodes = { a, b, c }
  const { to = 'b', ...rest } = line
  const e = createEdge({ id: 'e', source: 'a', target: to, ...rest })
  if (rises.source !== undefined) e.source.rise = rises.source
  if (rises.target !== undefined) e.target.rise = rises.target
  doc.edges = { e, other: createEdge({ id: 'other', source: 'c', target: 'b' }) }
  return doc
}

function routed(doc: ArchDocument, id = 'e'): RoutedEdge {
  const r = getRoutes(doc).get(id)
  if (!r) throw new Error('no route')
  return r
}

const first = (r: RoutedEdge): Vec3 => r.points[0]
const last = (r: RoutedEdge): Vec3 => r.points[r.points.length - 1]
const plan = (points: readonly Vec3[]) => points.map(({ x, z }) => ({ x, z }))
const heightOver = (doc: ArchDocument, id: string, p: Vec3) => p.y - nodeBaseY(doc, doc.nodes[id])

function expectFinite(r: RoutedEdge): void {
  for (const p of [...r.points, ...r.samples]) expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true)
}

/** How far a point stands, seen from above, from the nearest place of a line through those points. */
function awayFrom(p: Vec3, line: readonly Vec3[]): number {
  let least = Infinity
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const along = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    least = Math.min(least, Math.hypot(p.x - a.x - along * dx, p.z - a.z - along * dz))
  }
  return least
}

/** The furthest that a sample of one route stands, seen from above, from the line that the other draws. */
function furthestApart(a: readonly Vec3[], b: readonly Vec3[]): number {
  return Math.max(...a.map((p) => awayFrom(p, b)))
}

describe('an end of a connector that says how high it meets its shape', () => {
  it.each(ROUTINGS)('ends at that share of the height of its shape, at either end and at both (%s)', (routing) => {
    for (const [rise, height] of [[0.5, 80], [1, 160], [0.25, 40]]) {
      const from = drawing({ routing }, { source: rise })
      expect(heightOver(from, 'a', first(routed(from)))).toBeCloseTo(height, 6)
      expect(last(routed(from)).y).toBeCloseTo(edgeAttachY(from, from.nodes.b), 6)
      const into = drawing({ routing }, { target: rise })
      expect(heightOver(into, 'b', last(routed(into)))).toBeCloseTo(height, 6)
      expect(first(routed(into)).y).toBeCloseTo(edgeAttachY(into, into.nodes.a), 6)
      const both = drawing({ routing }, { source: rise, target: 1 })
      expect(heightOver(both, 'a', first(routed(both)))).toBeCloseTo(height, 6)
      expect(last(routed(both)).y).toBeCloseTo(nodeTopY(both, both.nodes.b), 6)
      expectFinite(routed(both))
    }
  })

  it.each(ROUTINGS)('ends no lower than a connector that says no rise (%s)', (routing) => {
    const half = drawing({ routing }, { source: 0.5 }, { a: 28 })
    expect(heightOver(half, 'a', first(routed(half)))).toBeCloseTo(14, 6)
    const low = drawing({ routing }, { source: 0.25, target: 0.5 }, { a: 28 })
    expect(first(routed(low)).y).toBeCloseTo(edgeAttachY(low, low.nodes.a), 6)
    expect(heightOver(low, 'b', last(routed(low)))).toBeCloseTo(80, 6)
  })

  it.each(ROUTINGS)('meets the wall that the router chose where its side is auto (%s)', (routing) => {
    const plain = routed(drawing({ routing }))
    const doc = drawing({ routing }, { source: 0.5, target: 1 })
    const r = routed(doc)
    expect([r.sourceSide, r.targetSide]).toEqual([plain.sourceSide, plain.targetSide])
    expect(heightOver(doc, 'a', first(r))).toBeCloseTo(80, 6)
    expect(heightOver(doc, 'b', last(r))).toBeCloseTo(160, 6)
  })

  it.each(['up', 'down'] as const)('is routed as without the word where its side is %s', (side) => {
    for (const routing of ROUTINGS) {
      const plain = routed(drawing({ routing, sourceSide: side }))
      const r = routed(drawing({ routing, sourceSide: side }, { source: 1 }))
      expect(r.points).toEqual(plain.points)
      expect(r.samples).toEqual(plain.samples)
    }
  })

  it('keeps its height where the other end lands on a top face', () => {
    for (const routing of ROUTINGS) {
      const doc = drawing({ routing, sourceSide: 'e', targetSide: 'up' }, { source: 0.5 })
      expect(heightOver(doc, 'a', first(routed(doc)))).toBeCloseTo(80, 6)
      expectFinite(routed(doc))
    }
  })

  it('runs from a shape to itself with a rise at one end', () => {
    const doc = drawing({ to: 'a', sourceSide: 'e', targetSide: 'n' }, { source: 0.5 })
    const r = routed(doc)
    expect(heightOver(doc, 'a', first(r))).toBeCloseTo(80, 6)
    expect(last(r).y).toBeCloseTo(edgeAttachY(doc, doc.nodes.a), 6)
    expectFinite(r)
  })

  it.each(ROUTINGS)('keeps every corner where it stood, seen from above (%s)', (routing) => {
    const sides: Array<[AnchorSide, AnchorSide]> = [['auto', 'auto'], ['e', 'w'], ['s', 'n'], ['n', 's'], ['w', 'e']]
    for (const [sourceSide, targetSide] of sides) {
      for (const rises of [{ source: 1 }, { target: 0.5 }, { source: 0.5, target: 1 }]) {
        const plain = routed(drawing({ routing, sourceSide, targetSide }))
        const r = routed(drawing({ routing, sourceSide, targetSide }, rises))
        expect(plan(r.points), `${sourceSide} ${targetSide}`).toEqual(plan(plain.points))
        expect([r.sourceSide, r.targetSide]).toEqual([plain.sourceSide, plain.targetSide])
        if (routing !== 'orthogonal') expect(plan(r.samples)).toEqual(plan(plain.samples))
        // A bend of a line that slopes is rounded in the plane of its two legs: seen from above it stays within one unit.
        else expect(furthestApart(r.samples, plain.samples)).toBeLessThan(1)
      }
    }
  })

  it('slopes evenly from the height of one end to the height of the other on one level', () => {
    const doc = drawing({ routing: 'straight' }, { source: 1, target: 0.25 })
    const r = routed(doc)
    expect(r.points).toHaveLength(2)
    const [from, to] = [first(r), last(r)]
    for (const p of r.samples) {
      const along = Math.hypot(p.x - from.x, p.z - from.z) / Math.hypot(to.x - from.x, to.z - from.z)
      expect(p.y).toBeCloseTo(from.y + (to.y - from.y) * along, 6)
    }
  })

  it('runs from the one height to the other across levels', () => {
    for (const routing of ROUTINGS) {
      const doc = drawing({ routing }, { source: 1, target: 0.5 })
      const upper = createLayer('Upper')
      doc.layers.push(upper)
      doc.nodes.b.layerId = upper.id
      const r = routed(doc)
      expect(first(r).y).toBeCloseTo(nodeTopY(doc, doc.nodes.a), 6)
      expect(heightOver(doc, 'b', last(r))).toBeCloseTo(80, 6)
      expectFinite(r)
    }
  })

  it('still gives a finite route on a shape whose numbers are broken', () => {
    for (const routing of ROUTINGS) {
      const doc = drawing({ routing }, { source: 0.5, target: 1 })
      doc.nodes.a.size.height = Number.NaN
      doc.nodes.b.lift = Number.POSITIVE_INFINITY
      expectFinite(routed(doc))
    }
  })

  it('routes anew only the connector that gains a rise', () => {
    const before = drawing()
    const routesBefore = getRoutes(before)
    const after = produce(before, (d) => {
      d.edges.e.source.rise = 0.5
    })
    const routesAfter = getRoutes(after)
    expect(routesAfter.get('other')).toBe(routesBefore.get('other'))
    expect(routesAfter.get('e')).not.toBe(routesBefore.get('e'))
    expect(heightOver(after, 'a', first(routesAfter.get('e')!))).toBeCloseTo(80, 6)
  })
})
