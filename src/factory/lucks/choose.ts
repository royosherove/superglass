import { saidGroups, sayCameTo } from './say'
import type { Namer } from './say'
import { bestOf, luckOf, typicalOf, worstOf } from './tally'
import type { LuckTally } from './types'

/**
 * Which luck is on the stage (the owner's feature "lucks"): the run on the stage stays one luck, and choosing a
 * luck is choosing which one of the forty. Here: the luck a word names, and the list a person chooses from. The
 * order is the tally's own (`worseFirst`), never another. Pure.
 */

/** A luck to look at: the worst of those counted, the typical one, the best, the scenario's own, or one by its number. */
export type LuckWhich = 'worst' | 'typical' | 'best' | 'own' | number

/**
 * The luck a word names. `own`: the scenario's own luck. Null where no count is in, where nothing is counted
 * and where every luck gives the same run: there is nothing to choose then.
 */
export function luckFor(tally: LuckTally | null, which: LuckWhich, own: number): number | null {
  if (tally === null || tally.of === 0 || tally.same) return null
  if (typeof which === 'number') return which
  if (which === 'own') return own
  return which === 'worst' ? worstOf(tally) : which === 'typical' ? typicalOf(tally) : bestOf(tally)
}

/** One row of the list of lucks to choose from. */
export interface LuckChoice {
  /** 'worst', 'typical', 'best', `group:<the group's id>`, 'next' or 'own'. */
  id: string
  /** What a press shows: a word of `LuckWhich`, a luck by its number, or the luck after the one on the stage. */
  which: LuckWhich | 'next'
  /** The luck the row puts on the stage. */
  seed: number
  /** "The worst: run 20" */
  label: string
  /** What that luck came to, "falls behind at Inbox, 1 of 36 done"; null for a luck that is not one of those counted. */
  note: string | null
  /** The row whole, as one sentence: "The worst: run 20, falls behind at Inbox, 1 of 36 done". */
  say: string
  /** That luck is on the stage. */
  onStage: boolean
}

/**
 * The lucks to choose from, in this order: the worst, the typical one, the best, each with what it came to; one
 * luck for each group the count's sentence names beyond the first, where neither the worst nor the best is of
 * it ("One of the 16: run 4, falls behind at Reviewer, 12 of 22 done": the first of that group by number);
 * then the luck after the one on the stage, and the scenario's own. `stage`: the luck on the stage; `own`: the
 * scenario's own. Empty where there is nothing to choose (`luckFor`).
 */
export function luckChoices(tally: LuckTally | null, stage: number | null, own: number, name: Namer): LuckChoice[] {
  if (tally === null || tally.of === 0 || tally.same) return []
  const rows: LuckChoice[] = []
  const row = (id: string, which: LuckChoice['which'], seed: number, head: string): void => {
    const summary = luckOf(tally, seed)
    // The next luck and the scenario's own are named by their number alone: what the row does, not what it came to.
    const note = summary && which !== 'next' && which !== 'own' ? sayCameTo(summary, name) : null
    const label = `${head}: run ${seed}`
    rows.push({ id, which, seed, label, note, say: note === null ? label : `${label}, ${note}`, onStage: seed === stage })
  }
  const worst = worstOf(tally)
  const typical = typicalOf(tally)
  const best = bestOf(tally)
  if (worst !== null) row('worst', 'worst', worst, 'The worst')
  if (typical !== null) row('typical', 'typical', typical, 'The typical one')
  if (best !== null) row('best', 'best', best, 'The best')
  for (const group of saidGroups(tally).slice(1)) {
    if (group.seeds.length === 0 || (worst !== null && group.seeds.includes(worst)) || (best !== null && group.seeds.includes(best))) continue
    row(`group:${group.id}`, group.seeds[0], group.seeds[0], group.seeds.length === 1 ? 'The one' : `One of the ${group.seeds.length}`)
  }
  row('next', 'next', (stage ?? own) + 1, 'The next')
  row('own', 'own', own, "The scenario's own")
  return rows
}
