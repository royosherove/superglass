import type { ArchDocument, Color, ID } from '../model/types'
import { allComingIn } from './comesIn'
import type { FlowTopology } from './topology'

/**
 * The lines of the list of colours above the data flow's bar, made in one place: the list draws them, and
 * whoever asks which colour is from which shape reads the same.
 */

/** A line of the list: a colour and the shape that data in that colour is from. */
export interface FlowLine {
  key: string
  /** The name of that shape. */
  name: string
  color: Color
  /** The shape itself, where it stands in the diagram on the stage. */
  shapeId?: ID
  /** True where the shape stands in a diagram above the open one. */
  outside?: true
}

export interface FlowLines {
  lines: FlowLine[]
  /** How many more colours flow than the list has lines for. */
  more: number
}

/** The most lines of what flows, what comes in from outside and Auto's together: past them the list says how many more there are. */
export const MOST_FLOWING = 6

/**
 * A line for each shape of the diagram on the stage that is marked by hand; and while data flows, after them,
 * a line for each colour that comes into the diagram from outside (comesIn.ts), named by the shape where that
 * data starts, and a line for each starting point that Auto colours (workMark/auto.ts), in the order of the
 * document. `graph`: what the data flow plays, or null where it stands down.
 */
export function flowLines(nodes: ArchDocument['nodes'], graph: FlowTopology | null, flowing: boolean): FlowLines {
  const marked: FlowLine[] = Object.values(nodes).flatMap((node) => (node.mark ? [{ key: node.id, name: node.label, color: node.mark.color, shapeId: node.id }] : []))
  if (!flowing || graph === null) return { lines: marked, more: 0 }
  const comesIn: FlowLine[] = allComingIn(graph).map(({ place, from, color }) => ({ key: `outside ${place}`, name: from, color, outside: true }))
  const starts: FlowLine[] = graph.sources.flatMap((id) => {
    const color = graph.nodes.get(id)?.auto
    return color ? [{ key: id, name: nodes[id]?.label ?? '', color, shapeId: id }] : []
  })
  const flows = [...comesIn, ...starts]
  return { lines: [...marked, ...flows.slice(0, MOST_FLOWING)], more: Math.max(0, flows.length - MOST_FLOWING) }
}
