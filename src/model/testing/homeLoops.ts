import { createDocument, createNode } from '../defaults'
import { contentOf } from '../diagrams'
import { HOME_LOOP_COLORS } from '../homeLoop'
import type { ArchDocument, HomeLoop, ID } from '../types'

/**
 * The document with `count` more loops in its open diagram (`m0`, `m1`, ...), each of a pair of its own among
 * shapes that are added for them on the first layer (`s0`, `s1`, ...). The document itself is changed.
 */
export function withManyHomeLoops<T extends ArchDocument>(doc: T, count: number): T {
  const shapes: ID[] = []
  while (shapes.length * (shapes.length - 1) < count) {
    const id = `s${shapes.length}`
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: shapes.length * 200, z: 400, label: id })
    shapes.push(id)
  }
  const pairs = shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ home, end })))
  const many: Record<ID, HomeLoop> = { ...doc.loops }
  pairs.slice(0, count).forEach((pair, at) => (many[`m${at}`] = { id: `m${at}`, ...pair, color: HOME_LOOP_COLORS[0] }))
  doc.loops = many
  return doc
}

/**
 * The document with `count` more diagrams inside it (`g0`, `g1`, ...), each with `each` loops among shapes of
 * its own, as `withManyHomeLoops` lays them. The document itself is changed.
 */
export function withLoopedDiagrams<T extends ArchDocument>(doc: T, count: number, each: number): T {
  const diagrams = { ...doc.diagrams }
  for (let at = 0; at < count; at++) diagrams[`g${at}`] = { id: `g${at}`, name: `g${at}`, ...contentOf(withManyHomeLoops(createDocument(`g${at}`), each)) }
  doc.diagrams = diagrams
  return doc
}
