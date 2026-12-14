import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'

/**
 * A drawing for the rows of an arrangement of some shapes. Grid 20, every shape 160 by 80.
 *
 * Layer `ground`: a, b and c stand scattered, a hands work to b (by a bend point), b to c, and c to e, which
 * stands apart (by a side and a bend point); `lock` is locked and stands where a, b and c would be set down;
 * `zone` holds z1 and z2, z1 handing work to z2 (by a side and a bend point). Layer `upper`: u1 hands work to u2.
 */
export function yard(): ArchDocument {
  const doc = createDocument('Yard')
  doc.layers[0].id = 'ground'
  doc.groundLayerId = 'ground'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  const stand = (id: ID, x: number, z: number, layerId: ID = 'ground'): void => {
    doc.nodes[id] = createNode({ id, layerId, x, z, label: id.toUpperCase() })
  }
  doc.nodes.zone = createNode({ id: 'zone', layerId: 'ground', kind: 'zone', x: 900, z: 0, label: 'Zone', size: { width: 600, depth: 400 } })
  stand('a', 0, 0)
  stand('b', -240, 300)
  stand('c', 300, -200)
  stand('lock', 20, 40)
  doc.nodes.lock.locked = true
  stand('e', 600, -400)
  stand('z1', 800, -60)
  stand('z2', 1000, 60)
  stand('u1', 0, 0, 'upper')
  stand('u2', 300, 300, 'upper')
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: -120, z: 100 }] })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  doc.edges.ce = createEdge({ id: 'ce', source: 'c', target: 'e', sourceSide: 'n', waypoints: [{ x: 400, z: -420 }] })
  doc.edges.zz = createEdge({ id: 'zz', source: 'z1', target: 'z2', sourceSide: 'e', waypoints: [{ x: 900, z: 0 }] })
  doc.edges.uu = createEdge({ id: 'uu', source: 'u1', target: 'u2' })
  return doc
}

/** Where each of these shapes stands, as `id: x, z`. */
export function placesOf(nodes: ArchDocument['nodes'], ids: readonly ID[] = Object.keys(nodes)): Record<ID, string> {
  return Object.fromEntries(ids.map((id) => [id, `${nodes[id].position.x}, ${nodes[id].position.z}`]))
}
