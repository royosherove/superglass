import { createDocument, createNode } from '../../model/defaults'
import { withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'

/**
 * A drawing whose list of shapes can still be written, as a file gives it: one Sankey of `pairs` bands, each
 * between two bars of its own, and one plain shape beside it that counts how often its lift is read. A walk of
 * the whole list of shapes reads it once, so `read()` says how often the list was walked, and a little more.
 */
export function sankeyBesideCounted(pairs: number): { doc: ArchDocument; read: () => number } {
  const doc = withSankeyOf(createDocument('Counted'), Array.from({ length: pairs }, (_, nth) => [`from-${nth}`, `to-${nth}`, nth + 1] as const))
  const plain = createNode({ id: 'plain', layerId: doc.layers[0].id, x: 4000, z: 0, label: 'Plain' })
  const { lift } = plain
  let read = 0
  Object.defineProperty(plain, 'lift', { enumerable: true, get: () => (read++, lift) })
  doc.nodes.plain = plain
  return { doc, read: () => read }
}

/**
 * How often the list of shapes is walked for each bar more of a Sankey while `lay` works on a drawing: what a
 * Sankey of thirty bands takes more than one of three, by the bars between them.
 */
export async function walksForABar(lay: (doc: ArchDocument) => unknown): Promise<number> {
  const readFor = async (pairs: number): Promise<number> => {
    const { doc, read } = sankeyBesideCounted(pairs)
    await lay(doc)
    return read()
  }
  return ((await readFor(30)) - (await readFor(3))) / (2 * (30 - 3))
}
