import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { getRoutes } from './routing'

/**
 * A connector that ends on a zone is routed as a connector to any shape: it meets the frame of the zone. These
 * rows hold what the router draws for the connectors that a drag onto a zone makes.
 */

function drawing(nodes: Array<Omit<NewNodeInput, 'layerId'>>, edges: Array<[string, string, string]>): ArchDocument {
  const doc = createDocument('t')
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
  }
  for (const [id, source, target] of edges) doc.edges[id] = createEdge({ id, source, target })
  return doc
}

const ends = (doc: ArchDocument, id: string) => {
  const route = getRoutes(doc).get(id)!
  return { first: route.points[0], last: route.points[route.points.length - 1], sourceSide: route.sourceSide, targetSide: route.targetSide }
}

describe('a connector that ends on a zone', () => {
  const ZONE = { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } } as const

  it.each([
    ['west', -500, 0, 'w', { x: -200, z: 0 }],
    ['east', 500, 0, 'e', { x: 200, z: 0 }],
    ['north', 0, -400, 'n', { x: 0, z: -150 }],
    ['south', 0, 400, 's', { x: 0, z: 150 }],
  ] as const)('from a box to its %s ends on the frame of the zone, on the side that faces the box', (_where, x, z, side, frame) => {
    const { last, targetSide } = ends(drawing([ZONE, { id: 'box', x, z }], [['e', 'box', 'zone']]), 'e')
    expect(targetSide).toBe(side)
    expect(last.x).toBeCloseTo(frame.x, 5)
    expect(last.z).toBeCloseTo(frame.z, 5)
  })

  it('between two zones runs from frame to frame', () => {
    const doc = drawing([ZONE, { id: 'other', kind: 'zone', x: 700, z: 0, size: { width: 300, depth: 200 } }], [['e', 'zone', 'other']])
    const { first, last, sourceSide, targetSide } = ends(doc, 'e')
    expect([sourceSide, targetSide]).toEqual(['e', 'w'])
    expect(first.x).toBeCloseTo(200, 5)
    expect(last.x).toBeCloseTo(550, 5)
  })

  it('between a zone and a box that stands in it is routed either way: from the zone to the box, and from the box to its zone', () => {
    const doc = drawing([ZONE, { id: 'in', x: 60, z: 40, size: { width: 100, depth: 60 } }], [['out', 'zone', 'in'], ['back', 'in', 'zone']])
    for (const id of ['out', 'back']) expect(getRoutes(doc).get(id)!.points.length).toBeGreaterThanOrEqual(2)
  })
})
