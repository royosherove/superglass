import { formatCount } from '../words/format'
import { aDay } from '../words/perDay'
import { BEHIND, KEEPS_UP } from '../waits/constraint'
import type { After } from './after'
import { changeWords } from './change'
import type { Change } from './change'

/**
 * WHAT THE ROW "Changes done a day" MAY CLAIM. What a run gets done is bounded by what its load SENDS, a number
 * the architect typed in the scenario: an assumption, not a result. So the figure always reads as Simulate's
 * card does, "{done} of {started} sent"; where the run KEEPS UP the row prints no difference and no "more a
 * day"; ONLY where the run FALLS BEHIND is the rate what the factory can do, with its difference from today.
 * Which it is, is the verdict's kind against the constraint's own two lists (`BEHIND`, `KEEPS_UP`). Pure.
 */
export interface RateSaid {
  /** The large figure: "11 of 13", or "22 a day" of a run that falls behind. */
  figure: string
  /** The small words beside it: "sent", or "(108 of 704 sent)". */
  beside: string
  /** The difference from today: of a run that falls behind alone, and where today's rate is given. */
  change: Change | null
  /** What stands where the difference would: "it kept up with what was sent", or the verdict's own sentence. */
  note: string | null
  /** How the load's line under "What this rests on" ends. */
  ending: string
}

const KEPT_UP = 'it kept up with what was sent'
const KEPT_UP_ENDING = 'The factory kept up; it was not asked for more.'
const BEHIND_ENDING = 'More was sent than it finished: this is what the factory can do.'

/** The row of a run whose work keeps arriving. `verdict`: the run's verdict, its kind and its own sentence. */
export function rateSaid(after: After, verdict: { kind: string; say: string }, today: number | null): RateSaid {
  const sent = `${formatCount(after.done)} of ${formatCount(after.started)}`
  if (BEHIND.has(verdict.kind)) {
    const change = today === null ? null : changeWords('perDay', today, after.done / after.days)
    return { figure: aDay(after.done, after.days), beside: `(${sent} sent)`, change, note: null, ending: BEHIND_ENDING }
  }
  const keptUp = KEEPS_UP.has(verdict.kind)
  return { figure: sent, beside: 'sent', change: null, note: keptUp ? KEPT_UP : verdict.say, ending: keptUp ? KEPT_UP_ENDING : '' }
}
