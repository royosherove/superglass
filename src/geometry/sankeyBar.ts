import { amountSaid } from '../model/sankey'
import type { DiagramContent, ID } from '../model/types'
import { hundredth, sankeyLaid } from './sankeyLaid'

/**
 * A shape as a bar of a Sankey. Its Sankey lays a bar: how long it is drawn is its amount, and it is as thick as
 * every bar of its Sankey, neither turned nor lifted. A hand sets where it stands and how tall, and nothing else
 * of it (./sankeySettle.ts). What offers something for a shape asks here, and offers a bar what a bar keeps.
 * The layout answers, and it remembers its answer for a drawing.
 */

type Tables = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** Whether this shape of the diagram is a bar of one of its Sankeys. */
export const isSankeyBar = (content: Tables, id: ID): boolean => sankeyLaid(content, id)?.layout.bars.has(id) ?? false

/** How long a bar is drawn, and the amount that makes it so as its writer writes it: the greater of what the bar takes in and what it sends on. */
export interface BarLength {
  length: number
  amount: string
}

/** The length of a bar and its amount; null for a shape that is no bar. */
export function barLength(content: Tables, id: ID): BarLength | null {
  const laid = sankeyLaid(content, id)
  const place = laid?.layout.bars.get(id)
  return laid && place ? { length: hundredth(place.length), amount: amountSaid(Math.max(place.in, place.out), laid.sankey.unit) } : null
}
