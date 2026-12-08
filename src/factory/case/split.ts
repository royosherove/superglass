import type { FactoryRun, Seconds } from '../../model/types'
import type { FactoryGraph } from '../engine'

/**
 * The money of a run, split into what machines cost and what people cost: THE ONE PLACE (a split by team reads
 * it). A shape a person works at costs money only where "Costs an hour" (or a price a visit) is set on it; the
 * time people worked at shapes with no price an hour is said apart, so that a page can price it or say it in
 * hours and never fold a cost without people into one with them. Pure.
 */
export interface CostSplit {
  /** Money spent at shapes that agents, code and systems work at. */
  machines: number
  /** Money spent at shapes people work at. */
  people: number
  /** Time people worked at shapes that have no price an hour. */
  unpriced: Seconds
  /** True where people worked in this run at all. */
  anyPeople: boolean
}

export function costSplit(run: FactoryRun, graph: FactoryGraph): CostSplit {
  let people = 0
  let unpriced = 0
  let anyPeople = false
  for (const station of graph.stations.values()) {
    const totals = run.stations[station.id]
    if (station.role === 'none' || station.by !== 'person' || totals === undefined || !(totals.worked > 0)) continue
    anyPeople = true
    people += totals.cost
    if (!(station.costPerHour > 0)) unpriced += totals.worked
  }
  return { machines: Math.max(0, run.totals.cost - people), people, unpriced, anyPeople }
}
