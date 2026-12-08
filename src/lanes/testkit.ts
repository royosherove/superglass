import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import type { Lane, LaneOf, LaneOptions } from './plan'

/**
 * A drawing for the lanes' tests: three keys on two layers, scattered so that no strip is apart. A zone with a
 * key of its own (`zData`, with two shapes of Security in it), a zone with none that holds two keys (`zMixed`:
 * two of Security, one of Platform), a locked shape, a note with no key, a connector with bend points.
 */
export const LANES: readonly Lane[] = [
  { key: 'platform', title: 'Platform', color: '#2563eb' },
  { key: 'security', title: 'Security', color: '#dc2626' },
  { key: 'data', title: 'Data', color: '#16a34a' },
]

const KEYS: Record<ID, string> = { a1: 'platform', a2: 'platform', a3: 'platform', locked: 'platform', b1: 'security', c1: 'data', zData: 'data', d1: 'security', d2: 'security', m1: 'security', m2: 'security', m3: 'platform' }

export const laneOfFixture: LaneOf = (node) => KEYS[node.id] ?? null

export function lanesFixture(): ArchDocument {
  const doc = createDocument('Lanes')
  doc.layers[0].id = 'low'
  doc.groundLayerId = 'low'
  doc.layers.push(createLayer('Top', 1, 'top'))
  const shape = (id: ID, layerId: ID, x: number, z: number): void => {
    doc.nodes[id] = createNode({ id, layerId, x, z, label: id, size: { width: 120, depth: 80 } })
  }
  const zone = (id: ID, x: number, z: number, width: number, depth: number): void => {
    doc.nodes[id] = createNode({ id, kind: 'zone', layerId: 'low', x, z, label: id, size: { width, depth } })
  }
  shape('a1', 'low', 0, 0)
  shape('b1', 'low', 200, 0)
  shape('a2', 'low', 400, 0)
  shape('c1', 'top', 0, 200)
  shape('a3', 'top', 400, 200)
  shape('locked', 'low', 1400, 0)
  doc.nodes.locked.locked = true
  shape('note', 'low', -400, 0)
  zone('zData', 100, 600, 400, 200)
  shape('d1', 'low', 20, 600)
  shape('d2', 'low', 180, 600)
  zone('zMixed', 900, 600, 600, 200)
  shape('m1', 'low', 720, 600)
  shape('m2', 'low', 900, 600)
  shape('m3', 'low', 1080, 600)
  const line = (id: ID, source: ID, target: ID): void => {
    doc.edges[id] = createEdge({ id, source, target, label: id })
  }
  line('e1', 'a1', 'b1')
  line('e2', 'b1', 'a2')
  line('e3', 'a2', 'c1')
  line('e4', 'c1', 'a3')
  line('e5', 'a3', 'm1')
  doc.edges.e1.waypoints = [{ x: 100, z: -120 }]
  return doc
}

/** Everything may move but the locked shape; every connector is within reach. */
export function freeOptions(doc: ArchDocument): LaneOptions {
  const movable = new Set(Object.values(doc.nodes).filter((node) => !node.locked).map((node) => node.id))
  return { movable, reach: new Set(Object.keys(doc.edges)), grid: doc.settings.gridSize }
}
