import type { ArchDocument, NodeRef } from '../../model/types'
import type { FactoryGraph } from '../engine/types'
import { factsNow, intendedMarkOf, withMark } from './fixes'
import { nodeOf } from './read'
import { refOf } from './rules'
import type { Finding } from './types'

/**
 * Every row of a list marked as intended at once: what to write, and what stays. Nothing is written here and
 * nothing that is handed in is changed: whoever asks lays the writes, each the whole map of facts of one shape,
 * by its reference, whichever diagram the shape is in.
 */

/** The facts of one shape after the marks: the whole map, as the shape stores it from then on. */
export interface IntendedWrite {
  at: NodeRef
  facts: Readonly<Record<string, string>>
}

export interface IntendedForAll {
  /** One for each shape that takes a mark, in the order the marks were laid. */
  writes: IntendedWrite[]
  /** How many rows of the list were marked. */
  marked: number
  /** The id of each row of the list that was not marked, in the order of the list. */
  left: string[]
}

/** True for a row that can be left as it is: it has the fix that marks it as intended. */
export function canBeMarked(finding: Pick<Finding, 'fixes'>): boolean {
  return finding.fixes.some((fix) => fix.id === 'intended')
}

function placeOf(ref: NodeRef): string {
  return `${ref.diagram ?? ''}|${ref.node}`
}

type Laid = Map<string, IntendedWrite>

/** What one row writes beside what was laid before it, shape by shape; null where one of its shapes has no room for the fact. */
function writesOf(doc: ArchDocument, mark: NonNullable<ReturnType<typeof intendedMarkOf>>, laid: Laid): Laid | null {
  const own: Laid = new Map()
  for (const shape of mark.shapes) {
    const at = refOf(shape)
    const place = placeOf(at)
    const node = nodeOf(doc, at)
    if (!node) continue
    const facts = own.get(place)?.facts ?? laid.get(place)?.facts ?? factsNow(node)
    const after = withMark(facts, mark.key)
    if (after === null) return null
    if (after !== facts) own.set(place, { at, facts: after })
  }
  return own
}

/**
 * Marks the rows of the list it is given, and no other, in one pass. A row is marked whole or not at all: where
 * one of its shapes has no room left for the fact (a file keeps so many on a shape, and the marks laid before it
 * count), the row writes nothing and stays. A row whose shapes are gone, or that has the mark on each already,
 * writes nothing either and is not counted as marked.
 *
 * `graph` is the graph the list was made from: it says which shapes a row is marked at. The facts are read from
 * `doc`, the document that is written.
 */
export function intendedForAll(doc: ArchDocument, graph: FactoryGraph, findings: readonly Finding[]): IntendedForAll {
  const laid: Laid = new Map()
  const left: string[] = []
  let marked = 0
  for (const finding of findings) {
    const mark = canBeMarked(finding) ? intendedMarkOf(finding, graph) : null
    const own = mark ? writesOf(doc, mark, laid) : null
    if (!own || own.size === 0) {
      left.push(finding.id)
      continue
    }
    for (const [place, write] of own) laid.set(place, write)
    marked += 1
  }
  return { writes: [...laid.values()], marked, left }
}
