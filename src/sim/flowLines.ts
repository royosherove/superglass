import type { ArchDocument, Color, ID } from '../model/types'
import { LOOPS_LINE } from '../workMark/words'
import { allComingIn } from './comesIn'
import type { FlowTopology } from './topology'

/**
 * The lines of the list of colours above the data flow's bar, made in one place: the list draws them, and
 * whoever asks which colour is from which shape reads the same.
 */

/**
 * What the line of the loops has where a line of a colour has its colour, and what it is picked by to be shown
 * alone (./shownAlone.ts): a word that no colour is written as.
 */
export const THE_LOOPS: Color = 'loops'

/** A line of the list: a colour and the shape that data in that colour is from; or the one line of the loops. */
export interface FlowLine {
  key: string
  /** The name of that shape; the word of the line of the loops. */
  name: string
  /** `THE_LOOPS` on the line of the loops. */
  color: Color
  /** The shape itself, where it stands in the diagram on the stage. */
  shapeId?: ID
  /** True where the shape stands in a diagram above the open one. */
  outside?: true
}

export interface FlowLines {
  lines: FlowLine[]
  /** How many more colours flow than the folded list has lines for: the same number where the list is whole. */
  more: number
}

/**
 * The most lines of what flows, what comes in from outside and Auto's together: past them the folded list says
 * how many more there are. One line more than the most is shown: the count would take the room of the line it hides.
 */
export const MOST_FLOWING = 6

/**
 * A line for each shape of the diagram on the stage that is marked by hand; and while data flows, after them,
 * a line for each colour that comes into the diagram from outside (comesIn.ts), named by the shape where that
 * data starts, and a line for each starting point that Auto colours (workMark/auto.ts), in the order of the
 * document. `graph`: what the data flow plays, or null where it stands down. Last, where a line stands and
 * arrowheads would travel round a loop of the diagram (`loopsTravel`), one line for all the loops: a loop has no
 * name to tell it from the next, and it is not counted among the most lines. `whole`: every line of what flows,
 * where the folded list has the most lines and counts the rest.
 */
export function flowLines(nodes: ArchDocument['nodes'], graph: FlowTopology | null, flowing: boolean, loopsTravel = false, whole = false): FlowLines {
  const marked: FlowLine[] = Object.values(nodes).flatMap((node) => (node.mark ? [{ key: node.id, name: node.label, color: node.mark.color, shapeId: node.id }] : []))
  if (!flowing || graph === null) return { lines: marked, more: 0 }
  const comesIn: FlowLine[] = allComingIn(graph).map(({ place, from, color }) => ({ key: `outside ${place}`, name: from, color, outside: true }))
  const starts: FlowLine[] = graph.sources.flatMap((id) => {
    const color = graph.nodes.get(id)?.auto
    return color ? [{ key: id, name: nodes[id]?.label ?? '', color, shapeId: id }] : []
  })
  const flows = [...comesIn, ...starts]
  const more = flows.length > MOST_FLOWING + 1 ? flows.length - MOST_FLOWING : 0
  const lines = [...marked, ...(whole || more === 0 ? flows : flows.slice(0, MOST_FLOWING))]
  if (loopsTravel && lines.length > 0) lines.push({ key: 'the-loops', name: LOOPS_LINE, color: THE_LOOPS })
  return { lines, more }
}
