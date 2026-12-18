import { createDocument, createEdge, createNode } from '../defaults'
import type { ArchDocument, EdgeItem, ID, Sankey } from '../types'

/** A link of a table: an amount from one bar to another. */
export type Link = readonly [from: ID, to: ID, value: number]

/** The budget that the layout was checked against by hand: 80 and 20 come in, six amounts go out. */
export const BUDGET: readonly Link[] = [
  ['Salary', 'Budget', 80],
  ['Other', 'Budget', 20],
  ['Budget', 'Rent', 30],
  ['Budget', 'Food', 10],
  ['Budget', 'Travel', 15],
  ['Budget', 'Savings', 25],
  ['Budget', 'Fun', 15],
  ['Budget', 'Spending', 5],
]

/** The record of a Sankey that lies flat, with a frame of 600 by 400 at the corner (0, 0): a new one says the same but for its fall. */
export const sankeyRecord = (id: ID = 'sk1'): Sankey => ({ id, at: { x: 0, z: 0 }, along: 600, across: 400, style: 'ribbons', theme: 'drawing', fall: 0 })

/** A connector that carries an amount for a Sankey: `e-<from>-<to>` where no id is given. */
export function band(sankey: ID, [from, to, value]: Link, id: ID = `e-${from}-${to}`): EdgeItem {
  return { ...createEdge({ id, source: from, target: to }), value, sankey }
}

/**
 * The document with one more Sankey in its open diagram: the record, a shape on the first layer for every name
 * of the links that is no shape yet (its id is the name), and a band for every link. The document itself is changed.
 */
export function withSankeyOf<T extends ArchDocument>(doc: T, links: readonly Link[], id: ID = 'sk1'): T {
  for (const name of new Set(links.flatMap(([from, to]) => [from, to]))) {
    doc.nodes[name] ??= createNode({ id: name, layerId: doc.layers[0].id, x: 0, z: 0, label: name })
  }
  for (const link of links) doc.edges[band(id, link).id] = band(id, link)
  doc.sankeys = { ...doc.sankeys, [id]: sankeyRecord(id) }
  return doc
}

/** A new document with the budget as its one Sankey, `sk1`. */
export const budget = (): ArchDocument => withSankeyOf(createDocument('Budget'), BUDGET)
