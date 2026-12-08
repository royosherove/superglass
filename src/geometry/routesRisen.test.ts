import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID, Vec3 } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, routesRisen } from './routing'

/**
 * The routes while a hand carries shapes up or down the stack (`routesRisen`): the document's own, at other
 * heights. `a` and `b` stand side by side on the lower layer with `ab` between them, `c` stands on the upper
 * layer with `ac` up to it, and `bd` joins two shapes no hand has.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Risen')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  doc.nodes.a = createNode({ id: 'a', layerId: 'low', x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'low', x: 400, z: 120 })
  doc.nodes.c = createNode({ id: 'c', layerId: 'high', x: 300, z: -200 })
  doc.nodes.d = createNode({ id: 'd', layerId: 'low', x: 800, z: 120 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ac = createEdge({ id: 'ac', source: 'a', target: 'c' })
  doc.edges.bd = createEdge({ id: 'bd', source: 'b', target: 'd' })
  return doc
}

const rises = (entries: Array<[ID, number]>): Map<ID, number> => new Map(entries)
const first = (route: RoutedEdge): Vec3 => route.points[0]
const last = (route: RoutedEdge): Vec3 => route.points[route.points.length - 1]
/** How far each point of a route stands over the same point of another, which has as many. */
const over = (now: readonly Vec3[], was: readonly Vec3[]): number[] => now.map((p, i) => p.y - was[i].y)
const onThePlan = (points: readonly Vec3[]): Array<[number, number]> => points.map((p) => [p.x, p.z])

describe('the routes while a hand carries shapes up or down the stack', () => {
  it('are the router\'s own, the very same object, where nothing has risen', () => {
    const doc = drawing()
    expect(routesRisen(doc, rises([]))).toBe(getRoutes(doc))
    expect(routesRisen(doc, rises([['a', 0]]))).toBe(getRoutes(doc))
    // A shape with no connector, and one the drawing does not have.
    doc.nodes.lone = createNode({ id: 'lone', layerId: 'low', x: -400, z: 0 })
    expect(routesRisen(doc, rises([['lone', 50], ['gone', 50]]))).toBe(getRoutes(doc))
  })

  it('end a risen shape\'s connector at its place plus the rise, and leave the other end where it was', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const drawn = routesRisen(doc, rises([['a', 30]]))
    for (const id of ['ab', 'ac']) {
      expect(first(drawn.get(id)!)).toEqual({ ...first(routes.get(id)!), y: first(routes.get(id)!).y + 30 })
      expect(last(drawn.get(id)!)).toEqual(last(routes.get(id)!))
    }
    // The other way round for a connector whose target has risen.
    const fromB = routesRisen(doc, rises([['b', -20]]))
    expect(last(fromB.get('ab')!).y).toBeCloseTo(last(routes.get('ab')!).y - 20)
    expect(first(fromB.get('ab')!)).toEqual(first(routes.get('ab')!))
  })

  it('keep every point and sample where the document\'s route has it on the plan', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const drawn = routesRisen(doc, rises([['a', 30]]))
    for (const id of ['ab', 'ac']) {
      expect(onThePlan(drawn.get(id)!.points)).toEqual(onThePlan(routes.get(id)!.points))
      expect(onThePlan(drawn.get(id)!.samples)).toEqual(onThePlan(routes.get(id)!.samples))
      expect([drawn.get(id)!.labelAt.x, drawn.get(id)!.labelAt.z]).toEqual([routes.get(id)!.labelAt.x, routes.get(id)!.labelAt.z])
      expect([drawn.get(id)!.sourceSide, drawn.get(id)!.targetSide]).toEqual([routes.get(id)!.sourceSide, routes.get(id)!.targetSide])
    }
  })

  it('leave every connector with no risen end the same object, and lay nothing into the document', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const drawn = routesRisen(doc, rises([['a', 30]]))
    expect(drawn).not.toBe(routes)
    expect([...drawn.keys()]).toEqual([...routes.keys()])
    expect(drawn.get('bd')).toBe(routes.get('bd'))
    expect(drawn.get('ab')).not.toBe(routes.get('ab'))
    expect(getRoutes(doc)).toBe(routes)
  })

  it('a rise of 1 unit between two shapes of one layer moves no point more than 1 unit: the route keeps its form and slopes to the shape', () => {
    const doc = drawing()
    const was = getRoutes(doc).get('ab')!
    const now = routesRisen(doc, rises([['a', 1]])).get('ab')!
    const moved = over(now.samples, was.samples)
    expect(now.samples).toHaveLength(was.samples.length)
    expect(Math.max(...moved)).toBe(1)
    expect(Math.min(...moved)).toBe(0)
    // From the whole rise at the shape down to none at the other end, never back up.
    expect(moved.every((rise, i) => i === 0 || rise <= moved[i - 1] + 1e-9)).toBe(true)
    expect(Math.abs(now.length - was.length)).toBeLessThan(1)
  })

  it('across layers the upright piece shortens: a point as high as the risen end goes with it, one as high as the other end stays', () => {
    const doc = drawing()
    const was = getRoutes(doc).get('ac')!
    const gap = last(was).y - first(was).y
    expect(gap).toBeGreaterThan(100)
    const now = routesRisen(doc, rises([['a', 60]])).get('ac')!
    const moved = over(now.samples, was.samples)
    was.samples.forEach((p, i) => {
      const share = (last(was).y - p.y) / gap
      expect(moved[i]).toBeCloseTo(60 * Math.min(1, Math.max(0, share)), 9)
    })
    // Never more than the rise, never the other way.
    expect(Math.max(...moved)).toBeCloseTo(60)
    expect(Math.min(...moved)).toBeCloseTo(0)
  })

  it('a connector across layers whose shape has risen level with the other end has no upright piece left', () => {
    const doc = drawing()
    const was = getRoutes(doc).get('ac')!
    const level = last(was).y
    const now = routesRisen(doc, rises([['a', level - first(was).y]])).get('ac')!
    for (const p of [...now.points, ...now.samples]) expect(p.y).toBeCloseTo(level, 9)
    // What was upright is a point now, and the line has no piece of no length.
    expect(now.length).toBeLessThan(was.length)
    expect(now.samples.every((p, i) => i === 0 || Math.hypot(p.x - now.samples[i - 1].x, p.y - now.samples[i - 1].y, p.z - now.samples[i - 1].z) > 0)).toBe(true)
  })

  it('both ends risen: each by its own rise, and a connector whose two shapes rose as far is the document\'s, that much higher', () => {
    const doc = drawing()
    const was = getRoutes(doc).get('ab')!
    const both = routesRisen(doc, rises([['a', 40], ['b', 40]])).get('ab')!
    expect(over(both.samples, was.samples).every((rise) => Math.abs(rise - 40) < 1e-9)).toBe(true)
    const each = routesRisen(doc, rises([['a', 40], ['b', -10]])).get('ab')!
    expect(first(each).y).toBeCloseTo(first(was).y + 40)
    expect(last(each).y).toBeCloseTo(last(was).y - 10)
  })

  it('what is drawn along the risen line is on it: its length, its points and its directions are the raised line\'s own', () => {
    const doc = drawing()
    const now = routesRisen(doc, rises([['a', 30]])).get('ab')!
    expect(now.pointAt(0)).toEqual(now.samples[0])
    expect(now.pointAt(1)).toEqual(now.samples[now.samples.length - 1])
    expect(now.tangentAt(0).y).toBeLessThan(0)
  })
})
