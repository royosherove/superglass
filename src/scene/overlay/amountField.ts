import { readSankeys } from '../../model/sankey'
import type { Band } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { readAmount } from '../../model/sankeyTable'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { amountPlateAt } from '../sankey/amountPlate'
import { lineLabelFrame } from './labelFrame'
import type { LabelFrame } from './labelFrame'

/**
 * The amount of a band of a Sankey in the field in place: what the field opens with, where it stands, and what
 * it writes. The number is read by the reader of a pasted table's amounts, so a band takes what a cell takes.
 * The unit is the Sankey's: it is shown beside the field, and a unit that is typed is read and not written.
 */

/** What writing a text as the amount of a band does: nothing to a connector that is no band; `refused` where the text is no amount. */
export type AmountCommit = 'missing' | 'unchanged' | 'changed' | 'refused'

function bandOf(doc: ArchDocument, id: ID): Band | undefined {
  const edge = doc.edges[id]
  return edge && readSankeys(doc).isBand(edge) ? edge : undefined
}

/** The amount of a band as the field opens with it: the whole number as it is held, with no unit and in no short form; null for a connector that is no band. */
export function amountTyped(id: ID): string | null {
  const band = bandOf(useDoc.getState().doc, id)
  return band ? String(band.value) : null
}

/** The unit of the Sankey of a band, or undefined where it has none or the connector is no band. */
export function amountUnit(doc: ArchDocument, id: ID): string | undefined {
  return bandOf(doc, id) && readSankeys(doc).sankeyOf(id)?.unit
}

/** What this text does to the amount of a band, and the number it becomes where it changes it. The text the field opened with changes nothing, whatever it reads as. */
function amountRead(id: ID, text: string): { does: Exclude<AmountCommit, 'changed'> } | { does: 'changed'; value: number } {
  const band = bandOf(useDoc.getState().doc, id)
  if (!band) return { does: 'missing' }
  if (text.trim() === String(band.value)) return { does: 'unchanged' }
  const read = readAmount(text)
  if (!read.ok) return { does: 'refused' }
  return read.value === band.value ? { does: 'unchanged' } : { does: 'changed', value: read.value }
}

/** True where this text is no amount, so the field keeps it and says why. */
export function amountRefused(id: ID, text: string): boolean {
  return amountRead(id, text).does === 'refused'
}

/**
 * Writes a typed amount to its band as one undo step, and only where it is another number: the store lays the
 * bars and the bands of the Sankey anew in that same step.
 */
export function commitAmount(id: ID, text: string): AmountCommit {
  const read = amountRead(id, text)
  if (read.does === 'changed') useDoc.getState().updateEdge(id, { value: read.value })
  return read.does
}

/** Where the field of an amount stands: on the plate that says the amount of the picked band, upright as the plate's words are read. */
export function amountFrame(doc: ArchDocument, id: ID): LabelFrame | null {
  const at = amountPlateAt(doc, id)
  return at && lineLabelFrame(at, SANKEY_PICTURE.words.size)
}
