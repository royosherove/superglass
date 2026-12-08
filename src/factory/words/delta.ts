import type { MeasureId, RunTotals, StationId } from '../../model/types'
import { compareTotals, MEASURES } from '../engine'
import type { CaseSummary } from '../engine'
import { formatCount, formatMoney, formatSpan, formatTokens } from './format'
import { formatShare } from './names'

/**
 * A difference in words (docs/design/ai-factory-spec.md, 5.4): how far apart two runs are on one measure, and
 * what an edit did in one sentence. Pure: no React, no stores.
 */

/**
 * A value of a measure as it is said, by the measure's unit (`MEASURES`): a time ("2.1 days"), a sum of money
 * ("$31.52"), tokens ("107,000 tokens"), a share ("83%") or a count ("1,250").
 */
export function formatMeasure(measure: MeasureId, value: number): string {
  const unit = MEASURES[measure].unit
  return unit === 'time' ? formatSpan(value) : unit === 'money' ? formatMoney(value) : unit === 'tokens' ? formatTokens(value) : unit === 'share' ? formatShare(value) : formatCount(value)
}

/**
 * The difference of a measure between two runs, `b` against `a`: "+2.6 days", "−$31.50", and whether `b` is the
 * better of the two (null: the same, or one of them cannot be said).
 */
export function formatDelta(measure: MeasureId, a: number | null, b: number | null): { text: string; better: boolean | null } {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b) || a === b) return { text: '', better: null }
  return { text: `${b > a ? '+' : '−'}${formatMeasure(measure, Math.abs(b - a))}`, better: MEASURES[measure].better === 'more' ? b > a : b < a }
}

/** Two numbers differ when they are further apart than this share of the larger (10.5, `THRESHOLDS.differs`). */
const DIFFERS = 0.01

/** How many measures one sentence says at most: the one that changed most, and two more. */
const SAYS_AT_MOST = 3

/** The measures that say one thing twice: when one of a pair is said, the other is left out. */
const SAME_THING: ReadonlyArray<readonly [MeasureId, MeasureId]> = [
  ['leadTime', 'leadTimeSlow'],
  ['cost', 'costPerDone'],
  ['done', 'doneShare'],
]

/** What the strip's headline is made of (2.5): how the work ended, how long it took, what it cost. Said before the other measures. */
const OF_THE_HEADLINE: readonly MeasureId[] = ['done', 'failed', 'dropped', 'open', 'leadTime', 'cost', 'costPerDone']

/** How a measure is said beside what it was: counts of work as "19 done, was 18", the others by name: "Lead time 2.1 days, was 3.5 days". */
function clause(measure: MeasureId, now: string, was: string): string {
  switch (measure) {
    case 'done':
      return `${now} done, was ${was}`
    case 'failed':
      return `${now} failed, was ${was}`
    case 'dropped':
      return `${now} dropped, was ${was}`
    case 'open':
      return `${now} still open, was ${was}`
    case 'escaped':
      return `${now} escaped, was ${was}`
    case 'tokens':
      return `${now}, was ${was}`
    default:
      return `${MEASURES[measure].name} ${now}, was ${was}`
  }
}

/** The shape where most failed work ended before and none ends now, by name, and how many ended there; null when there is none. */
function noLongerEndsAt(where: { before: readonly CaseSummary[]; after: readonly CaseSummary[]; names: Record<StationId, string> }): { name: string; was: number } | null {
  const count = (cases: readonly CaseSummary[]): Map<StationId, number> => {
    const ended = new Map<StationId, number>()
    for (const one of cases) if (one.fate === 'failed') ended.set(one.at, (ended.get(one.at) ?? 0) + 1)
    return ended
  }
  const after = count(where.after)
  let found: { at: StationId; was: number } | null = null
  for (const [at, was] of count(where.before)) if (!after.has(at) && (found === null || was > found.was)) found = { at, was }
  if (found === null) return null
  const outer = found.at.includes('/') ? found.at.slice(0, found.at.indexOf('/')) : found.at
  const name = (where.names[found.at] ?? where.names[outer] ?? '').trim()
  return name === '' ? null : { name, was: found.was }
}

/**
 * What an edit did, in one line that begins "After your change: " (5.4): the measure that changed most, then at
 * most two more, each beside what it was ("19 done, was 18"). The two more are taken first from what the strip's
 * headline is made of (how the work ended, the lead time, the cost), then from the other measures, each by how
 * much it changed. A measure counts when the two runs are more than 1% apart on it and say it differently; of
 * two measures that say one thing (the two lead times, the two costs, done and its share) only one is said.
 *
 * `where`: the pieces of work of both runs and what the shapes are called. With it, fewer failed is said of the
 * shape where failed work ended and no longer does: "nothing ends at CI pipeline any more, was 7", which totals
 * cannot name.
 *
 * Null when no measure changed by more than 1%.
 */
export function describeDifference(
  before: RunTotals,
  after: RunTotals,
  where?: { before: readonly CaseSummary[]; after: readonly CaseSummary[]; names: Record<StationId, string> },
): string | null {
  const changed: Array<{ measure: MeasureId; moved: number; now: string; was: string }> = []
  for (const row of compareTotals(before, after)) {
    const { a, b } = row
    if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) continue
    const larger = Math.max(Math.abs(a), Math.abs(b))
    if (!(larger > 0)) continue
    const moved = Math.abs(b - a) / larger
    if (!(moved > DIFFERS)) continue
    const now = formatMeasure(row.measure, b)
    const was = formatMeasure(row.measure, a)
    if (now !== was) changed.push({ measure: row.measure, moved, now, was })
  }
  if (changed.length === 0) return null
  // The one that changed most first; of two that changed alike, the one the table of measures lists first.
  const order = Object.keys(MEASURES)
  changed.sort((x, y) => y.moved - x.moved || order.indexOf(x.measure) - order.indexOf(y.measure))
  // Then two more at most: first of what the headline is made of, then of the rest, each by how much it changed.
  const rest = changed.slice(1)
  const more = [...rest.filter((one) => OF_THE_HEADLINE.includes(one.measure)), ...rest.filter((one) => !OF_THE_HEADLINE.includes(one.measure))]
  const chosen: typeof changed = []
  for (const one of [changed[0], ...more]) {
    if (chosen.length >= SAYS_AT_MOST) break
    const twice = SAME_THING.some((pair) => pair.includes(one.measure) && chosen.some((other) => other.measure !== one.measure && pair.includes(other.measure)))
    if (!twice) chosen.push(one)
  }
  const gone = where && after.failed < before.failed ? noLongerEndsAt(where) : null
  const sentences = chosen.map((one) => (one.measure === 'failed' && gone ? `Nothing ends at ${gone.name} any more, was ${formatCount(gone.was)}` : clause(one.measure, one.now, one.was)))
  // After the colon the line goes on in a small letter; what follows are sentences of their own.
  const first = sentences[0]
  sentences[0] = /^[A-Z][a-z’' ]/.test(first) ? first.charAt(0).toLowerCase() + first.slice(1) : first
  return `After your change: ${sentences.length === 1 ? sentences[0] : `${sentences.join('. ')}.`}`
}
