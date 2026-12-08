import type { FactoryGraph } from '../factory/engine'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { pointsOf } from './points'
import type { Which } from './points'

/**
 * A press of "Set start point" or "Remove start point", and of the end's two: what becomes of each selected
 * shape's field. Pure: the document and the app's one reading of it are handed in.
 */

/**
 * The field of one shape after "Set" (`wanted` true) or "Remove" (`wanted` false), for the start and for the end
 * alike. `reads` is what the drawing reads of that shape with its field left out. The field is absent wherever
 * the drawing already reads what the person wants; else it is the person's word.
 */
export function fieldFor(wanted: boolean, reads: boolean): boolean | undefined {
  return wanted === reads ? undefined : wanted
}

/** A person's word on a point, as the shape holds it: the patch that writes it; `undefined` takes the field away. */
export function wordOn(which: Which, said: boolean | undefined): Pick<NodeItem, 'startPoint' | 'endPoint'> {
  return which === 'start' ? { startPoint: said } : { endPoint: said }
}

/** What a person said of that point on a shape, if anything. */
function wordOf(node: NodeItem, which: Which): boolean | undefined {
  return which === 'start' ? node.startPoint : node.endPoint
}

/** What one press on the selected shapes does. */
export interface Press {
  /** True where the press sets the point; false where it removes it (every shape was one). */
  sets: boolean
  /** The shapes whose field changes, each with its field after; `undefined`: the field is taken away. */
  fields: ReadonlyMap<ID, boolean | undefined>
  /** After a remove: how many of the shapes the drawing still reads as that point (their field is `false` now). */
  stillRead: number
}

/** The document with those shapes' word on that point left out: what the drawing reads of them by itself. */
function withoutWord(doc: ArchDocument, ids: readonly ID[], which: Which): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const id of ids) nodes[id] = { ...nodes[id], ...wordOn(which, undefined) }
  return { ...doc, nodes }
}

/**
 * One press on shapes of the open diagram that can take a point. It removes only where every one of them is
 * that point; else it sets, and a shape that is one already stays as it is.
 */
export function pressOn(doc: ArchDocument, graph: FactoryGraph | null, byReading: boolean, ids: readonly ID[], which: Which): Press {
  const now = pointsOf(doc, graph, byReading)
  const isOne = (id: ID): boolean => now.get(id)?.[which] != null
  const sets = !ids.every(isOne)
  const bare = pointsOf(withoutWord(doc, ids, which), graph, byReading)
  const fields = new Map<ID, boolean | undefined>()
  let stillRead = 0
  for (const id of ids) {
    if (sets && isOne(id)) continue
    const after = fieldFor(sets, bare.get(id)?.[which] === 'read')
    if (after === false) stillRead += 1
    if (after !== wordOf(doc.nodes[id], which)) fields.set(id, after)
  }
  return { sets, fields, stillRead }
}
