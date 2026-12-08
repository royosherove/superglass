import type { FactoryRun } from '../../model/types'
import type { FactoryGraph } from '../engine'
import { officeSeconds } from '../engine/measures'
import { formatRate } from './rate'

/**
 * "Done a day": THE ONE RULE (the business case's page and the roadmap's bar must not say one run as "11 a day"
 * and "1.4 an hour"). A run is counted in WORKING days: the hours its office was open while it lasted, over the
 * hours of one office day, never less than one day. So 11 pieces done in a run of one working day are "11 a
 * day", whatever the run's length by the clock. `formatRates` is not used: it says a run of two days or less by
 * the hour, and its day has 24 hours. Pure.
 */

const DAY = 86_400
const A_DAY = ' a day'

/** How many working days a run lasted: its office hours over the hours of one office day, never less than one. */
export function workingDays(run: Pick<FactoryRun, 'scenario' | 'ended'>, office: FactoryGraph['office']): number {
  const oneDay = (office.to - office.from) * 3600
  return oneDay > 0 ? Math.max(1, officeSeconds(run, office, 0, run.ended) / oneDay) : 1
}

/** So many over so many working days, always by the day: "11 a day", "2.5 a day". */
export function aDay(count: number, days: number): string {
  return formatRate(count, days * DAY, 'day')
}

/** The figure of `aDay` alone, for a sentence that says "a working day" itself: "13". */
export function aDayFigure(count: number, days: number): string {
  return aDay(count, days).slice(0, -A_DAY.length)
}

/** What a run got done a day: "11 a day". */
export function donePerDay(run: FactoryRun, office: FactoryGraph['office']): string {
  return aDay(run.totals.done, workingDays(run, office))
}
