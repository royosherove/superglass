import type { DiagramContent, ID } from '../model/types'

/** The bars of the Sankeys of a diagram, each with the Sankey of a band at it, and how many connectors were walked for them. */
export interface BarsOfSankeys {
  sankeyOf: ReadonlyMap<ID, ID>
  walked: number
}

/** Which shapes of a diagram are bars of a Sankey: one pass over its connectors. A bar with bands of two Sankeys says the one of its last band. */
export function barsOfSankeys({ edges }: Pick<DiagramContent, 'edges'>): BarsOfSankeys {
  const sankeyOf = new Map<ID, ID>()
  let walked = 0
  for (const id in edges) {
    walked++
    const { sankey, source, target } = edges[id]
    if (sankey === undefined) continue
    sankeyOf.set(source.nodeId, sankey)
    sankeyOf.set(target.nodeId, sankey)
  }
  return { sankeyOf, walked }
}
