import type { FactoryRun, Seconds } from '../../../model/types'
import type { FactoryGraph, Station } from '../../engine'
import { betweenOfRun } from './inRun'
import { badgeSays, handedPairs, namesOf } from './runWords'

/**
 * What the lens "Teams" prints at a shape where work arrives from another team, up to a moment of a run: "from
 * Platform: 14 · waits 2.1 days", of the team whose work waits longest there, and how many more teams hand over
 * at it. Null where nothing has crossed to the shape yet. ONE number with the legend: `betweenInRun`'s.
 */
export function teamBadge(graph: FactoryGraph, station: Station, run: FactoryRun, until: Seconds): string | null {
  const here = handedPairs(betweenOfRun(run, graph, until)).filter((pair) => pair.at === station.id)
  if (here.length === 0) return null
  const longest = here.reduce((best, pair) => (pair.typical > best.typical ? pair : best))
  return badgeSays(longest, new Set(here.map((pair) => pair.from)).size - 1, namesOf(graph))
}
