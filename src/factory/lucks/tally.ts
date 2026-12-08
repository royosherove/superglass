import type { RunTotals, Scenario } from '../../model/types'
import { THRESHOLDS } from '../findings'
import type { LuckCheck, LuckGroup, LuckGroupId, LuckPair, LuckRange, LuckRangeId, LuckStanding, LuckSummary, LuckTally, PairRow } from './types'

/**
 * The count of many lucks (the owner's feature "lucks"): the verdicts in groups, each expectation, the least
 * and the most of each row's number, the one order of lucks from the worst to the best, and a digest of what
 * the lucks came to. Pure.
 */

/** The groups from the worst standing to the best. */
export const LUCK_GROUPS: readonly LuckGroupId[] = ['cannotSay', 'stalled', 'nothingFinished', 'mostFails', 'fallsBehind', 'timeUp', 'nothingArrives', 'tooShort', 'other', 'someFails', 'keepsUp', 'allDone']

/** The two groups whose first words name a shape. */
const NAMES_A_SHAPE: ReadonlySet<LuckGroupId> = new Set<LuckGroupId>(['fallsBehind', 'stalled'])

/**
 * The group a luck is counted in; null for a run in which nothing takes part, which is no luck's doing and is
 * not counted at all. The table is not exhaustive over the verdict's kinds: a kind it does not name is counted
 * as "ends another way", never thrown, so that a kind added to the verdict compiles and counts.
 */
export function groupOf(summary: LuckSummary): LuckGroupId | null {
  const { kind, tone } = summary.verdict
  if (kind === 'nothingTakesPart') return null
  if (summary.stopped === 'tooBig') return 'cannotSay'
  switch (kind) {
    case 'stalled':
    case 'nothingFinished':
    case 'mostFails':
    case 'fallsBehind':
    case 'timeUp':
    case 'nothingArrives':
    case 'tooShort':
      return kind
    case 'allDone':
      return tone === 'good' ? 'allDone' : 'someFails'
    case 'keepsUp':
    case 'littleToSpare':
      return 'keepsUp'
    default:
      return 'other'
  }
}

/** How many expectations a luck meets. */
function metBy(summary: LuckSummary): number {
  let met = 0
  for (const check of summary.checks) if (check.passed === true) met++
  return met
}

/** The slow lead time of a luck; with nothing done, longer than any. */
function slowOf(summary: LuckSummary): number {
  return summary.totals.leadTime?.slow ?? Infinity
}

/**
 * The one order of lucks, for the whole product. Negative: `a` is the worse of the two. By the group's standing;
 * then more expectations met; then, by the group: where everything is done, the shorter run and then the
 * shorter slow lead time; where it keeps up, the shorter slow lead time; in every other group, more Done; then
 * the lower number.
 */
export function worseFirst(a: LuckSummary, b: LuckSummary): number {
  const groupA = groupOf(a)
  const groupB = groupOf(b)
  const standingA = groupA === null ? -1 : LUCK_GROUPS.indexOf(groupA)
  const standingB = groupB === null ? -1 : LUCK_GROUPS.indexOf(groupB)
  if (standingA !== standingB) return standingA - standingB
  const metA = metBy(a)
  const metB = metBy(b)
  if (metA !== metB) return metA - metB
  if (groupA === 'allDone') {
    if (a.ended !== b.ended) return a.ended > b.ended ? -1 : 1
    const slowA = slowOf(a)
    const slowB = slowOf(b)
    if (slowA !== slowB) return slowA > slowB ? -1 : 1
  } else if (groupA === 'keepsUp') {
    const slowA = slowOf(a)
    const slowB = slowOf(b)
    if (slowA !== slowB) return slowA > slowB ? -1 : 1
  } else if (a.totals.done !== b.totals.done) {
    return a.totals.done - b.totals.done
  }
  return b.seed - a.seed
}

const RANGES: Record<LuckRangeId, (summary: LuckSummary) => number | null> = {
  ended: (summary) => summary.ended,
  started: (summary) => summary.totals.started,
  done: (summary) => summary.totals.done,
  failed: (summary) => summary.totals.failed,
  open: (summary) => summary.totals.open,
  leadTypical: (summary) => summary.totals.leadTime?.typical ?? null,
  leadSlow: (summary) => summary.totals.leadTime?.slow ?? null,
  peopleTime: (summary) => summary.totals.peopleTime,
  costPerDone: (summary) => summary.totals.costPerDone,
  cost: (summary) => summary.totals.cost,
  tokens: (summary) => summary.totals.tokens,
  escaped: (summary) => summary.totals.escaped,
}

/** The least, the most and the middle of some numbers; null for none. The middle is the twentieth of forty. */
function rangeOf(values: number[]): LuckRange | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return { least: sorted[0], most: sorted[sorted.length - 1], middle: sorted[Math.ceil(sorted.length / 2) - 1], count: sorted.length }
}

/**
 * The count of these lucks of one load. `scenario`: the scenario they were worked out for, whose expectations
 * are counted in its order. A luck in which nothing takes part is not counted.
 */
export function tallyOf(summaries: readonly LuckSummary[], scenario: Pick<Scenario, 'expects'>): LuckTally {
  const counted = summaries.filter((summary) => groupOf(summary) !== null).sort((a, b) => a.seed - b.seed)
  const byId = new Map<LuckGroupId, LuckGroup>()
  for (const summary of counted) {
    const id = groupOf(summary) as LuckGroupId
    let group = byId.get(id)
    if (!group) {
      group = { id, seeds: [], shapes: [], little: 0 }
      byId.set(id, group)
    }
    group.seeds.push(summary.seed)
    if (summary.verdict.kind === 'littleToSpare') group.little++
    const at = summary.verdict.at
    if (NAMES_A_SHAPE.has(id) && at !== null) {
      const shape = group.shapes.find((one) => one.at === at)
      if (shape) shape.seeds.push(summary.seed)
      else group.shapes.push({ at, seeds: [summary.seed] })
    }
  }
  const groups = LUCK_GROUPS.flatMap((id) => {
    const group = byId.get(id)
    if (!group) return []
    // The most common shape first; of two alike, the one a lower luck names (the sort is stable).
    group.shapes.sort((a, b) => b.seeds.length - a.seeds.length)
    return [group]
  })
  const checks: LuckCheck[] = scenario.expects.map((_, index) => {
    const check: LuckCheck = { met: [], notMet: [], unknown: [] }
    for (const summary of counted) {
      const passed = summary.checks[index]?.passed ?? null
      if (passed === true) check.met.push(summary.seed)
      else if (passed === false) check.notMet.push(summary.seed)
      else check.unknown.push(summary.seed)
    }
    return check
  })
  const ranges = {} as Record<LuckRangeId, LuckRange | null>
  for (const id of Object.keys(RANGES) as LuckRangeId[]) {
    const values: number[] = []
    for (const summary of counted) {
      const value = RANGES[id](summary)
      if (value !== null && Number.isFinite(value)) values.push(value)
    }
    ranges[id] = rangeOf(values)
  }
  const first = counted.length > 0 ? JSON.stringify(counted[0].totals) : ''
  return {
    of: counted.length,
    first: counted.length > 0 ? counted[0].seed : 0,
    last: counted.length > 0 ? counted[counted.length - 1].seed : 0,
    same: counted.every((summary) => JSON.stringify(summary.totals) === first),
    groups,
    checks,
    ranges,
    order: [...counted].sort(worseFirst).map((summary) => summary.seed),
    summaries: counted,
  }
}

/** What one luck of a tally came to; undefined when it is not one of those counted. */
export function luckOf(tally: LuckTally, seed: number): LuckSummary | undefined {
  return tally.summaries.find((summary) => summary.seed === seed)
}

/** The worst luck of a tally, the typical one (the twentieth of forty from the worst) and the best; null where nothing is counted. */
export function worstOf(tally: LuckTally): number | null {
  return tally.order.length > 0 ? tally.order[0] : null
}

export function typicalOf(tally: LuckTally): number | null {
  return tally.order.length > 0 ? tally.order[Math.ceil(tally.order.length / 2) - 1] : null
}

export function bestOf(tally: LuckTally): number | null {
  return tally.order.length > 0 ? tally.order[tally.order.length - 1] : null
}

/** Where a luck stands among those counted: the worst, the typical one, the best, better than so many, or not one of them. */
export function standingOf(tally: LuckTally, seed: number): LuckStanding {
  const at = tally.order.indexOf(seed)
  if (at < 0) return { place: 'none' }
  if (at === 0) return { place: 'worst' }
  if (at === tally.order.length - 1) return { place: 'best' }
  if (at === Math.ceil(tally.order.length / 2) - 1) return { place: 'typical' }
  return { place: 'betterThan', n: at }
}

/** The group most lucks are in; of two alike, the worse. Null where nothing is counted. */
export function mostCommon(tally: LuckTally): LuckGroup | null {
  let most: LuckGroup | null = null
  // `tally.groups` stands from the worst to the best: the first of two alike is the worse.
  for (const group of tally.groups) if (most === null || group.seeds.length > most.seeds.length) most = group
  return most
}

/* ------------------------------------------------- a what-if beside "No what-if" */

/**
 * Two lead times, and two costs for each one done, are the same within this share of the larger: the bound of
 * the sentence that stands above the pair on the card (`whatChanged` of Simulate, its `SAME_LEAD`).
 * Whoever moves one moves both.
 */
export const PAIR_SAME = 0.05

type Way = 'more' | 'less' | 'same' | 'unknown'

/** True when two numbers are further apart than a share of the larger. */
function apart(a: number, b: number, by: number): boolean {
  return a !== b && Math.abs(a - b) > by * Math.max(Math.abs(a), Math.abs(b))
}

const escapedOf = (totals: RunTotals): number => (Number.isFinite(totals.escaped) ? totals.escaped : 0)

/** How much of what gets done is flawed: the count differs by more than one, and the share of Done says which way. */
function flawedWay(now: RunTotals, was: RunTotals): Way {
  const a = escapedOf(now)
  const b = escapedOf(was)
  if (Math.abs(a - b) <= 1) return 'same'
  const shareNow = now.done > 0 ? a / now.done : 0
  const shareWas = was.done > 0 ? b / was.done : 0
  return shareNow > shareWas ? 'more' : shareNow < shareWas ? 'less' : 'same'
}

function doneWay(now: RunTotals, was: RunTotals, differs: number): Way {
  return !apart(now.done, was.done, differs) ? 'same' : now.done > was.done ? 'more' : 'less'
}

function costWay(now: RunTotals, was: RunTotals): Way {
  const a = now.costPerDone
  const b = was.costPerDone
  if (a === null || b === null) return a === b ? 'same' : 'unknown'
  return !apart(a, b, PAIR_SAME) ? 'same' : a > b ? 'more' : 'less'
}

/** The same when the typical times AND the slow ones are the same; else by the typical time where that differs, else by the slow one. */
function leadWay(now: RunTotals, was: RunTotals): Way {
  const a = now.leadTime
  const b = was.leadTime
  if (a === null || b === null) return a === b ? 'same' : 'unknown'
  if (apart(a.typical, b.typical, PAIR_SAME)) return a.typical > b.typical ? 'more' : 'less'
  if (apart(a.slow, b.slow, PAIR_SAME)) return a.slow > b.slow ? 'more' : 'less'
  return 'same'
}

/**
 * A what-if beside "No what-if": `tally` is the count with the what-if, `without` the count with none over the
 * same lucks. It is the forty runs' form of the sentence the card says of the one luck (`whatChanged`), and
 * counts by that sentence's own bounds, luck by luck. The first that holds:
 *
 * 1. `ground`: the what-if sends more work (on over half of the lucks more started, by over `differs`), or the
 *    most common verdict or its count is another;
 * 2. `same`: on no luck does any of the four numbers below differ;
 * 3. `flawed`: more of what gets done is flawed, on over half of the lucks;
 * 4. `done`: the run with no what-if falls behind or fails on over half of the lucks, and Done differs on one or more;
 * 5. `cost`: the lead time is the same on over half of the lucks and the cost for each one done differs on over half;
 * 6. `leadTime`.
 *
 * `differs`: the share by which two counts differ (`THRESHOLDS.differs` of the findings when not said). Null
 * where the two counts have no luck in common.
 */
export function pairOf(tally: LuckTally, without: LuckTally, differs: number = THRESHOLDS.differs): LuckPair | null {
  const lucks: Array<{ seed: number; now: LuckSummary; was: LuckSummary }> = []
  for (const now of tally.summaries) {
    const was = luckOf(without, now.seed)
    if (was) lucks.push({ seed: now.seed, now, was })
  }
  const of = lucks.length
  if (of === 0) return null
  const none: LuckPair = { of, row: 'ground', more: [], less: [], same: [], unknown: [] }
  const sendsMore = lucks.filter(({ now, was }) => now.totals.started > was.totals.started && apart(now.totals.started, was.totals.started, differs)).length
  const first = mostCommon(tally)
  const firstWithout = mostCommon(without)
  if (sendsMore * 2 > of || first?.id !== firstWithout?.id || first?.seeds.length !== firstWithout?.seeds.length) return none

  const ways = (way: (now: RunTotals, was: RunTotals) => Way, row: PairRow): LuckPair => {
    const pair: LuckPair = { of, row, more: [], less: [], same: [], unknown: [] }
    for (const { seed, now, was } of lucks) pair[way(now.totals, was.totals)].push(seed)
    return pair
  }
  const flawed = ways(flawedWay, 'flawed')
  const done = ways((now, was) => doneWay(now, was, differs), 'done')
  const cost = ways(costWay, 'cost')
  const lead = ways(leadWay, 'leadTime')
  if ([flawed, done, cost, lead].every((pair) => pair.same.length === of)) return { ...lead, row: 'same' }
  if (flawed.more.length * 2 > of) return flawed
  const behind = lucks.filter(({ was }) => {
    const group = groupOf(was)
    return group !== 'allDone' && group !== 'keepsUp'
  }).length
  if (behind * 2 > of && done.same.length < of) return done
  if (lead.same.length * 2 > of && (cost.more.length + cost.less.length) * 2 > of) return cost
  return lead
}

/** FNV-1a over a text, from one of two starting values: two of them make a digest of sixteen hex digits. */
function hash(text: string, start: number): string {
  let h = start >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** How many digits of a number a digest keeps: two browsers may differ in the last digit of a time (`Math.exp`, `Math.log`), and a digest must not. */
const DIGEST_DIGITS = 10

/**
 * A digest of what each luck CAME TO, in the order of the seeds: the seed, `stopped`, `ended`, the verdict's
 * kind and shape, the totals, each expectation's value and answer. Never of the summaries' ids: an id is a hash
 * of the request, and the page and the server give one run two ids. Every number is read to ten digits: the
 * same luck worked out in Node and in Chromium differs in the last digit of a time on a few lucks of forty
 * (seen on the reference's mail day), and the digest of the two must be one.
 */
export function tallyDigest(tally: Pick<LuckTally, 'summaries'> | readonly LuckSummary[]): string {
  const summaries = 'summaries' in tally ? tally.summaries : tally
  const text = JSON.stringify(
    [...summaries]
      .sort((a, b) => a.seed - b.seed)
      .map((summary) => [summary.seed, summary.stopped, summary.ended, summary.verdict.kind, summary.verdict.at, summary.totals, summary.checks.map((check) => [check.value, check.passed])]),
    (_key, value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Number(value.toPrecision(DIGEST_DIGITS)) : value),
  )
  return `${hash(text, 0x811c9dc5)}${hash(text, 0x01234567)}`
}
