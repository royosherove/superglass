import { isSingle, readRun, simulate } from '../factory/engine'
import { bestOf, countRuns, lucksText, namerOf, NO_LUCK, pairOf, sayNoLuck, sayPair, standingOf, tallyDigest, tallyOf, typicalOf, worstOf } from '../factory/lucks'
import type { LuckGroupId, LuckRange, LuckSummary, LuckTally, Namer, PairRow, RunAsk } from '../factory/lucks'
import { verdict } from '../factory/simulate'
import { isTour } from '../model/factory'
import type { StationId } from '../model/types'
import { askedOf, readRunRequest } from './factory'
import type { RunAsked, RunReport } from './factory'
import { withBlock } from './factoryText'
import { inLine, OUT_OF_TIME, turn } from './inTurn'
import type { WorkMeter } from './inTurn'

/**
 * Many lucks at once, for a program: a run request may name a
 * number of lucks ("lucks": 40), and the answer then says on how many of them the verdict and each expectation
 * hold, in the counts and the sentences the app's card says. The run that is answered stays the one run it was
 * (its luck is "seed"); the lucks counted are the scenario's own and the ones after it, as on the card.
 *
 * `runScenario` works one run out in its caller's turn and is not changed by this. `withLucks` is handed its
 * report afterwards and counts beside it: asynchronous, a luck at a time, giving way between two slices of a
 * run, so that a server goes on answering while it counts.
 */

/** The lucks of one clause of the verdict's count. */
export interface LucksGroup {
  /** Which clause: "keepsUp", "fallsBehind", "allDone", "someFails", … (the groups of src/factory/lucks). */
  group: LuckGroupId
  count: number
  /** Its lucks, by number: a run request with that "seed" gives the run again. */
  lucks: number[]
  /** How many of them keep up with little to spare (the group "keepsUp" alone, where there are some). */
  little?: number
  /** The shapes the verdicts of its lucks name, the most common first: where it falls behind, or stops moving. */
  at?: Array<{ shape: StationId; name: string; count: number }>
}

/** One expectation of the scenario over the lucks. */
export interface LucksCheck {
  /** The expectation, as the run's own `checks` say it. */
  say: string
  met: number
  notMet: number
  /** On how many lucks it cannot be said (nothing was done to measure). */
  unknown: number
  /** The lucks on which it is not met. */
  notOn: number[]
}

/** The least and the most of a number over the lucks that have it; null where none has it. */
export type LucksRange = [least: number, most: number] | null

/** A what-if beside "No what-if" over the same lucks, luck by luck: which number it is said by, and on how many lucks that number is more with the what-if, less, the same, or cannot be said. */
export interface LucksPair {
  /** "ground" (what "No what-if" came to is said instead of a number), "same", "flawed", "done", "cost" or "leadTime". */
  number: PairRow
  more: number
  less: number
  same: number
  unknown: number
}

/** A count over many runs: ids and numbers, so that a script can run a luck again by its number. The sentences are in the run's text. */
export interface LucksCounted {
  /** How many lucks are counted, and the first and the last by number. */
  of: number
  from: number
  to: number
  /** True when every luck came to the same totals: nothing here is left to chance. */
  same: boolean
  /** A digest of what each luck came to (`tallyDigest`): the text the app's card carries in `data-lucks-digest` for the same lucks. */
  digest: string
  /** The verdict's count, the most common group first. */
  verdict: LucksGroup[]
  /** Each expectation of the scenario, in its order. */
  checks: LucksCheck[]
  /** Seconds, pieces of work and dollars: how much gets done, the typical and the slow lead time, the cost for each one done, how long the run goes on. */
  spread: { done: LucksRange; leadTime: LucksRange; leadTimeSlow: LucksRange; costEach: LucksRange; ended: LucksRange }
  /**
   * The luck of the run that is answered: where it stands among those counted ("none": it is not one of them), and
   * how many of them it is better than. Where every luck gives the same run (`same`) none is better than another:
   * it is "among" them, and `betterThan` is left out.
   */
  luck: { seed: number; standing: 'worst' | 'typical' | 'best' | 'among' | 'none'; betterThan?: number }
  /** The worst luck, the typical one and the best, in the one order of lucks. Where `same` is true they say nothing. */
  worst: number
  typical: number
  best: number
  /** Of a run made with a what-if and set beside the same run with none: the count with no what-if over the same lucks, and the pair. */
  without?: { digest: string; verdict: LucksGroup[]; checks: LucksCheck[]; pair: LucksPair | null }
}

/** Nothing was counted, and why: chance plays no part in the run that was asked for. */
export interface LucksNone {
  of: 0
  why: string
}

/** What a run's answer says of many lucks (`RunReport.lucks`): the count, or why there is none. */
export type LucksReport = LucksCounted | LucksNone

/** What `sayNoLuck` begins with, from that one writer: "No runs were counted. " */
const NOT_COUNTED = sayNoLuck().slice(0, -(NO_LUCK.length + 1))

/**
 * Why nothing is counted, as a sentence, or null where a count is made. The engine's one test of "a single piece
 * of work" (`isSingle`: the lead's part, a scenario of one piece of work, a tour): what the command "Run it again
 * with other luck" says there. And a drawing in which nothing takes part in a run: the verdict's own sentence.
 */
function whyNot(asked: RunAsked): string | null {
  const { graph, scenario, options } = asked
  if (isSingle(scenario, options)) return sayNoLuck(isTour(scenario)).slice(NOT_COUNTED.length)
  for (const station of graph.stations.values()) if (station.role !== 'none') return null
  return verdictOf(asked)
}

/** The verdict of the run as it was asked, as a sentence: what a run in which no luck is counted came to. */
function verdictOf(asked: RunAsked): string {
  const { graph, scenario, options } = asked
  const run = simulate(graph, scenario, options)
  return `${verdict(run, graph, readRun(run, graph)).say}.`
}

/** The tally of a run's lucks, and of the same lucks with no what-if where the run was set beside that. */
export interface LucksTallies {
  tally: LuckTally
  without: LuckTally | null
}

/**
 * The count itself: `lucks` lucks, the scenario's own and the ones after it, each asked of the engine exactly as
 * the report's one run was (`askedOf`) but for the seed, and for a run that was set beside the same run with no
 * what-if the same lucks once more with none. Null where chance plays no part. It gives way between two slices of
 * a run, and waits for a count that is being worked out.
 *
 * @throws FactoryRequestError when `lucks` is not a whole number from 2 to 200, in the words of `readRunRequest`
 */
export async function countLucks(report: RunReport, lucks: number): Promise<LucksTallies | null> {
  // With nobody to call it off and no working time to run out, a count is worked out to its end.
  const counted = await counting(report, lucks)
  return counted === false || counted === 'late' ? null : counted
}

/** What a count is told where the working time of its request ran out before every luck was worked out. */
const LUCKS_OUT_OF_TIME = `${OUT_OF_TIME}: ask for fewer lucks, or a shorter time.`

/**
 * `countLucks`, for an asker who may go away: `gone` is asked between two slices of a run, and once it answers
 * true the count is called off and answers false, so that the count asked next does not wait behind one that
 * nobody reads. A count that waits its turn when its asker goes is not begun. `worked` is the working time of
 * the request that the count is part of: every luck is worked out against it, and once it is spent the count is
 * called off and answers 'late'.
 */
async function counting(report: RunReport, lucks: number, gone?: () => boolean, worked?: WorkMeter): Promise<LucksTallies | null | false | 'late'> {
  const of = readRunRequest({ lucks }).lucks as number
  const asked = askedOf(report)
  if (!asked) throw new Error('A count over many runs is made of a run that runScenario worked out: hand it the very report runScenario returned.')
  if (whyNot(asked) !== null) return null
  const { graph, scenario, options } = asked
  const first = scenario.clock?.seed ?? 1
  const seeds = Array.from({ length: of }, (_, index) => first + index)
  const { whatIf: _whatIf, ...bare } = options
  const timed = worked ? { workingTime: worked.time } : {}
  const asks: RunAsk[] = seeds.map((seed) => ({ key: seed, options: { ...options, seed, ...timed } }))
  if (asked.beside) for (const seed of seeds) asks.push({ key: `w${seed}`, options: { ...bare, seed, ...timed } })
  const late = (): boolean => worked !== undefined && worked.time.spent() > worked.time.most
  const work = async (): Promise<LucksTallies | false | 'late'> => {
    const own: LuckSummary[] = []
    const none: LuckSummary[] = []
    worked?.resume()
    const whole = await countRuns(graph, scenario, asks, {
      each: (key, summary) => {
        if (summary === null) throw new Error(`Run ${String(key).replace(/^w/, '')} could not be worked out.`)
        if (typeof key === 'number') own.push(summary)
        else none.push(summary)
      },
      pause: worked ? worked.giveWay : turn,
      dropped: () => late() || gone?.() === true,
    })
    if (late()) return 'late'
    if (!whole) return false
    return { tally: tallyOf(own, scenario), without: asked.beside ? tallyOf(none, scenario) : null }
  }
  // One count at a time in a process, and no run of a request beside it: the next waits for the one before it.
  return inLine(work)
}

/** The verdict's count as data, the most common group first; of two alike, the worse (the order its sentence says them in). */
function groupsOf(tally: LuckTally, name: Namer): LucksGroup[] {
  // `tally.groups` stands from the worst to the best, and the sort is stable.
  return [...tally.groups]
    .sort((a, b) => b.seeds.length - a.seeds.length)
    .map((group) => {
      const row: LucksGroup = { group: group.id, count: group.seeds.length, lucks: [...group.seeds] }
      if (group.little > 0) row.little = group.little
      if (group.shapes.length > 0) row.at = group.shapes.map((shape) => ({ shape: shape.at, name: name(shape.at), count: shape.seeds.length }))
      return row
    })
}

function checksOf(tally: LuckTally, report: RunReport): LucksCheck[] {
  return tally.checks.map((check, index) => ({ say: report.checks[index]?.say ?? '', met: check.met.length, notMet: check.notMet.length, unknown: check.unknown.length, notOn: [...check.notMet] }))
}

const rangeOf = (range: LuckRange | null): LucksRange => (range === null ? null : [range.least, range.most])

/**
 * What one run's text says of other luck, each in the words of its one writer (lucks.test.ts holds both against
 * a run's own text: a sentence that is written otherwise one day fails a test here). What the bottleneck's block
 * cannot say of one luck (`cannotSay` of src/factory/waits), and the card's note of a run of few pieces of work
 * (src/ui/factory/simulate/model/verdict.ts; the specification's 10.3).
 */
const TRY_OTHER_LUCK = 'One run. Different chances change this: run it again.'
const FEW_PIECES = 'Few pieces of work: different chances change this a good deal.'

/**
 * A text without one sentence it says. The sentence goes from the line that holds it, and what stood round it
 * stays, a space apart. A line that then says nothing (the sentence stood alone, or alone after a lead-in such
 * as "Cannot say:") goes whole, and with it one of the two empty lines it would leave together.
 */
function unsaid(text: string, sentence: string): string {
  const lines = text.split('\n')
  const out: string[] = []
  lines.forEach((line, index) => {
    if (!line.includes(sentence)) {
      out.push(line)
      return
    }
    const rest = line
      .split(sentence)
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .join(' ')
    if (rest !== '' && !rest.endsWith(':')) out.push(`${line.slice(0, line.length - line.trimStart().length)}${rest}`)
    else if (out[out.length - 1] === '' && lines[index + 1] === '') out.pop()
  })
  return out.join('\n')
}

/**
 * A run's own text as an answer says it that says what other lucks give. One run
 * alone sends its reader to try another luck: an answer that counts forty must not, and one that says that luck
 * plays no part has none to try. Above a count (`counted`) the note that other luck changes a run of few pieces
 * of work a good deal goes too, whether the lucks differ or every luck gives the same run: the count under it
 * says exactly how much luck changes (the card's rule). Above the line that says that
 * chance plays no part the note stays. Everything else of the text is to the letter what it was.
 */
function besideLucks(text: string, counted = false): string {
  const own = unsaid(text, TRY_OTHER_LUCK)
  return counted ? unsaid(own, FEW_PIECES) : own
}

/**
 * A run's report with the count over `lucks` lucks: `lucks` as data, and in `text` the block, before the line
 * that begins "Simulated in Superglass" (the one place the block enters a run's text). It is handed the very object
 * `runScenario` returned and answers that same object. With no `lucks` it answers the report as it is.
 *
 * The lucks are the scenario's own (`clock.seed`) and the ones after it, whatever luck the run itself had, and
 * each is asked exactly as that run was. Of a run made with a what-if and set beside the same run with none,
 * those lucks are counted with none too, and the block says the pair. Where chance plays no part (the lead's
 * part, a scenario of one piece of work, a tour) nothing is counted: `lucks` is `{ of: 0, why }` and the block
 * is one line. Nothing of a count is written to a document.
 *
 * The run's own text stays what it was but for what it says of other luck and the block now answers
 * (`besideLucks`): above a count, or above the line that chance plays no part, it no longer
 * tells its reader "One run. Different chances change this: run it again."; the rest of that line stays.
 *
 * `gone` is for an asker who may go away while the count is worked out (a server's client that hangs up): asked
 * between two slices of a run, and once it answers true the count is called off and the report is answered as
 * it is, with no count, so that the count asked next does not wait behind it.
 *
 * `worked` is the working time of the request that the report was made for (the `worked` of its place in the
 * line, ./inTurn): the lucks are worked out against what is left of it, and where it runs out nothing is counted
 * and `lucks` is `{ of: 0, why }` with the sentence of the time.
 *
 * @throws FactoryRequestError when `lucks` is not a whole number from 2 to 200
 */
export async function withLucks<Report extends RunReport>(report: Report, lucks: number | null | undefined, gone?: () => boolean, worked?: WorkMeter): Promise<Report> {
  if (lucks === undefined || lucks === null) return report
  const counted = await counting(report, lucks, gone, worked)
  if (counted === false) return report
  if (counted === 'late') {
    report.lucks = { of: 0, why: LUCKS_OUT_OF_TIME }
    report.text = withBlock(besideLucks(report.text), `${NOT_COUNTED}${LUCKS_OUT_OF_TIME}`)
    return report
  }
  const asked = askedOf(report) as RunAsked
  // A luck in which nothing takes part is not counted: a count of none says the run's own verdict.
  if (counted === null || counted.tally.of === 0) {
    const why = whyNot(asked) ?? verdictOf(asked)
    report.lucks = { of: 0, why }
    report.text = withBlock(besideLucks(report.text), `${NOT_COUNTED}${why}`)
    return report
  }
  const { tally, without } = counted
  const { graph, scenario } = asked
  const name = namerOf(graph)
  const at = tally.order.indexOf(report.seed)
  const standing = standingOf(tally, report.seed)
  const data: LucksCounted = {
    of: tally.of,
    from: tally.first,
    to: tally.last,
    same: tally.same,
    digest: tallyDigest(tally),
    verdict: groupsOf(tally, name),
    checks: checksOf(tally, report),
    spread: { done: rangeOf(tally.ranges.done), leadTime: rangeOf(tally.ranges.leadTypical), leadTimeSlow: rangeOf(tally.ranges.leadSlow), costEach: rangeOf(tally.ranges.costPerDone), ended: rangeOf(tally.ranges.ended) },
    // Where every luck gives the same run none is better than another: the luck is among them, and no more is said.
    luck:
      standing.place === 'none'
        ? { seed: report.seed, standing: 'none' }
        : tally.same
          ? { seed: report.seed, standing: 'among' }
          : { seed: report.seed, standing: standing.place === 'betterThan' ? 'among' : standing.place, betterThan: at },
    worst: worstOf(tally) as number,
    typical: typicalOf(tally) as number,
    best: bestOf(tally) as number,
  }
  const block = lucksText({ tally, scenario, graph, name, stage: report.seed }).split('\n')
  if (without) {
    const pair = pairOf(tally, without)
    data.without = {
      digest: tallyDigest(without),
      verdict: groupsOf(without, name),
      checks: checksOf(without, report),
      pair: pair === null ? null : { number: pair.row, more: pair.more.length, less: pair.less.length, same: pair.same.length, unknown: pair.unknown.length },
    }
    // The pair's sentence is the card's own, and stands where the card has it: after the count.
    const said = pair === null ? null : sayPair(pair, without, name)
    if (said !== null) block.splice(Math.min(2, block.length), 0, `- ${said}`)
  }
  report.lucks = data
  // Above a count the note about few pieces of work always goes, as on the card and in a copied text: the count
  // says exactly how much luck changes (the card's rule, `FEW_NOTE` of Simulate).
  report.text = withBlock(besideLucks(report.text, true), block.join('\n'))
  return report
}
