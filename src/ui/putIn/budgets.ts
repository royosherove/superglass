import { readFactory } from '../../factory/engine/graph'
import { budgetWatches } from '../../factory/engine/problems'
import type { FactoryGraph, Station } from '../../factory/engine/types'
import type { ArchDocument } from '../../model/types'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'

/**
 * In AI factory a zone is more than a frame: in a run a budget limits what stands in its holder's zone, and the
 * whole diagram where its holder stands in none (the engine's `budgetWatches`, asked here and written nowhere
 * else). So a pick of "Put in…" can change what a budget limits, and this says which budgets it changed: the
 * drawing is read as a run reads it before the pick and after it, and every budget is asked about every shape
 * that was there before.
 */

/** A budget that limits other shapes than it did. */
export interface BudgetChange {
  /** What the shape that holds the budget is called. */
  holder: string
  /** The zone it limits no shape outside of any more; null where it only limits more shapes than before. */
  onlyIn: string | null
}

/** True where the budget watches a shape after the pick that it did not watch before (`more`), or the other way round. */
function watchesAnew(was: FactoryGraph, now: FactoryGraph, before: Station, after: Station, more: boolean): boolean {
  for (const id of was.stations.keys()) {
    if (id !== after.id && budgetWatches(was, before, id) !== more && budgetWatches(now, after, id) === more) return true
  }
  return false
}

/** The budgets that limit other shapes after a pick than before it, in the drawing's order, by the names that the stage draws. */
export function budgetChanges(before: ArchDocument, after: ArchDocument): BudgetChange[] {
  const was = readFactory(before)
  const now = graphAsDrawn(readFactory(after))
  const changes: BudgetChange[] = []
  for (const holder of now.stations.values()) {
    const held = was.stations.get(holder.id)
    if (!held || !(holder.budget > 0)) continue
    const zone = holder.zone === null ? undefined : now.stations.get(holder.zone)
    if (zone && watchesAnew(was, now, held, holder, false)) changes.push({ holder: holder.label, onlyIn: zone.label })
    else if (watchesAnew(was, now, held, holder, true)) changes.push({ holder: holder.label, onlyIn: null })
  }
  return changes
}
