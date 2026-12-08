import type { Seconds, StationId, StationTotals } from '../../../model/types'
import type { FactoryGraph } from '../../engine'
import { teamOf } from '../team'

/** What the shapes of one team add up to in a run. */
export interface TeamTotals {
  key: string
  name: string
  cost: number
  worked: Seconds
  waited: Seconds
}

/**
 * For each team the sum over its shapes of cost, time worked and time waited, in the order the teams are first
 * met among the run's shapes. It reads the totals by shape, so a kept run's summary answers too. A shape with a
 * diagram inside is left out: its time and money are counted at the shapes inside it. Pure.
 */
export function byTeam(stations: Readonly<Record<StationId, StationTotals>>, graph: FactoryGraph): TeamTotals[] {
  const teams = new Map<string, TeamTotals>()
  for (const [id, totals] of Object.entries(stations)) {
    const station = graph.stations.get(id)
    const team = station && station.inner === undefined ? teamOf(station, graph) : null
    if (!team) continue
    const sum = teams.get(team.key) ?? { key: team.key, name: team.name, cost: 0, worked: 0, waited: 0 }
    teams.set(team.key, sum)
    sum.cost += totals.cost
    sum.worked += totals.worked
    sum.waited += totals.waited
  }
  return [...teams.values()]
}
