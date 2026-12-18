import { settledInto } from '../../../geometry/testing/sankeys'
import { createDocument } from '../../../model/defaults'
import { withSankeyOf, type Link } from '../../../model/testing/sankeys'
import type { ArchDocument } from '../../../model/types'

/** A million beside 3 and nought into one bar, of which half a million and 2 leave: the rest of that side is bare. */
export const UNEVEN: readonly Link[] = [
  ['Big', 'Hub', 1_000_000],
  ['Small', 'Hub', 3],
  ['None', 'Hub', 0],
  ['Hub', 'Out', 500_000],
  ['Hub', 'Drip', 2],
]

/** A new document with the uneven Sankey as `sk1`, its bars and bands where the layout puts them: two bands are thinner than a line and one is of nought. */
export const uneven = (): ArchDocument => settledInto(withSankeyOf(createDocument('Uneven'), UNEVEN))
