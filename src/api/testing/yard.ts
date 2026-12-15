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

/**
 * So many shapes 30,000 wide and 30 deep (`wide`: w0, w1, …) in rows of 200, 300 apart, and under them as many
 * shapes of the usual size that stay (s0, s1, …). The search for room of the wide ones asks the whole net of the
 * small ones for each of them, in every place: from 900 of each on it ends at its bound of work.
 */
export function wideOverSmall(count: number): { drawing: ArchDocument; wide: ID[] } {
  const drawing = createDocument('Wide over small')
  const layerId = drawing.layers[0].id
  const at = (index: number): { x: number; z: number } => ({ x: (index % 200) * 300, z: Math.floor(index / 200) * 300 })
  for (let index = 0; index < count; index++) {
    drawing.nodes[`w${index}`] = createNode({ id: `w${index}`, layerId, ...at(index), label: `W${index}`, size: { width: 30_000, depth: 30 } })
    drawing.nodes[`s${index}`] = createNode({ id: `s${index}`, layerId, ...at(count + index), label: `S${index}` })
  }
  return { drawing, wide: Object.keys(drawing.nodes).filter((id) => id.startsWith('w')) }
}

/**
 * A crowded drawing: so many shapes of the usual size in rows of 40, 300 apart (n0, n1, …), and so many connectors
 * (c0, c1, …), connector k from shape 7k to the shape 1 + 13k after it, each counted round the list of shapes. Most
 * of them cross shapes and each other wherever the shapes stand, so a layout tries other sides for them.
 */
export function crowded(shapes: number, connectors: number): ArchDocument {
  const drawing = createDocument('Crowded')
  const layerId = drawing.layers[0].id
  for (let at = 0; at < shapes; at++) drawing.nodes[`n${at}`] = createNode({ id: `n${at}`, layerId, x: (at % 40) * 300, z: Math.floor(at / 40) * 300, label: `N${at}` })
  for (let at = 0; at < connectors; at++) {
    const from = (at * 7) % shapes
    drawing.edges[`c${at}`] = createEdge({ id: `c${at}`, source: `n${from}`, target: `n${(from + 1 + ((at * 13) % (shapes - 1))) % shapes}` })
  }
  return drawing
}

/** Where each of these shapes stands, as `id: x, z`. */
export function placesOf(nodes: ArchDocument['nodes'], ids: readonly ID[] = Object.keys(nodes)): Record<ID, string> {
  return Object.fromEntries(ids.map((id) => [id, `${nodes[id].position.x}, ${nodes[id].position.z}`]))
}
