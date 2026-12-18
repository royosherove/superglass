import { amountSaid, readSankeys } from '../../model/sankey'
import type { EdgeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { common, unmix } from './mixed'

/**
 * A band of a Sankey is a connector that is drawn by its amount, between two bars, in the colours of its
 * Sankey. What is offered for a connector asks here whether every connector in hand is one: it then offers what
 * a band reads and nothing of a line that a band does not draw.
 */

/** True while every one of these connectors is a band of a Sankey of the drawing; false for none. */
export function useAllBands(edges: readonly EdgeItem[]): boolean {
  return useDoc((s) => edges.length > 0 && edges.every(readSankeys(s.doc).isBand))
}

/** The amount these bands share, as a person reads it with the unit of its Sankey; null where they say different amounts or one of them is no band. */
export function useAmountOfBands(edges: readonly EdgeItem[]): string | null {
  return useDoc((s) => {
    const read = readSankeys(s.doc)
    return unmix(common(edges, (edge) => (read.isBand(edge) ? amountSaid(edge.value, read.sankeyOf(edge.id)?.unit) : null)), null)
  })
}
