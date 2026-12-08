import type { Scenario, StationId } from '../../model/types'
import type { FactoryGraph } from '../engine'
import { sayExpectation } from '../findings'
import { shapeName } from '../simulate'
import { formatCount, formatMoney, formatSpan, luckNumbers, lucksCount, lucksNamed, lucksOf, runNamed, spanRange } from '../words'
import { bestOf, groupOf, luckOf, mostCommon, standingOf, typicalOf, worstOf } from './tally'
import { LUCKS } from './types'
import type { LuckGroup, LuckGroupId, LuckPair, LuckSummary, LuckTally, LucksWhy, PairRow } from './types'

/**
 * What is said of a count of lucks (the owner's feature "lucks"): one writer for each sentence, every number
 * and name through `src/factory/words`. A count is a count with its noun: never a share, never "37/40", never
 * "always" or "never". Pure.
 */

/** How a shape is named in a sentence. */
export type Namer = (id: StationId) => string

/**
 * The namer every count is said with: the verdict's own (`shapeName(graph, id)` of Simulate's face), so that a
 * shape reads in the count as it reads in the verdict above it ("Coding agent, inside: Tool call").
 */
export function namerOf(graph: FactoryGraph): Namer {
  return (id) => shapeName(graph, id)
}

/** A group's words in a clause. */
const WORDS: Record<LuckGroupId, string> = {
  cannotSay: 'cannot be said',
  stalled: 'stops moving',
  nothingFinished: 'nothing finishes',
  mostFails: 'most of the work fails',
  fallsBehind: 'falls behind',
  timeUp: 'not done in time',
  nothingArrives: 'nothing arrives',
  tooShort: 'is too short to tell',
  other: 'ends another way',
  someFails: 'some of the work fails',
  keepsUp: 'keeps up',
  allDone: 'everything is done',
}

/** The groups a sentence says by themselves; what is left is said in one clause, "ends another way on {n}". */
const MOST_CLAUSES = 3
/** A clause names its lucks where it is not the first and has this many or fewer. */
const NAMED = 3

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The groups in the order a sentence says them: the most common first; of two alike, the worse. */
function saidOrder(tally: LuckTally): LuckGroup[] {
  // `tally.groups` stands from the worst to the best, and the sort is stable.
  return [...tally.groups].sort((a, b) => b.seeds.length - a.seeds.length)
}

/** The one shape every luck of a group names; null where they name several, or none. */
function oneShape(group: LuckGroup): StationId | null {
  return group.shapes.length === 1 && group.shapes[0].seeds.length === group.seeds.length ? group.shapes[0].at : null
}

/** A group's words, with the shape where every one of its lucks names the same: "falls behind at Inbox", "keeps up with little to spare". */
function groupWords(group: LuckGroup, name: Namer): string {
  if (group.id === 'keepsUp') return group.little * 2 > group.seeds.length ? 'keeps up with little to spare' : WORDS.keepsUp
  const at = oneShape(group)
  return at === null ? WORDS[group.id] : `${WORDS[group.id]} at ${name(at)}`
}

/** "most often at Inbox, 6 of 9": where a group's lucks name several shapes and one of them over half the time. */
function mostOften(group: LuckGroup, name: Namer): string | null {
  const top = group.shapes[0]
  if (!top || oneShape(group) !== null || top.seeds.length * 2 <= group.seeds.length) return null
  return `most often at ${name(top.at)}, ${formatCount(top.seeds.length)} of ${formatCount(group.seeds.length)}`
}

/**
 * One clause: the group's words, "on", its count, and in brackets what applies, parted by "; ": the shape that
 * has over half; its lucks, where the group is not the first and has three or fewer; and "run 6 among them"
 * where the luck on the stage is of that group and its lucks are not listed.
 */
function clause(group: LuckGroup, tally: LuckTally, name: Namer, first: boolean, stage: number | null, most: number = NAMED): string {
  const notes: string[] = []
  const often = mostOften(group, name)
  if (often !== null) notes.push(often)
  if (!first && group.seeds.length <= most) notes.push(lucksNamed(group.seeds))
  else if (!first && stage !== null && group.seeds.includes(stage)) notes.push(`run ${stage} among them`)
  return `${groupWords(group, name)} on ${lucksCount(group.seeds.length, tally.of)}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}`
}

/** True where everything is done on every luck and the shortest run and the longest read differently: the sentence then says how long it takes. */
function saysLength(tally: LuckTally): boolean {
  const ended = tally.ranges.ended
  return tally.groups.length === 1 && tally.groups[0].id === 'allDone' && ended !== null && formatSpan(ended.least) !== formatSpan(ended.most)
}

/** "it takes 3.1 to 7.1 days; 4.1 days is typical": the typical length is the length of the typical luck, the twentieth of forty from the worst. */
function lengthWords(tally: LuckTally): string {
  const ended = tally.ranges.ended
  const typical = typicalOf(tally)
  const middle = typical === null ? undefined : luckOf(tally, typical)
  return `it takes ${ended === null ? '–' : spanRange(ended.least, ended.most)}; ${formatSpan(middle?.ended ?? NaN)} is typical`
}

/** What a count says in clauses, the most common group first; a fourth group and those after it are one clause, "ends another way on 2". */
function clauses(tally: LuckTally, name: Namer, stage: number | null, most: number = NAMED): string[] {
  const said = saidOrder(tally)
  const parts = said.slice(0, MOST_CLAUSES).map((group, index) => clause(group, tally, name, index === 0, stage, most))
  const rest = said.slice(MOST_CLAUSES).reduce((sum, group) => sum + group.seeds.length, 0)
  if (rest > 0) parts.push(`${WORDS.other} on ${lucksCount(rest, tally.of)}`)
  return parts
}

/**
 * The sentence after the verdict: "Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4,
 * 15, 20)." Null where nothing is counted and where every luck gives the same totals. `stage`: the luck on the
 * stage; one that is not among those counted ends the sentence "; run 41 is not one of them."
 */
export function sayLucks(tally: LuckTally, name: Namer, stage: number | null = null): string | null {
  if (tally.of === 0 || tally.same) return null
  const body = saysLength(tally) ? lengthWords(tally) : clauses(tally, name, stage).join(', ')
  const outside = stage !== null && !tally.summaries.some((summary) => summary.seed === stage)
  return `Over ${formatCount(tally.of)} runs: ${body}${outside ? `; run ${stage} is not one of them` : ''}.`
}

/** While the lucks are worked out and nothing was said before: "12 of 40 runs worked out". No count of anything yet. */
export function sayFilling(done: number, of: number = LUCKS): string {
  return `${formatCount(done)} of ${formatCount(of)} runs worked out`
}

/** One muted line where luck plays a part and no count is made. */
export function sayWhyNot(why: LucksWhy, of: number = LUCKS): string {
  const because = why === 'fault' ? 'a fault was dropped in by hand' : why === 'alone' ? 'this is the diagram inside, run by itself' : 'this run could not be worked out again as it stands'
  return `Not counted over ${formatCount(of)} runs: ${because}.`
}

/**
 * Under an expectation: on how many lucks it is met. "Met on all 40 runs." · "Met on 38 of 40 runs (not on
 * 19, 32)." (three lucks or fewer are named) · "Met on none of 40 runs." · "Met on 31 of 40 runs; cannot be
 * said on 2." With `without`, the count of "No what-if" over the same lucks: "Met on all 40 runs; with no
 * what-if on 38." Null where every luck gives the same totals, and for an expectation the tally does not have.
 */
export function sayMet(tally: LuckTally, index: number, without: LuckTally | null = null): string | null {
  const check = tally.checks[index]
  if (!check || tally.of === 0 || tally.same) return null
  let text = `Met on ${lucksOf(check.met.length, tally.of)}`
  if (check.met.length > 0 && check.notMet.length > 0 && check.notMet.length <= NAMED) text += ` (not on ${luckNumbers(check.notMet)})`
  if (check.unknown.length > 0) text += `; cannot be said on ${lucksCount(check.unknown.length, tally.of)}`
  const other = without?.checks[index]
  if (without && other && without.of > 0) text += `; with no what-if on ${lucksCount(other.met.length, without.of)}`
  return `${text}.`
}

/** The tooltip of `sayMixed`: where to read which expectation it is. */
export const MIXED_TIP = 'In the Simulate tab, under Expect'

/**
 * On the card, where it would otherwise be silent: an expectation that is met on some of the lucks and not on
 * all. "One expectation is met on 38 of 40 runs." For several, "2 expectations are met on some of the 40
 * runs, not on all." Null where there is none.
 */
export function sayMixed(tally: LuckTally): string | null {
  if (tally.of === 0 || tally.same) return null
  const mixed = tally.checks.filter((check) => check.met.length > 0 && check.met.length < tally.of)
  if (mixed.length === 0) return null
  if (mixed.length === 1) return `One expectation is met on ${lucksOf(mixed[0].met.length, tally.of)}.`
  return `${formatCount(mixed.length)} expectations are met on some of the ${formatCount(tally.of)} runs, not on all.`
}

/**
 * `sayMixed` as the card's form has it. On the unfolded card it is said as it is. In
 * the short form it gives way where the verdict above the count has a second sentence: with the verdict's two
 * lines, the count and this line, the short card would leave the legend beside it its title alone (1280 x 720),
 * and the legend keeps its sentence. The count's own sentence stays in both forms, and the Simulate tab says
 * each expectation under "What this scenario should reach". `stage`: the luck whose verdict stands on the card; a luck that is not one
 * of those counted has no summary here and is read as having a second sentence.
 */
export function sayMixedOnCard(tally: LuckTally, short: boolean, stage: number | null): string | null {
  if (short) {
    const own = stage === null ? undefined : luckOf(tally, stage)
    if (!own || own.verdict.more) return null
  }
  return sayMixed(tally)
}

/** "Forty runs are a sample: another forty can give a count a few apart." */
export function saySample(): string {
  return 'Forty runs are a sample: another forty can give a count a few apart.'
}

/**
 * The tooltip of the count, a line each: what was done, then the lucks of every group but the first, ten of
 * each at most ("Falls behind at Inbox: runs 4, 15, 20.").
 */
export function sayLucksTip(tally: LuckTally, name: Namer): string[] {
  const lines = [`The same scenario worked out ${formatCount(tally.of)} times, each with different chances (runs ${tally.first} to ${tally.last}). A sample: another forty can give a count a few apart.`]
  for (const group of saidOrder(tally).slice(1)) lines.push(`${upperFirst(groupWords(group, name))}: ${lucksNamed(group.seeds, 10)}.`)
  return lines
}

/**
 * Where chance plays no part, nothing is counted: after "No runs were counted.", to the letter what the command
 * `run.again` says there, which reads these two (`noLuckBecause` of src/commands/defs/factory.ts). One piece of
 * work goes the main way (4.3); a tour (2.3) has no lead, so no piece of work is there for chance to play a part
 * with. Each is read whole on a greyed row of the list of commands, beside the longest of the five titles that
 * say it (src/commands/defs/rowsAndPlacing.test.ts): the tour's, which also said that nothing travels, was cut there.
 */
export const NO_LUCK = 'One piece of work goes the main way: chance plays no part'
export const NO_LUCK_IN_A_TOUR = 'This scenario is a tour: chance plays no part'

export function sayNoLuck(tour: boolean = false): string {
  return `No runs were counted. ${tour ? NO_LUCK_IN_A_TOUR : NO_LUCK}.`
}

/* ------------------------------------------------------- one luck among the forty */

/** The number that placed a luck in its group, in words: "by how long the run takes (3.3 days)". */
function placedBy(summary: LuckSummary): string {
  const group = groupOf(summary)
  if (group === 'allDone') return `by how long the run takes (${formatSpan(summary.ended)})`
  if (group === 'keepsUp') return `by the slow lead time (${summary.totals.leadTime ? formatSpan(summary.totals.leadTime.slow) : 'nothing was done'})`
  return `by how much gets done (${formatCount(summary.totals.done)} of ${formatCount(summary.totals.started)} done)`
}

/** A luck's place among those counted: "better than 30 of the 40 runs, by how long the run takes (3.3 days)". `noun`: with "runs" after the count. */
function placeWords(tally: LuckTally, seed: number, noun: boolean): string {
  const standing = standingOf(tally, seed)
  const all = `the ${formatCount(tally.of)}${noun ? ' runs' : ''}`
  const summary = luckOf(tally, seed)
  if (standing.place === 'none' || !summary) return `not one of ${all}${noun ? '' : ' runs'} counted (${tally.first} to ${tally.last})`
  const by = placedBy(summary)
  if (standing.place === 'betterThan') return `better than ${formatCount(standing.n)} of ${all}, ${by}`
  return `the ${standing.place === 'typical' ? 'typical one' : standing.place} of ${all}, ${by}`
}

/**
 * The place of one luck: "Run 1: better than 30 of the 40 runs, by how long the run takes (3.3 days)." ·
 * "Run 19: the worst of the 40 runs, by how long the run takes (7.1 days)." · "Run 41: not one of the 40
 * runs counted (1 to 40)."
 */
export function sayStanding(tally: LuckTally, seed: number): string {
  return `${runNamed(seed)}: ${placeWords(tally, seed, true)}.`
}

/**
 * The luck on the stage as the button at the end of the count names it, which opens the lucks to choose from:
 * "Run 1 of 40" where it is one of those counted and they are numbered from 1, so that "of 40"
 * is true of its number; else its name alone, "Run 41".
 */
export function sayRunOfThose(tally: LuckTally, seed: number): string {
  const counted = tally.first === 1 && luckOf(tally, seed) !== undefined
  return counted ? `${runNamed(seed)} of ${formatCount(tally.of)}` : runNamed(seed)
}

/** What one luck came to, as a row of a list: "all 40 done in 7.1 days" · "falls behind at Inbox, 1 of 36 done" · "keeps up, 3 of 31 done". */
export function sayCameTo(summary: LuckSummary, name: Namer): string {
  const group = groupOf(summary)
  if (group === null) return 'nothing takes part'
  if (group === 'allDone') return `${summary.totals.done === 1 ? 'done' : `all ${formatCount(summary.totals.done)} done`} in ${formatSpan(summary.ended)}`
  const at = (group === 'fallsBehind' || group === 'stalled') && summary.verdict.at !== null ? ` at ${name(summary.verdict.at)}` : ''
  return `${WORDS[group]}${at}, ${formatCount(summary.totals.done)} of ${formatCount(summary.totals.started)} done`
}

/** Once, where the lucks are listed in order: by what. */
export function sayOrder(): string {
  return 'In order by the verdict, then by how many expectations are met, then by how long the run takes where everything is done, by the slow lead time where it keeps up, and by how much gets done where it falls behind or fails.'
}

/* ------------------------------------------------- a what-if beside "No what-if" */

/** The groups whose words have a subject of their own: after "With no what-if" the others are said of "it". */
const OWN_SUBJECT: ReadonlySet<LuckGroupId> = new Set<LuckGroupId>(['nothingFinished', 'mostFails', 'nothingArrives', 'someFails', 'allDone'])

/** A number of a pair in words: which way it went with the what-if, in a head and in a clause after it, and where it went neither way. */
const PAIR_WORDS: Record<Exclude<PairRow, 'ground' | 'same'>, { more: string; less: string; moreToo: string; lessToo: string; neither: string }> = {
  flawed: { more: 'More of what gets done is flawed than', less: 'Less of what gets done is flawed than', moreToo: 'more', lessToo: 'less', neither: 'As much of what gets done is flawed as' },
  done: { more: 'More gets done than', less: 'Less gets done than', moreToo: 'more', lessToo: 'less', neither: 'As much gets done as' },
  cost: { more: 'Dearer for each one done than', less: 'Cheaper for each one done than', moreToo: 'dearer', lessToo: 'cheaper', neither: 'The same cost for each one done as' },
  leadTime: { more: 'Longer lead time than', less: 'Shorter lead time than', moreToo: 'longer', lessToo: 'shorter', neither: 'The same lead time as' },
}

/**
 * A what-if beside "No what-if" over the same lucks, in one sentence (`pair`: `pairOf` of the two counts;
 * `without`: the count with no what-if). One named number, counted luck by luck, never "better":
 * "With no what-if it keeps up on 37 of 40 runs." · "The same as with no what-if on all 40 runs." · "More of
 * what gets done is flawed than with no what-if on 30 of 40 runs, the same on 10." · "Less gets done than with
 * no what-if on 37 of 40 runs, more on 2, the same on 1." · "Cheaper for each one done than with no what-if on
 * all 40 runs." · "Shorter lead time than with no what-if on all 40 runs." The way most lucks went is said
 * first; of two alike, the worse. Null where the count with no what-if has no luck.
 */
export function sayPair(pair: LuckPair, without: LuckTally, name: Namer): string | null {
  if (pair.row === 'ground') {
    const group = mostCommon(without)
    if (group === null) return null
    // "it keeps up", "it falls behind at Inbox", "it is not done in time"; "everything is done" has its own subject.
    const it = OWN_SUBJECT.has(group.id) ? '' : group.id === 'timeUp' ? 'it is ' : 'it '
    return `With no what-if ${it}${groupWords(group, name)} on ${lucksOf(group.seeds.length, without.of)}.`
  }
  if (pair.row === 'same') return `The same as with no what-if on ${lucksOf(pair.same.length, pair.of)}.`
  const words = PAIR_WORDS[pair.row]
  const unknown = pair.unknown.length > 0 ? `; cannot be said on ${formatCount(pair.unknown.length)}` : ''
  if (pair.more.length === 0 && pair.less.length === 0) return `${words.neither} with no what-if on ${lucksOf(pair.same.length, pair.of)}${unknown}.`
  // More done is the better way; more flawed work, a higher cost and a longer lead time are the worse.
  const worse = pair.row === 'done' ? 'less' : 'more'
  const first = pair.more.length === pair.less.length ? worse : pair.more.length > pair.less.length ? 'more' : 'less'
  const other = first === 'more' ? 'less' : 'more'
  let text = `${words[first]} with no what-if on ${lucksOf(pair[first].length, pair.of)}`
  if (pair[other].length > 0) text += `, ${words[`${other}Too`]} on ${formatCount(pair[other].length)}`
  if (pair.same.length > 0) text += `, the same on ${formatCount(pair.same.length)}`
  return `${text}${unknown}.`
}

/* --------------------------------------------------------- the spread of a row */

/** The rows of the card a spread is said of. Never People or Escaped. */
export type SpreadRow = 'done' | 'leadTime' | 'cost' | 'waitsMost'

/** The two ends of a spread are worth saying when they are over this share apart. */
const APART = 0.1

/** The number a formatted value reads, and what follows it: "1.1 h" is 1.1 and "h", "$1,250" is 1250 and "". */
function asRead(text: string): { value: number; unit: string } | null {
  const found = /^\$?([\d,]*\.?\d+)\s*(.*)$/.exec(text)
  return found ? { value: Number(found[1].replace(/,/g, '')), unit: found[2] === 'day' ? 'days' : found[2] } : null
}

/**
 * True when the two ends of a spread are over a tenth apart AS THEY READ: "1 h" and "1.1 h" are not (the times
 * behind them may be), "$1.03" and "$1.04" are not. Two ends said in two units are set apart by their numbers.
 */
function apart(least: number, most: number, say: (value: number) => string): boolean {
  const low = asRead(say(least))
  const high = asRead(say(most))
  const [a, b] = low && high && low.unit === high.unit ? [low.value, high.value] : [least, most]
  return Math.abs(b - a) > APART * Math.max(Math.abs(a), Math.abs(b))
}

/**
 * The spread of one row's number over the lucks, with its middle (the twentieth of the forty in that number's
 * own order): "60 to 100 done across 40 runs; 79 in the middle" · "1.7 to 3.2 days typical across 40 runs; 2.2
 * days in the middle" · "$0.40 to $1.21 each across 40 runs; $0.43 in the middle". For "Waits most", where
 * the shape differs between lucks: "At Inbox on 28 of 40 runs, at Lead agent on 12." (two shapes named, then
 * ", elsewhere on {n}"). Said only where it matters: null where the two ends read the same in the row's own
 * words or are not over a tenth apart, where every luck names the same shape, and where nothing is counted.
 */
export function saySpread(tally: LuckTally, row: SpreadRow, name: Namer): string | null {
  if (tally.of === 0 || tally.same) return null
  if (row === 'waitsMost') {
    const by = new Map<StationId, number>()
    for (const summary of tally.summaries) {
      // A luck on which no wait reached a minute names no shape: nothing waits there.
      if (summary.waits.some && summary.waits.at !== null) by.set(summary.waits.at, (by.get(summary.waits.at) ?? 0) + 1)
    }
    const shapes = [...by.entries()].sort((a, b) => b[1] - a[1])
    if (shapes.length < 2) return null
    const [first, second] = shapes
    const rest = tally.of - first[1] - second[1]
    return `At ${name(first[0])} on ${lucksOf(first[1], tally.of)}, at ${name(second[0])} on ${formatCount(second[1])}${rest > 0 ? `, elsewhere on ${formatCount(rest)}` : ''}.`
  }
  const range = row === 'done' ? tally.ranges.done : row === 'leadTime' ? tally.ranges.leadTypical : tally.ranges.costPerDone
  if (range === null) return null
  const say = row === 'done' ? formatCount : row === 'leadTime' ? formatSpan : formatMoney
  if (say(range.least) === say(range.most) || !apart(range.least, range.most, say)) return null
  const across = `across ${formatCount(tally.of)} runs; ${say(range.middle)} in the middle`
  if (row === 'done') return `${formatCount(range.least)} to ${formatCount(range.most)} done ${across}`
  if (row === 'leadTime') return `${spanRange(range.least, range.most)} typical ${across}`
  return `${formatMoney(range.least)} to ${formatMoney(range.most)} each ${across}`
}

/* ------------------------------------------------------------------- as text */

export interface LucksTextInput {
  tally: LuckTally
  /** The scenario the lucks were worked out for: its expectations are said in its order. */
  scenario: Pick<Scenario, 'expects'>
  graph: FactoryGraph
  /** How a shape is named; the verdict's own namer of `graph` when not said. */
  name?: Namer
  /** The luck of the run the text is of ("the one above"); null or absent: no line about it. */
  stage?: number | null
}

/**
 * The block of a run's text: the count over the lucks, each expectation, the range of the lead time and the
 * cost, and the place of the run's own luck. Lists are written with a dash, so the text is Markdown as it stands.
 *
 *     Over 40 runs (1 to 40):
 *     - Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).
 *     - Expected: Times a person was needed under 20: met on all 40.
 *     - Expected: Cost for each one done under $0.60: met on 39 (not on run 20).
 *     - Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.
 *     - Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.
 */
export function lucksText({ tally, scenario, graph, name = namerOf(graph), stage = null }: LucksTextInput): string {
  const lines = [`Over ${formatCount(tally.of)} runs (${tally.first} to ${tally.last}):`]
  if (tally.same) {
    lines.push('- Every run comes out the same: nothing here is left to chance.')
    return lines.join('\n')
  }
  // Each smaller group with its lucks, ten at most.
  lines.push(`- ${upperFirst(saysLength(tally) ? lengthWords(tally) : textClauses(tally, name).join('; '))}.`)
  scenario.expects.forEach((check, index) => {
    const row = tally.checks[index]
    if (!row) return
    let met = `met on ${lucksCount(row.met.length, tally.of)}`
    if (row.notMet.length > 0 && row.met.length > 0) met += ` (not on ${lucksNamed(row.notMet, 10)})`
    if (row.unknown.length > 0) met += `; cannot be said on ${lucksCount(row.unknown.length, tally.of)}`
    lines.push(`- Expected: ${upperFirst(sayExpectation(check, graph))}: ${met}.`)
  })
  const numbers: string[] = []
  const lead = tally.ranges.leadTypical
  if (lead !== null) numbers.push(`lead time ${spanRange(lead.least, lead.most)} typical`)
  const cost = tally.ranges.costPerDone
  if (cost !== null) numbers.push(`cost ${formatMoney(cost.least) === formatMoney(cost.most) ? formatMoney(cost.least) : `${formatMoney(cost.least)} to ${formatMoney(cost.most)}`} each`)
  if (numbers.length > 0) lines.push(`- ${upperFirst(numbers.join('; '))}.`)
  const worst = worstOf(tally)
  const typical = typicalOf(tally)
  const best = bestOf(tally)
  const ends = worst === null ? '' : `The worst is run ${worst}, the typical one run ${typical}, the best run ${best}.`
  if (stage !== null) lines.push(`- ${runNamed(stage)}, the one above: ${placeWords(tally, stage, false)}. ${ends}`.trimEnd())
  else if (ends !== '') lines.push(`- ${ends}`)
  return lines.join('\n')
}

/** The clauses of a text: as on the card, and each smaller group with its lucks, ten at most, then "and {n} more". */
function textClauses(tally: LuckTally, name: Namer): string[] {
  const said = saidOrder(tally)
  return said.map((group, index) => {
    const notes: string[] = []
    const often = mostOften(group, name)
    if (often !== null) notes.push(often)
    if (index > 0) notes.push(lucksNamed(group.seeds, 10))
    return `${groupWords(group, name)} on ${lucksCount(group.seeds.length, tally.of)}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}`
  })
}

/* ------------------------------------------------------- the lucks to choose from */

/**
 * The groups a count's sentence says by themselves, in the order it says them: the most common first, three at
 * the most (what is left is its one clause "ends another way"). A list of lucks to choose from offers one luck
 * of each group after the first, so that every clause of the sentence can be seen on the stage.
 */
export function saidGroups(tally: LuckTally): LuckGroup[] {
  return saidOrder(tally).slice(0, MOST_CLAUSES)
}
