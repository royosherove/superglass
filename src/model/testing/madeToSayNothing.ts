import { createDocument } from '../defaults'
import { saysWorkBy } from '../saysWork'
import type { ArchDocument } from '../types'

/**
 * The same shapes and connectors with everything taken off by which a drawing says how work runs
 * (src/model/saysWork.ts): no property of a run on a shape but its role and its facts, none on a connector, no
 * concept of a family that counts (the shape keeps its look), and no kind of work, kept run or scenario of its
 * own. For a row that needs a drawing in which nothing says how work runs with the lists of a drawing it knows.
 * The drawing handed in is left as it is.
 */
export function madeToSayNothing<D extends ArchDocument>(doc: D): D {
  const next = structuredClone(doc)
  const blank = createDocument('One shape')
  for (const content of [next, ...Object.values(next.diagrams ?? {})]) {
    for (const node of Object.values(content.nodes)) {
      if (node.factory) {
        const { role, facts } = node.factory
        node.factory = { ...(role === undefined ? {} : { role }), ...(facts === undefined ? {} : { facts }) }
      }
      if (saysWorkBy({ ...blank, nodes: { [node.id]: node } }).includes('family')) delete node.concept
    }
    for (const edge of Object.values(content.edges)) delete edge.factory
  }
  if (next.factory) next.factory = { ...next.factory, kinds: [], kept: [], scenarios: [] }
  return next
}
