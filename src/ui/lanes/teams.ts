import { takesPart } from '../../factory/lenses/rules'
import type { FactoryGraph } from '../../factory/engine/types'
import { teamOf, teamsOf } from '../../factory/teams'
import { NO_TEAM_COLOUR } from '../../factory/teams/colours'
import { NO_TEAM_YET } from '../../factory/teams/words'
import type { Lane, LaneOf } from '../../lanes'
import type { ArchDocument, StationId } from '../../model/types'

/**
 * The lanes of a drawing by team: the one key the lanes have today. A lane a team, in the teams' order (the
 * model's `teamsOf`: a team's place is its colour), and a last lane for the shapes of a run that have no team.
 */

/** The key of the last lane. No team's key can be it: a key is a name, and a name has no such character. */
export const NO_TEAM_LANE = '\u0000none'

export interface TeamLanes {
  lanes: Lane[]
  laneOf: LaneOf
}

/**
 * `scope` names the open diagram as a run does ('' for the main one). A shape's lane is its team's by the
 * model's ONE rule where the team counts the shape (it takes part in a run, or carries the name itself); a
 * shape of a run with no team stands in the last lane; a zone says only a team it has; the rest has no lane.
 */
export function teamLanes(doc: ArchDocument, graph: FactoryGraph, scope: StationId): TeamLanes {
  const lanes: Lane[] = teamsOf(doc, graph).list.map((team) => ({ key: team.key, title: team.name, color: team.color }))
  lanes.push({ key: NO_TEAM_LANE, title: NO_TEAM_YET, color: NO_TEAM_COLOUR })
  const laneOf: LaneOf = (node) => {
    const station = graph.stations.get(scope === '' ? node.id : `${scope}/${node.id}`)
    if (!station) return null
    const team = teamOf(station, graph)
    if (node.kind === 'zone') return team?.key ?? null
    if (team) return takesPart(station) || team.from === 'own' ? team.key : null
    return takesPart(station) ? NO_TEAM_LANE : null
  }
  return { lanes, laneOf }
}
