import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { LIMITS, serializeDocument } from '../../model/validate'

/** A name of as many letters as the name of a shape may have. */
export const LONGEST_NAME = 'n'.repeat(LIMITS.label)

/**
 * A drawing of so many shapes that all wear one name, made in memory: the shapes share the one text, and each is
 * written with the same count of characters, so the length of its file grows by one figure with every shape.
 */
export function shapesNamed(count: number, name = LONGEST_NAME): ArchDocument {
  const doc = createDocument('Large')
  const layerId = doc.layers[0].id
  for (let at = 0; at < count; at++) {
    // Rows of a thousand, each place a number of six digits: within what a file keeps of a place.
    const node = createNode({ id: `s${10_000 + at}`, layerId, x: 100_000 + (at % 1_000) * 400, z: 100_000 + Math.floor(at / 1_000) * 400, label: name })
    doc.nodes[node.id] = node
  }
  return doc
}

/** As many shapes of that name as leave the file of their drawing room for one more of them, and not for two. */
export function shapesUnderTheBound(name = LONGEST_NAME): number {
  const [two, three] = [serializeDocument(shapesNamed(2, name)).length, serializeDocument(shapesNamed(3, name)).length]
  const each = three - two
  return Math.floor((LIMITS.text - (two - 2 * each)) / each) - 1
}

/** So many operations that each add a shape of that name. */
export const addShapes = (count: number, name = LONGEST_NAME): Array<Record<string, unknown>> => Array.from({ length: count }, (_, at) => ({ op: 'addShape', id: `more${at}`, label: name }))
