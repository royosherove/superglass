import { settledInto } from '../../../geometry/testing/sankeys'
import { createDocument } from '../../../model/defaults'
import { sankeyRecord, withSankeyOf, type Link } from '../../../model/testing/sankeys'
import type { ArchDocument } from '../../../model/types'

/**
 * A quarry in three columns: one bar feeds a kiln and a yard, and both feed a depot. One band passes over the
 * middle column, one is thinner than a line, one is of nought, and seven slim bars crowd the last column.
 */
export const QUARRY: readonly Link[] = [
  ['Quarry', 'Kiln', 40],
  ['Quarry', 'Yard', 30],
  ['Quarry', 'Depot', 12],
  ['Kiln', 'Depot', 30],
  ['Yard', 'Depot', 20],
  ['Kiln', 'Dust', 0.01],
  ['Yard', 'Spill', 0],
  ...Array.from({ length: 7 }, (_, n): Link => ['Kiln', `Bin ${n}`, 1]),
]

/** The bands of the quarry that are drawn with an area, sorted. */
export const QUARRY_WIDE: readonly string[] = QUARRY.filter(([, , amount]) => amount >= 1)
  .map(([from, to]) => `e-${from}-${to}`)
  .sort()

/** A new document with the quarry as `sk1`, its bars and bands where the layout puts them; each column this much lower than the one before it. */
export function quarry(fall = 0): ArchDocument {
  const doc = withSankeyOf(createDocument('Quarry'), QUARRY)
  doc.sankeys = { sk1: { ...sankeyRecord(), fall } }
  return settledInto(doc)
}
