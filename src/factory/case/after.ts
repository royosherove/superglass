import type { FactoryRun, RunItem, Seconds } from '../../model/types'
import type { FactoryGraph } from '../engine'
import { workingDays } from '../words/perDay'
import { costSplit } from './split'
import type { CostSplit } from './split'

/**
 * With the factory, the right column of the business case: what ONE run of a scenario came to, for one change.
 * Null where nothing was done: then there is no page. Pure.
 */
export interface After {
  /** Typical (half took less) and slow (19 in 20 took less), of the work that was done. */
  leadTime: { typical: Seconds; slow: Seconds }
  done: number
  started: number
  /** How many working days the run lasted (`workingDays`). */
  days: number
  /** All the money of the run over the changes done. */
  costPerDone: number
  /** People's time one change took, on average over the changes done. */
  peopleTime: Seconds
  split: CostSplit
  /** The money spent on work that was not finished: it is in `costPerDone`. */
  unfinished: number
  /** The run's number. */
  seed: number
  /** The what-if on the stage when it was run, by its name. */
  whatIf?: string
}

/** The money spent on pieces of work that did not end as done (a piece that became part of another ends as that one did). */
function unfinishedMoney(run: FactoryRun): number {
  const byId = new Map<number, RunItem>(run.items.map((item) => [item.id, item]))
  const endedDone = (item: RunItem | undefined, hops = 0): boolean => {
    if (item === undefined || hops > run.items.length) return false
    return item.fate === 'merged' && item.into !== null ? endedDone(byId.get(item.into), hops + 1) : item.fate === 'done'
  }
  let money = 0
  for (const item of run.items) if (!endedDone(byId.get(item.case))) money += item.cost
  return money
}

export function after(run: FactoryRun, graph: FactoryGraph): After | null {
  const { totals } = run
  if (!(totals.done > 0) || totals.leadTime === null || totals.costPerDone === null) return null
  return {
    leadTime: totals.leadTime,
    done: totals.done,
    started: totals.started,
    days: workingDays(run, graph.office),
    costPerDone: totals.costPerDone,
    peopleTime: totals.time.withPeople,
    split: costSplit(run, graph),
    unfinished: unfinishedMoney(run),
    seed: run.seed,
    ...(run.whatIf ? { whatIf: run.whatIf.name } : {}),
  }
}
