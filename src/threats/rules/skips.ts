import { quoted, sayShape } from '../../api/labelSaid'
import type { ID } from '../../model/types'
import type { Drawing, ThreatRow } from '../check'
import type { Flow } from '../crossings'
import { listed } from '../text'

/**
 * The rule of a flow that skips a level of trust: it crosses a trust boundary and its two ends stand on levels
 * with another level between them. A level is a layer that holds a shape, so a drawing on one layer has no
 * such flow. Flows of one diagram from the same level to the same level are one row.
 */

/** The most levels passed that one sentence names. */
export const LEVELS_NAMED = 6

const KIND = { code: 'level-skipped', name: 'Skips a level', level: 'warning' } as const satisfies Pick<ThreatRow, 'code' | 'name' | 'level'>

export function skipsRows({ diagramId, content, reading }: Drawing): ThreatRow[] {
  const names = new Map(content.layers.map((layer) => [layer.id, layer.name]))
  /** A level as a sentence names it: the name of its layer, or its id where the layer has no name. */
  const level = (layer: ID): string => {
    const name = names.get(layer) ?? ''
    return name.trim() ? quoted(name) : layer
  }
  // In the order of the file: a row stands where its first flow does.
  const joined = new Map<string, Flow[]>()
  for (const flow of reading.flows) {
    if (flow.past.length === 0 || flow.crosses.length === 0) continue
    const key = JSON.stringify([flow.from, flow.to])
    const row = joined.get(key)
    if (row) row.push(flow)
    else joined.set(key, [flow])
  }
  return [...joined.values()].map((flows) => {
    const [first] = flows
    const { source, target } = content.edges[first.connector]
    const subject = flows.length > 1 ? `${flows.length} flows go` : `${sayShape(content.nodes[source.nodeId])} to ${sayShape(content.nodes[target.nodeId])} goes`
    return {
      ...KIND,
      sentence: `${subject} from ${level(first.from)} straight to ${level(first.to)}, past ${listed(first.past.map(level), LEVELS_NAMED)}.`,
      diagramId,
      flows: flows.map((flow) => flow.connector),
      // Each boundary once, where the first flow that crosses it meets it.
      boundaries: [...new Set(flows.flatMap((flow) => flow.crosses.map(({ boundary }) => boundary)))],
    }
  })
}
