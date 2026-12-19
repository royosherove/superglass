import type { ID } from '../../model/types'
import type { Drawing, ThreatRow } from '../check'
import type { Flow } from '../crossings'
import { levelSkips } from '../levels'
import { LEVELS_NAMED, listed, named } from '../text'

/**
 * The rule of a flow that skips a level of trust: it crosses a trust boundary and its two ends stand on levels
 * with another level between them. Which flows those are, and which levels each skips, is asked where the
 * levels are asked (src/threats/levels.ts): a layer without a trust boundary is no level, so the sentence
 * names none. Flows of one diagram from the same level to the same level are one row.
 */

const KIND = { code: 'level-skipped', name: 'Skips a level', level: 'warning' } as const satisfies Pick<ThreatRow, 'code' | 'name' | 'level'>

export function skipsRows({ diagramId, content, reading }: Drawing): ThreatRow[] {
  const names = new Map(content.layers.map((layer) => [layer.id, layer.name]))
  const level = (layer: ID): string => named(names.get(layer) ?? '', layer)
  const shape = (id: ID): string => named(content.nodes[id].label, id)
  // In the order of the file: a row stands where its first flow does.
  const joined = new Map<string, Flow[]>()
  for (const flow of levelSkips({ content, reading })) {
    const key = JSON.stringify([flow.from, flow.to])
    const row = joined.get(key)
    if (row) row.push(flow)
    else joined.set(key, [flow])
  }
  return [...joined.values()].map((flows) => {
    const [first] = flows
    const { source, target } = content.edges[first.connector]
    const subject = flows.length > 1 ? `${flows.length} flows go` : `${shape(source.nodeId)} to ${shape(target.nodeId)} goes`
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
