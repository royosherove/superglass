import type { FactoryRun } from '../../../model/types'
import type { FactoryGraph } from '../../engine'
import { sayPace } from '../../waits/constraint'
import type { Constraint } from '../../waits/types'
import { byTeam } from './byTeam'
import { betweenOfRun } from './inRun'
import { BY_TEAM, handedPairs, longLine, namesOf, teamLine, TEXT_PAIRS, WAITED_MOST_BETWEEN } from './runWords'

/**
 * The blocks a run's text gains in a drawing with teams, after "Waited most:": "Waited most between teams:"
 * (five pairs at the most, the pair that waited most in all first) and "By team:". No block where no work
 * crossed, and none at all in a drawing with no team: such a text is what it was. Where a pair's receiving shape
 * is the run's bottleneck (`constraint`: the one the text holds, or null), its line ends with the bottleneck's
 * own sentence.
 */
export function betweenText(run: FactoryRun, graph: FactoryGraph, constraint: Constraint | null): string[] {
  const teams = byTeam(run.stations, graph)
  if (teams.length === 0) return []
  const names = namesOf(graph)
  const paceAt = (at: string): string | null => (constraint !== null && (at === constraint.at || at === constraint.seenAt) ? sayPace(constraint, at, graph, { key: null }) : null)
  const pairs = handedPairs(betweenOfRun(run, graph)).slice(0, TEXT_PAIRS)
  const blocks: string[] = []
  if (pairs.length > 0) blocks.push([WAITED_MOST_BETWEEN, ...pairs.map((pair) => longLine(pair, graph, names, paceAt(pair.at)))].join('\n'))
  blocks.push([BY_TEAM, ...teams.map(teamLine)].join('\n'))
  return blocks
}
