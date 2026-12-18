import { quoted } from '../api/labelSaid'
import type { ID } from '../model/types'
import type { Drawing } from './check'
import type { Crossing, Flow } from './crossings'
import { BOUNDARIES_NAMED } from './rules/crossing'
import { listedBy, named } from './text'

/** How a sentence says each way in which a flow crosses a boundary, in the order in which it says them. */
export const WAYS_SAID: readonly (readonly [way: Crossing['way'], word: string])[] = [
  ['out', 'out of'],
  ['in', 'into'],
  ['over', 'across'],
]

/** One flow that crosses a trust boundary, as the list says it. */
export interface CrossingFlow {
  /** The diagram the flow was read in: null for the main one. */
  diagramId: ID | null
  /** The connector. */
  flow: ID
  /** One sentence: its two ends, its words, the boundaries it leaves, those it enters and the boundary lines it crosses. Every word of the drawing in it stands on one line, cut, in quotes that it cannot close. */
  sentence: string
}

export function crossingSaid({ diagramId, content }: Drawing, flow: Flow): CrossingFlow {
  const name = (shape: ID): string => named(content.nodes[shape].label, shape)
  const ways = WAYS_SAID.flatMap(([way, word]) => {
    const crossed = flow.crosses.filter((crossing) => crossing.way === way)
    return crossed.length === 0 ? [] : [`${word} ${listedBy(crossed, ({ boundary }) => name(boundary), BOUNDARIES_NAMED)}`]
  })
  const { source, target, label } = content.edges[flow.connector]
  return {
    diagramId,
    flow: flow.connector,
    sentence: `${name(source.nodeId)} to ${name(target.nodeId)} says ${label.trim() ? quoted(label) : 'nothing'}: ${ways.join(', ')}.`,
  }
}
