import { quoted } from '../api/labelSaid'
import type { ID } from '../model/types'
import type { Drawing } from './check'
import type { Crossing, Flow } from './crossings'
import { BOUNDARIES_NAMED } from './rules/crossing'
import { listed, named } from './text'

/** One flow that crosses a trust boundary, as the list says it. */
export interface CrossingFlow {
  /** The diagram the flow was read in: null for the main one. */
  diagramId: ID | null
  /** The connector. */
  flow: ID
  /** One sentence: its two ends, its words, the boundaries it leaves and those it enters. Every word of the drawing in it stands on one line, cut, in quotes that it cannot close. */
  sentence: string
}

export function crossingSaid({ diagramId, content }: Drawing, flow: Flow): CrossingFlow {
  const name = (shape: ID): string => named(content.nodes[shape].label, shape)
  const side = (way: Crossing['way'], word: string): string[] => {
    const names = flow.crosses.filter((crossing) => crossing.way === way).map(({ boundary }) => name(boundary))
    return names.length === 0 ? [] : [`${word} ${listed(names, BOUNDARIES_NAMED)}`]
  }
  const { source, target, label } = content.edges[flow.connector]
  return {
    diagramId,
    flow: flow.connector,
    sentence: `${name(source.nodeId)} to ${name(target.nodeId)} says ${label.trim() ? quoted(label) : 'nothing'}: ${[...side('out', 'out of'), ...side('in', 'into')].join(', ')}.`,
  }
}
