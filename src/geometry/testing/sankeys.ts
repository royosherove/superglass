import { createDocument } from '../../model/defaults'
import { band, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { settledOf } from '../sankeyLaid'
import { withSankeysSettled } from '../sankeySettle'

/** A drawing that was opened: every Sankey of it settled once. */
export const opened = <T extends ArchDocument>(doc: T): T => withSankeysSettled(undefined, doc)

/** The drawing with these shapes moved by a step, in tables of its own. */
export function moved<T extends ArchDocument>(doc: T, ids: readonly ID[], step: Vec2): T {
  const nodes = { ...doc.nodes }
  for (const id of ids) nodes[id] = { ...nodes[id], position: { x: nodes[id].position.x + step.x, z: nodes[id].position.z + step.z } }
  return { ...doc, nodes }
}

/** A Sankey of so many bands: every one of 40 bars feeds each of the bars of a second column. */
export function wide(bands: number): ArchDocument {
  const links = Array.from({ length: bands }, (_, at): Link => [`s${at % 40}`, `t${Math.floor(at / 40)}`, 1 + (at % 7)])
  return withSankeyOf(createDocument('Wide'), links)
}

/** A table of a diagram that counts how often it is read: each time a value is taken from it, its keys are listed or one of them is asked for. */
export function counted<T extends object>(table: T): { table: T; reads: () => number } {
  let reads = 0
  const read = <R>(answer: R): R => {
    reads++
    return answer
  }
  const proxy = new Proxy<T>(table, {
    get: (target, key, receiver) => read(Reflect.get(target, key, receiver)),
    has: (target, key) => read(Reflect.has(target, key)),
    ownKeys: (target) => read(Reflect.ownKeys(target)),
    getOwnPropertyDescriptor: (target, key) => read(Reflect.getOwnPropertyDescriptor(target, key)),
  })
  return { table: proxy, reads: () => reads }
}

/** A new document with one Sankey of bars in a row, `n0` to the last, each feeding the next with the amount 10: one bar a column, each column this much lower than the one before. */
export function chain(columns: number, fall: number, id: ID = 'sk1'): ArchDocument {
  const links = Array.from({ length: columns - 1 }, (_, at): Link => [`n${at}`, `n${at + 1}`, 10])
  const doc = withSankeyOf(createDocument('Chain'), links, id)
  doc.sankeys = { ...doc.sankeys, [id]: { ...sankeyRecord(id), fall } }
  return doc
}

/** The document with one more band of the Sankey `id`. The document itself is changed. */
export function withBand<T extends ArchDocument>(doc: T, link: Link, id: ID = 'sk1'): T {
  const one = band(id, link)
  doc.edges[one.id] = one
  return doc
}

/** The document with its Sankey `id` written into its shapes and connectors as `settledOf` says it: its bars and bands lie where the layout puts them. The tables of the document are new ones. */
export function settledInto<T extends ArchDocument>(doc: T, id: ID = 'sk1'): T {
  const settled = settledOf(doc, id)
  if (!settled) throw new Error(`${id} is no Sankey of the drawing.`)
  const nodes = { ...doc.nodes }
  for (const [bar, says] of settled.bars) nodes[bar] = { ...nodes[bar], ...says }
  const edges = { ...doc.edges }
  for (const [one, { source, target, ...says }] of settled.bands) edges[one] = { ...edges[one], ...says, source: { ...edges[one].source, ...source }, target: { ...edges[one].target, ...target } }
  return { ...doc, nodes, edges }
}
