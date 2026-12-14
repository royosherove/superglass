import { beforeEach, describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from './docStore'

/**
 * A zone with connectors on it, edited through the store: the connectors stay on its frame and go with it. A
 * zone with a box that stands in it and a connector from a box outside; two more boxes with a connector of
 * their own, far from the zone.
 */
function drawing(): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'zone', layerId, kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } }),
    createNode({ id: 'in', layerId, kind: 'box', x: 60, z: 40, size: { width: 100, depth: 60 } }),
    createNode({ id: 'out', layerId, kind: 'box', x: -600, z: 0 }),
    createNode({ id: 'far', layerId, kind: 'box', x: -600, z: 900 }),
    createNode({ id: 'farther', layerId, kind: 'box', x: 0, z: 900 }),
  ]) {
    doc.nodes[node.id] = node
  }
  doc.edges.toZone = createEdge({ id: 'toZone', source: 'out', target: 'zone' })
  doc.edges.apart = createEdge({ id: 'apart', source: 'far', target: 'farther' })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const route = (id: string) => getRoutes(doc()).get(id)!
const lastOf = (id: string) => route(id).points[route(id).points.length - 1]

beforeEach(() => useDoc.getState().setDocument(drawing()))

describe('a zone with a connector on it', () => {
  it.each([
    ['moved', { position: { x: 100, z: 60 } }, -100],
    ['resized', { size: { width: 600 } }, -300],
    ['turned by a quarter', { rotation: 90 }, -150],
  ] as const)('%s: its connector is routed anew and still ends on its frame; a connector none of whose shapes changed keeps its very route', (_how, patch, frameX) => {
    const [was, apart] = [route('toZone'), route('apart')]
    expect(lastOf('toZone').x).toBeCloseTo(-200, 5)
    useDoc.getState().updateNode('zone', patch)
    expect(route('toZone')).not.toBe(was)
    expect(lastOf('toZone').x).toBeCloseTo(frameX, 5)
    expect(route('apart')).toBe(apart)
  })

  it('deleted: its connectors go with it and the shape that stood in it stays; one Undo brings the zone and its connectors back', () => {
    const before = doc()
    useDoc.getState().removeNodes(['zone'])
    expect(Object.keys(doc().nodes)).toEqual(['in', 'out', 'far', 'farther'])
    expect(Object.keys(doc().edges)).toEqual(['apart'])
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
  })
})
