import { factoryOf } from '../../model/factory'
import { todayOf } from '../../model/today'
import type { ArchDocument, RunOutgrew, RunSummary } from '../../model/types'

/**
 * Today, the left column of the business case: THE ONE READER. Where `today.kept` names a run that is still
 * kept, that run gives lead time (typical), cost a change and people's time a change, and the typed numbers
 * fill only what it cannot say; else the typed numbers. Changes a day are the typed number alone: a kept run
 * holds no length. A kept run of today is of the drawing AS IT WAS: the drawing has changed since, which is the
 * use, so nothing here answers "stale". A kept run that ended too big says how far its working out got, not what
 * a change takes: it gives no number, the typed numbers stand as where no kept run is chosen, and `keptCut` says
 * what it outgrew. Pure.
 */

/** Where a number of today comes from: typed, or a kept run by its name and the moment it was kept. */
export type Source = { by: 'typed' } | { by: 'kept'; name: string; keptAt: string }

export interface Given {
  value: number
  source: Source
}

/** The four numbers of today, in the page's order. */
export const BEFORE_NUMBERS = ['leadTime', 'perDay', 'costPerDone', 'peopleTime'] as const
export type BeforeNumber = (typeof BEFORE_NUMBERS)[number]

export interface Before {
  /** Each number, or null where neither the kept run nor a typed number says it. */
  numbers: Record<BeforeNumber, Given | null>
  /** Who gave the typed numbers. */
  from?: string
  /** What an hour of a person costs, typed. */
  personHour?: number
  /** Working days of a year, typed. */
  workingDays?: number
  /** What the kept run that is chosen as today outgrew, where it ended too big: it gave no number. */
  keptCut?: RunOutgrew
}

const TYPED: Source = { by: 'typed' }

/** What a kept run says of one change: nothing of a run in which none was done, and nothing of one that ended too big. */
function keptSays(run: RunSummary): Partial<Record<BeforeNumber, number>> {
  const { totals } = run
  if (run.outgrew !== undefined || !(totals.done > 0)) return {}
  return { leadTime: totals.leadTime?.typical, costPerDone: totals.costPerDone ?? undefined, peopleTime: totals.time?.withPeople }
}

export function before(doc: ArchDocument): Before {
  const factory = factoryOf(doc)
  const today = todayOf(factory)
  const run = today.kept === undefined ? undefined : factory.kept.find((one) => one.id === today.kept)
  const kept = run ? keptSays(run) : {}
  const source: Source = run ? { by: 'kept', name: run.name, keptAt: run.keptAt } : TYPED
  const one = (field: BeforeNumber): Given | null => {
    const said = kept[field]
    if (said !== undefined && Number.isFinite(said)) return { value: said, source }
    const typed = today[field]
    return typed === undefined ? null : { value: typed, source: TYPED }
  }
  return {
    numbers: { leadTime: one('leadTime'), perDay: one('perDay'), costPerDone: one('costPerDone'), peopleTime: one('peopleTime') },
    from: today.from,
    personHour: today.personHour,
    workingDays: today.workingDays,
    ...(run?.outgrew === undefined ? {} : { keptCut: run.outgrew }),
  }
}
