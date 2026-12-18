import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import type { ArchDocument, EdgeRouting } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, routeEdge } from './routing'
import { lengthInside } from './testing/insideShape'

/**
 * A connector between two layers and the shapes of those two layers: on the plan it goes round a shape of
 * either layer that stands in its way, and where nothing does it is the route it always was.
 */

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string; layer: number }
type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'>

const LOWER = 0
const UPPER = 1
const THIRD = 2

/** A drawing of three layers, with one connector `e` from `a` to `b`. */
function makeDoc(nodes: NodeSpec[], edge: EdgeSpec = {}): ArchDocument {
  const doc = createDocument('test')
  doc.layers.push(createLayer('Layer 2', UPPER, 'l2'), createLayer('Layer 3', THIRD, 'l3'))
  for (const { layer, ...spec } of nodes) doc.nodes[spec.id] = createNode({ label: '', ...spec, layerId: doc.layers[layer].id })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b', ...edge })
  return doc
}

/** The same document with one shape moved (a new node object, as an edit makes it; the rest keep their identity). */
function moved(doc: ArchDocument, id: string, position: { x: number; z: number }): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position } } }
}

const routeOf = (doc: ArchDocument): RoutedEdge => getRoutes(doc).get('e')!

const A: NodeSpec = { id: 'a', x: 0, z: 0, layer: LOWER }
const B: NodeSpec = { id: 'b', x: 480, z: 0, layer: UPPER }

/** A thin tall box half way between the two ends, on the line that joins them. */
const wall = (layer: number, more: Partial<NodeSpec> = {}): NodeSpec => ({ id: 'wall', x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 }, layer, ...more })

/** The same box where no line between the two ends comes near. */
const ASIDE = { x: 240, z: 900 }

const ROUND: EdgeRouting[] = ['orthogonal', 'curved']

/** The route from `a` to `b` as it was drawn when a connector between two layers looked at no shape. */
const AS_IT_WAS = [
  { x: 80, y: 12, z: 0 },
  { x: 240, y: 12, z: 0 },
  { x: 240, y: 252, z: 0 },
  { x: 400, y: 252, z: 0 },
]

describe('a connector between two layers', () => {
  it.each(ROUND)('goes round a shape of the upper layer that stands in its way (%s)', (routing) => {
    const doc = makeDoc([A, B, wall(UPPER)], { routing })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBe(0)
  })

  it.each(ROUND)('goes round a shape of the lower layer that stands in its way (%s)', (routing) => {
    const doc = makeDoc([A, B, wall(LOWER)], { routing })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBe(0)
  })

  it.each(ROUND)('still joins its two ends, one on each layer, when it goes round (%s)', (routing) => {
    const round = routeOf(makeDoc([A, B, wall(UPPER)], { routing }))
    const alone = routeOf(makeDoc([A, B], { routing }))
    expect([round.points[0].y, round.points[round.points.length - 1].y]).toEqual([alone.points[0].y, alone.points[alone.points.length - 1].y])
    expect(round.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true)
  })

  it.each(ROUND)('with nothing in its way is the route of its two shapes alone, to the number (%s)', (routing) => {
    const alone = routeOf(makeDoc([A, B], { routing }))
    const beside = routeOf(makeDoc([A, B, wall(UPPER, ASIDE), wall(LOWER, { id: 'other', x: 240, z: -900 })], { routing }))
    expect(beside.points).toEqual(alone.points)
    expect(beside.samples).toEqual(alone.samples)
  })

  it('with nothing in its way is what it was before it looked at the shapes of its layers', () => {
    const { points } = routeOf(makeDoc([A, B, wall(UPPER, ASIDE)]))
    expect(points).toEqual(AS_IT_WAS)
  })

  it('passes a zone of either layer, as a connector on one layer does', () => {
    const alone = routeOf(makeDoc([A, B]))
    for (const layer of [LOWER, UPPER]) {
      expect(routeOf(makeDoc([A, B, wall(layer, { kind: 'zone' })])).points).toEqual(alone.points)
    }
  })

  it('looks at no shape of a third layer', () => {
    expect(routeOf(makeDoc([A, B, wall(THIRD)])).points).toEqual(routeOf(makeDoc([A, B])).points)
  })

  it('goes round nothing as a straight line, between layers as on one', () => {
    const doc = makeDoc([A, B, wall(UPPER)], { routing: 'straight' })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBeGreaterThan(0)
  })

  it('that stands straight between two stacked shapes stays straight beside a shape of either layer', () => {
    const stacked: NodeSpec = { ...B, x: 0 }
    const alone = routeOf(makeDoc([A, stacked]))
    expect(routeOf(makeDoc([A, stacked, wall(UPPER, { x: 120 }), wall(LOWER, { id: 'other', x: -120 })])).points).toEqual(alone.points)
  })
})

describe('a route between two layers that was kept from one document to the next', () => {
  it.each([LOWER, UPPER])('is worked out anew when a shape of layer %i comes into its way, and is the first one again when it leaves', (layer) => {
    const clear = makeDoc([A, B, wall(layer, ASIDE)])
    const first = routeOf(clear)
    const blocked = moved(clear, 'wall', { x: 240, z: 0 })
    const round = routeOf(blocked)
    expect(lengthInside(round, blocked.nodes.wall)).toBe(0)
    expect(round.points).toEqual(routeEdge(blocked, blocked.edges.e)!.points)
    expect(routeOf(moved(blocked, 'wall', ASIDE)).points).toEqual(first.points)
  })

  it('is the very same route while a shape moves where it never asked', () => {
    const clear = makeDoc([A, B, wall(UPPER, ASIDE)])
    expect(routeOf(moved(clear, 'wall', { x: 240, z: 1200 }))).toBe(routeOf(clear))
  })
})
