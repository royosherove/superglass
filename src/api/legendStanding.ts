import type { DiagramContent, ID, NodeItem } from '../model/types'
import { legendOfId } from './legendLaid'

/**
 * The legends that the operation laid in a diagram and that stand: the zones, the ids of every shape of them and
 * the highest number of a zone. A shape that wears the id of a row counts only where it is what the operation lays
 * and holds nothing of its own: a sample of the kind art, a text of the kind text, neither with a diagram inside.
 * A zone counts only where such a row of its id stands. What does not count is part of no legend, as a sample or a
 * text is whose zone is gone or is no zone any more; `changed` counts those that wear the id of a row of a legend
 * that stands.
 */
export function legendsStanding(content: DiagramContent): { zones: NodeItem[]; shapes: ID[]; changed: number; highest: number } {
  const byZone = new Map<ID, ID[]>()
  const zonesOfChanged: ID[] = []
  let highest = 0
  const asLaid = (id: ID): boolean => content.nodes[id].explodesTo === undefined && content.nodes[id].kind === (id.includes('-sample-') ? 'art' : 'text')
  for (const id of Object.keys(content.nodes)) {
    const legend = legendOfId(id)
    if (!legend || !Object.hasOwn(content.nodes, legend.zone) || content.nodes[legend.zone].kind !== 'zone') continue
    highest = Math.max(highest, legend.number)
    if (!byZone.has(legend.zone)) byZone.set(legend.zone, [])
    if (id === legend.zone) continue
    if (asLaid(id)) byZone.get(legend.zone)?.push(id)
    else zonesOfChanged.push(legend.zone)
  }
  const standing = new Map([...byZone].filter(([, rows]) => rows.length > 0))
  return {
    zones: [...standing.keys()].map((zone) => content.nodes[zone]),
    shapes: [...standing].flatMap(([zone, rows]) => [zone, ...rows]),
    changed: zonesOfChanged.filter((zone) => standing.has(zone)).length,
    highest,
  }
}
