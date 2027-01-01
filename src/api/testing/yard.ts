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

/** Flour hands work to dough between two long walls, `apart` from wall to wall; in a zone that is no longer than the two, or in none. */
export function corridor(apart: number, zone: boolean): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  for (const [id, side] of [['north', -1], ['south', 1]] as const) doc.nodes[id] = createNode({ id, layerId, x: 0, z: side * (apart / 2 + 30), label: id, size: { width: 6_000, depth: 60 } })
  if (zone) doc.nodes.zone = createNode({ id: 'zone', layerId, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 600, depth: apart } })
  doc.nodes.flour = createNode({ id: 'flour', layerId, x: -200, z: 0, label: 'flour' })
  doc.nodes.dough = createNode({ id: 'dough', layerId, x: 200, z: 0, label: 'dough' })
  doc.edges.fd = createEdge({ id: 'fd', source: 'flour', target: 'dough' })
  return doc
}

/**
 * Flour and dough on either side of a hand-made line from p to q, in a zone that has no other room for a row of the two
 * than on that line: a bend point stands exactly where each of them will (the router leads a line round a shape only between its bend points).
 */
export function lineThroughTheRoom(): ArchDocument {
  const doc = corridor(200, true)
  const layerId = doc.layers[0].id
  doc.nodes.flour.position = { x: -100, z: -55 }
  doc.nodes.dough.position = { x: 100, z: 55 }
  for (const [id, x] of [['p', -3_500], ['q', 3_500]] as const) doc.nodes[id] = createNode({ id, layerId, x, z: 0, label: id })
  doc.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', waypoints: [{ x: -140, z: 0 }, { x: 140, z: 0 }] })
  return doc
}

/** So many drawings of 24 shapes set down anywhere near their row and column, with connectors between them, and some of the shapes of each. The same ones in every run. */
export function setDownAnywhere(drawings: number): { doc: ArchDocument; shapes: ID[] }[] {
  let seed = 20_261_231
  const next = (most: number): number => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) | 0
    return Math.floor(((seed >>> 8) / 2 ** 24) * most)
  }
  return Array.from({ length: drawings }, () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    for (let at = 0; at < 24; at++) doc.nodes[`n${at}`] = createNode({ id: `n${at}`, layerId, x: ((at % 6) * 13 + next(4)) * 20, z: (Math.floor(at / 6) * 8 + next(4)) * 20, label: `N${at}` })
    for (let at = 0; at < 24; at++) doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `n${at}`, target: `n${(at + 1 + next(8)) % 24}` })
    const picked = new Set<ID>()
    while (picked.size < 5) picked.add(`n${next(24)}`)
    return { doc, shapes: [...picked] }
  })
}

/** Where each of these shapes stands, as `id: x, z`. */
export function placesOf(nodes: ArchDocument['nodes'], ids: readonly ID[] = Object.keys(nodes)): Record<ID, string> {
  return Object.fromEntries(ids.map((id) => [id, `${nodes[id].position.x}, ${nodes[id].position.z}`]))
}
