import { similarNodes } from '../../model/diagrams'
import type { SimilarBy } from '../../model/diagrams'
import { explanationOf } from '../../model/explanation'
import type { ArchDocument, Explanation, ID, NodeItem } from '../../model/types'
import { SAME, sameHint } from './words'

/** One way of being "the same": the shapes this shape's explanation could be used for. */
export interface SameRow {
  by: SimilarBy
  /** The row's words: "Everything of the same type". */
  row: string
  /** Completes "shapes …" in a sentence. */
  alike: string
  /** The other shapes of the open diagram that are the same in this way and do not show this explanation yet. */
  pending: ID[]
  /** How many of those show another explanation now, which this one would take the place of. */
  replaces: number
}

/** A shape's explanation and the four ways it could be used for the shapes that are the same. */
export interface Same {
  explanation: Explanation
  rows: SameRow[]
}

/**
 * For one shape that shows an explanation: the four ways of being "the same" (`similarNodes`: the other shapes
 * of the OPEN diagram, by type, shape, text or colour), each with the shapes it would change. Null for a shape
 * that shows none. Pure: the commands, the side panel's rows and the right-click rows all read it.
 */
export function sameRows(doc: ArchDocument, node: NodeItem): Same | null {
  const explanation = explanationOf(doc, node.explainedBy)
  if (!explanation) return null
  const rows = SAME.map(({ by, row, alike }): SameRow => {
    const pending = similarNodes(doc, node, by).filter((other) => other.explainedBy !== explanation.id)
    return { by, row, alike, pending: pending.map((other) => other.id), replaces: pending.filter((other) => explanationOf(doc, other.explainedBy)).length }
  })
  return { explanation, rows }
}

/**
 * What "the same" is asked of in a selection: the ONE selected shape of the open diagram, where no other shape
 * and no connector is selected with it, and its `sameRows` (null where it shows no explanation). The section,
 * the right-click rows and the commands read the selection through this, so that they offer the same rows.
 */
export function sameOfSelection(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): { only: NodeItem | undefined; same: Same | null } {
  const only = nodeIds.length === 1 && edgeIds.length === 0 && Object.hasOwn(doc.nodes, nodeIds[0]) ? doc.nodes[nodeIds[0]] : undefined
  return { only, same: only ? sameRows(doc, only) : null }
}

/** A row's words with the number of shapes it would change: "Everything of the same type (2)". */
export const rowLabel = (row: SameRow): string => `${row.row} (${row.pending.length})`

/**
 * What a row says under its name in a menu, before the press: that other shapes' own words would be replaced.
 * Undefined where none would: how many shapes the row changes is in its name.
 */
export const rowWarning = (row: SameRow): string | undefined => (row.replaces > 0 ? sameHint(row.pending.length, row.replaces) : undefined)
