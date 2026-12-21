import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'

/**
 * A small bakery for the rows about a file that an older copy of the app saved with the key of its factory part:
 * the same three shapes as agents at work, as one agent alone, and as plain shapes in which nothing says how work
 * runs. `three` lists three findings about running it (work starts nowhere, a shape that no work reaches, a
 * release with no review), `one` lists the first of them alone, `plain` lists none.
 */
export function bakery(drawn: 'three' | 'one' | 'plain'): ArchDocument {
  const doc = createDocument('Bakery line')
  doc.factory = { scenarios: [], kinds: [], office: { from: 6, to: 14, weekends: false }, kept: [] }
  const concepts = drawn === 'plain' ? {} : { mixer: 'agent', oven: 'production', taster: 'agent' }
  const shapes = drawn === 'one' ? (['mixer'] as const) : (['mixer', 'oven', 'taster'] as const)
  shapes.forEach((id, place) => {
    const concept = (concepts as Partial<Record<string, string>>)[id]
    doc.nodes[id] = createNode({ id, layerId: doc.groundLayerId, label: id, x: place * 240, ...(concept === undefined ? {} : { concept }) })
  })
  if (drawn !== 'one') doc.edges.bakes = createEdge({ id: 'bakes', source: 'mixer', target: 'oven' })
  return doc
}

/** The text of the drawing as an older copy of the app would have saved it: with that key in its factory part, holding `value`. */
export function savedWithOldKey(doc: ArchDocument, value: unknown): string {
  const stored = JSON.parse(serializeDocument(doc)) as { factory: Record<string, unknown> }
  return JSON.stringify({ ...stored, factory: { picture: value, ...stored.factory } }, null, 2)
}
