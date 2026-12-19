import { MEASURES, readRun } from '../../../../factory/engine'
import type { CaseSummary, FactoryGraph, FactoryProblem, RunReader } from '../../../../factory/engine'
import { findingsOf, servedBy } from '../../../../factory/findings'
import type { RunFinding } from '../../../../factory/findings'
import { formatAverage, formatClock, formatCount, formatDelta, formatMoney, formatRate, formatSpan, formatTokens, runHeadline, runNamed } from '../../../../factory/words'
import type { Try, Verdict } from '../../../../factory/simulate/types'
import { KEEP_ARRIVING_TITLE } from '../../../../factory/words/loadTitles'
import { hasLoad, isTour, loadWords } from '../../../../model/factory'
import type { ArchDocument, FactoryRun, MeasureId, Scenario, StationId } from '../../../../model/types'
import { differs, keepLoadOffered, notes, shapeName, thingsToTry, verdict, verdictText, waitsMost, whatChanged } from './verdict'
import type { RunFacts } from './verdict'
import type { WhatIf } from './whatIf'

/**
 * The whole stage card of the Simulate view as data (docs/design/ai-factory-spec.md, 10.3): the scenario, its
 * load and the what-if, the verdict and what changed, what to try, the rows with "was" beside each, the
 * findings, the notes and the states of a card that has no result to show. The card draws exactly this and
 * works nothing out. Pure: no React, no store.
 */

export interface ScoreInput {
  /** The run on the stage, when it is ready. Null: there is none (yet). */
  run: FactoryRun | null
  graph: FactoryGraph
  scenario: Scenario
  /** The what-if on the stage. */
  whatIf: WhatIf | null
  /** The run it is compared with: a record or a kept summary, and its name. */
  compared: (RunFacts & { name: string }) | null
  /** Why a run that was chosen to compare with is set beside this one in no row: one of the two ended too big. The card says it in the place of what changed. */
  apart?: string | null
  /** What is to fix (`useRun.advice`): the engine's problems fit as findings do, whatever the code. */
  problems: readonly (Omit<FactoryProblem, 'code'> & { code: string })[]
  /** The reader of `run`, when the caller has one: the card makes its own (`readRun`) when it is absent. */
  reader?: RunReader
  /** The document the scenario is of, for part 2 (the load in words). Without it the card says no load. */
  doc?: ArchDocument
}

export interface ScoreRow {
  id: 'done' | 'leadTime' | 'waitsMost' | 'people' | 'cost' | 'escaped'
  label: string
  /** The number, or "none" (then `detail` is the reason). */
  value: string
  detail?: string
  /**
   * With a run to compare with, on every row: that run's number in the row's own words, without the word "was";
   * "none" where it has none. Absent when nothing is compared.
   */
  was?: string
  /**
   * With a run to compare with, the mark beside "was": true when the run on the stage does better on this row,
   * false when it does worse (`MEASURES[id].better`), and null when the two numbers are within
   * `THRESHOLDS.differs` of each other, when they read the same in the row's words, or when it cannot be said.
   * Absent when nothing is compared.
   */
  better?: boolean | null
  /**
   * On the row "Lead time" alone: true where the row's one "was" is the other run's SLOW time, the row's second
   * number's, and not the typical one (`leadRow`: the pair a person can tell apart). Whoever draws the row reads
   * it here and never off the words of `was`. Absent on every other row, where "was" is the typical time or
   * "none", and when nothing is compared.
   */
  wasIsSlow?: true
  /** The shape the row is about: for "Waits most" the shape of `totals.bottleneck`, the first row of the Shapes table. */
  at?: StationId
  /**
   * What a click on the row selects (10.3): the shape the row names. The shape that waits most itself, or, when
   * that is a waiting place, whoever serves it: one more at once belongs to the reviewer and not to the inbox.
   * It is the shape to change of verdict.ts (`shapeToChange`) in every run but one whose verdict names another
   * shape (`mostFails`): a row selects the shape it names.
   */
  toChange?: StationId
}

/**
 * What stands in the card's verdict: one of the sentences of 10.5 (the published `Verdict`), or the card's own
 * word for a factory whose first run is still being worked out, which no run ever gives.
 */
export type CardVerdict = Verdict | (Omit<Verdict, 'kind'> & { kind: 'workingOut' })

export interface Scorecard {
  /**
   * What the card has to show. `empty`: a new diagram. `nothingTakesPart`: shapes, none of which takes part in a
   * run. `tour`: the scenario tells the drawing and sends nothing. `onePiece`: the scenario has no load, so its
   * lead is on the stage. Else `ready`: a result, or a first run that is being worked out.
   */
  state: 'empty' | 'nothingTakesPart' | 'tour' | 'onePiece' | 'ready'
  /** Part 1. */
  scenario: string
  covers: string
  coversTip: string
  /**
   * Part 2: the load in words, as `loadWords` says it: "40 at once", "a stream for 5 days", "one piece of work",
   * "a tour". In every state, with a run or without. Absent when the caller handed no document over.
   */
  load?: string
  /** Part 3: null reads "No what-if". */
  whatIf: string | null
  /** The strip's sentence for the run (`runHeadline`, 2.5): "40 of 40 done in 3 days, $0.88 each". Empty while there is no run. */
  headline: string
  /** Part 4: the verdict. */
  verdict: CardVerdict
  /**
   * Part 4, with a run to compare with: what changed most (`whatChanged`). Null when nothing is compared, and on
   * the card of one piece of work, which has no such line (10.3).
   */
  changed: string | null
  /** Part 5: at most two, each makes a what-if. */
  tries: Try[]
  /** Parts 6 and 8: Done, Lead time, Waits most; then People, Cost, and Escaped when flawed work escaped in either run. */
  rows: ScoreRow[]
  /** Part 9: the first two of the findings about the run (`findingsOf`). */
  findings: readonly RunFinding[]
  /** "290 dropped at Filter". No finding says it: what failed is the finding `endedBadly`'s to say (part 9). */
  dropped: string | null
  /** Part 10: the first two that apply (`notes` of verdict.ts). Of one piece of work, the run's own verdict leads them. */
  notes: string[]
  /** "3 things will not run. See them in Build." */
  problems: string | null
  /** What the card offers beside the tries: a way out of a state, or to keep a load that was tried. */
  offers: Array<{ label: string; action: 'build' | 'examples' | 'stream' | 'week' | 'keepLoad' }>
  /** Part 11: the name of the run, "Run 1". */
  luck: string
}

const DAY = 86_400
/** "A working week": Monday 09:00 to Saturday 09:00. */
const WEEK = 5 * DAY
/** Part 9 shows this many findings. */
const MOST_FINDINGS = 2

/* -------------------------------------------------------------------- rows */

/**
 * Whether the run on the stage does better than the other on a measure, for the mark beside "was": true or
 * false where the two numbers differ by more than `THRESHOLDS.differs` (which way is better is
 * `MEASURES[id].better`, as `formatDelta` reads it) and read differently as the row says them (`say`); null
 * where they do not. A mark beside "1.2 days, was 1.2 days" would be the one thing on the card to say that the
 * two differ (`whatChanged` says a pair only where it reads differently too).
 */
function betterThan(id: MeasureId, now: number, was: number, say: (value: number) => string): boolean | null {
  return differs(now, was) && say(now) !== say(was) ? formatDelta(id, was, now).better : null
}

/** "1 time", "2.3 times", "12 times": the number as the words module says an average (`formatAverage`). */
function times(n: number): string {
  const shown = formatAverage(n)
  return `${shown} ${shown === '1' ? 'time' : 'times'}`
}

function doneRow(run: FactoryRun, compared: RunFacts | null): ScoreRow {
  const { totals } = run
  const row: ScoreRow = { id: 'done', label: MEASURES.done.name, value: `${formatCount(totals.done)} of ${formatCount(totals.started)}` }
  if (run.scenario.load === 'stream' && run.ended > 0 && totals.done > 0) row.detail = formatRate(totals.done, run.ended)
  if (compared) {
    const was = compared.totals
    // What started is said beside what was done only where the two runs were sent another load.
    row.was = differs(totals.started, was.started) ? `${formatCount(was.done)} of ${formatCount(was.started)}` : formatCount(was.done)
    row.better = betterThan('done', totals.done, was.done, formatCount)
  }
  return row
}

/**
 * Whether the one "was" of the row "Lead time" is the slow time, said so, and not the typical one: the row says
 * the pair a person can tell apart. The typical time is the row's own
 * number. The slow one stands in for it where the slow times read differently and the typical ones either read
 * the same ("1.5 days typical, 2.9 days slow", was "2.8 days slow": the typical time was "1.5 days" too,
 * however far apart the two are), or are within `THRESHOLDS.differs` of each other while the slow ones are
 * not (only the slow ones moved). Slow times that read the same are never said: nobody could tell them apart.
 */
/** How the slow time is said after its number: in the row's second line, and in its "was" where that is the slow one. */
const SLOW = ' slow'

/**
 * True for the row "Lead time" whose one "was" is the slow time. The card's short form keeps that row's second
 * line, this run's slow time, so that "was 2.3 days slow" never stands beside the typical time alone.
 * It is the row's own field (`ScoreRow.wasIsSlow`, written by `leadRow` where it says the slow
 * pair), which the published face passes on with the row: nobody reads it off the ending of the words.
 */
export function wasIsSlow(row: ScoreRow): boolean {
  return row.wasIsSlow === true
}

function slowIsSaid(lead: { typical: number; slow: number }, was: { typical: number; slow: number }): boolean {
  if (formatSpan(lead.slow) === formatSpan(was.slow)) return false
  if (formatSpan(lead.typical) === formatSpan(was.typical)) return true
  return !differs(lead.typical, was.typical) && differs(lead.slow, was.slow)
}

function leadRow(run: FactoryRun, compared: RunFacts | null): ScoreRow {
  const lead = run.totals.leadTime
  const row: ScoreRow = lead
    ? { id: 'leadTime', label: MEASURES.leadTime.name, value: `${formatSpan(lead.typical)} typical`, detail: `${formatSpan(lead.slow)}${SLOW}` }
    : { id: 'leadTime', label: MEASURES.leadTime.name, value: 'none', detail: 'nothing finished' }
  if (compared) {
    const was = compared.totals.leadTime
    if (!was) {
      row.was = 'none'
      row.better = null
    } else if (lead && slowIsSaid(lead, was)) {
      // The mark is the slow pair's own: there where the two are over 1% apart, as beside every "was".
      row.was = `${formatSpan(was.slow)}${SLOW}`
      row.wasIsSlow = true
      row.better = betterThan('leadTimeSlow', lead.slow, was.slow, formatSpan)
    } else {
      row.was = formatSpan(was.typical)
      row.better = lead ? betterThan('leadTime', lead.typical, was.typical, formatSpan) : null
    }
  }
  return row
}

/** How many waiting places in a row a line is followed through before whoever serves it is found. */
const SERVED_DEPTH = 8

/**
 * Whoever a line is for (10.3): for a line that is seen in a waiting place, the shape that serves it (`servedBy`
 * of the findings: the one reading the card, Shift+Y and the finding `waitsMost` share), followed on through a
 * waiting place that stands before another; the shape itself when it is no waiting place, or nothing serves it.
 */
function lineIsFor(facts: RunFacts, graph: FactoryGraph, at: StationId): StationId {
  const seen = new Set<StationId>([at])
  let here = at
  for (let depth = 0; depth < SERVED_DEPTH; depth++) {
    const next = servedBy(facts, graph, here)
    if (next === null || seen.has(next)) return at
    if (graph.stations.get(next)?.role !== 'wait') return next
    seen.add(next)
    here = next
  }
  return at
}

/** "Inbox, for Reviewer": a line that is seen in a waiting place is named with whoever serves it. */
function waitsName(facts: RunFacts, graph: FactoryGraph, at: StationId): string {
  const serves = lineIsFor(facts, graph, at)
  return serves === at ? shapeName(graph, at) : `${shapeName(graph, at)}, for ${shapeName(graph, serves)}`
}

function waitsRow(run: FactoryRun, graph: FactoryGraph, compared: RunFacts | null): ScoreRow {
  const at = waitsMost(run)
  const here = at === null ? undefined : run.stations[at]
  let row: ScoreRow
  if (at !== null && here) {
    // A row selects the shape it names: whoever serves this line. That is the shape to
    // change of verdict.ts in every run but one whose verdict names another shape (most of the work fails
    // there): Shift+Y then goes to that one, and a click on this row still goes to who the line is for.
    row = { id: 'waitsMost', label: 'Waits most', value: waitsName(run, graph, at), detail: `${formatCount(here.longestLine)} in line, ${formatSpan(here.longestWait)}`, at, toChange: lineIsFor(run, graph, at) }
  } else {
    row = { id: 'waitsMost', label: 'Waits most', value: 'nothing waits', detail: 'no wait reached a minute' }
  }
  if (!compared) return row

  const wasAt = waitsMost(compared)
  const there = wasAt === null ? undefined : compared.stations[wasAt]
  if (wasAt === null || !there) {
    // Nothing waited in the other run.
    row.was = 'none'
    row.better = here ? betterThan('line', here.longestLine, 0, formatCount) : null
    return row
  }
  if (at === null || !here || at !== wasAt) {
    // Another shape waited most there, or nothing waits here: the other run's shape, named as this row names
    // its own (a line in a waiting place with whoever serves it), and its line.
    row.was = `${waitsName(compared, graph, wasAt)}, ${formatCount(there.longestLine)} in line`
    row.better = betterThan('line', here ? here.longestLine : 0, there.longestLine, formatCount)
    return row
  }
  // The same shape in both runs: its line there, or its wait when only the wait moved.
  const lines = differs(here.longestLine, there.longestLine)
  const waits = differs(here.longestWait, there.longestWait)
  row.was = lines || !waits ? formatCount(there.longestLine) : formatSpan(there.longestWait)
  row.better = lines ? betterThan('line', here.longestLine, there.longestLine, formatCount) : betterThan('waiting', here.longestWait, there.longestWait, formatSpan)
  return row
}

function peopleRow(run: FactoryRun, graph: FactoryGraph, compared: RunFacts | null): ScoreRow {
  const { totals } = run
  let row: ScoreRow
  if (totals.peopleTime > 0 || totals.touches > 0) {
    const each = totals.done > 0 ? totals.touches / totals.done : 0
    // Seldom: "once for every 20 done" says more than "0.05 times for each one done".
    const detail = totals.done === 0 ? `asked ${times(totals.touches)}` : each > 0 && each < 0.1 ? `once for every ${formatCount(1 / each)} done` : `${times(each)} for each one done`
    row = { id: 'people', label: 'People', value: formatSpan(totals.peopleTime), detail }
  } else {
    // Nobody has worked yet: either nobody is asked, or what was asked still waits for them.
    let waiting = 0
    for (const [id, at] of Object.entries(run.stations)) if (graph.stations.get(id)?.by === 'person') waiting += Math.max(0, at.arrived - at.finished)
    row =
      waiting > 0
        ? { id: 'people', label: 'People', value: 'none yet', detail: `${formatCount(waiting)} ${waiting === 1 ? 'waits' : 'wait'} for a person` }
        : { id: 'people', label: 'People', value: 'none', detail: 'nobody is asked' }
  }
  if (compared) {
    // In the row's own words: a time where a person was asked, even one who took none ("0 s"), and "none" only
    // where nobody was asked.
    const was = compared.totals.peopleTime
    row.was = was > 0 || compared.totals.touches > 0 ? formatSpan(was) : 'none'
    row.better = betterThan('peopleTime', totals.peopleTime, was, formatSpan)
  }
  return row
}

function costRow(run: FactoryRun, compared: RunFacts | null): ScoreRow {
  const { totals } = run
  const each = totals.costPerDone
  const whole = totals.tokens > 0 ? `${formatMoney(totals.cost)}, ${formatTokens(totals.tokens)}` : formatMoney(totals.cost)
  const row: ScoreRow =
    each !== null
      ? { id: 'cost', label: 'Cost', value: `${formatMoney(each)} each`, detail: whole }
      : { id: 'cost', label: 'Cost', value: 'none', detail: totals.cost > 0 ? `nothing finished, ${formatMoney(totals.cost)} spent` : 'nothing finished' }
  if (compared) {
    const was = compared.totals.costPerDone
    row.was = was !== null ? formatMoney(was) : 'none'
    row.better = each !== null && was !== null ? betterThan('costPerDone', each, was, formatMoney) : null
  }
  return row
}

/** How many flawed pieces of work ended as done. A summary kept before flawed work was counted has none. */
function escapedOf(facts: RunFacts): number {
  const escaped = facts.totals.escaped
  return typeof escaped === 'number' && escaped > 0 ? escaped : 0
}

/** The sixth row: only when flawed work escaped in either run. */
function escapedRow(run: FactoryRun, compared: RunFacts | null): ScoreRow | null {
  const now = escapedOf(run)
  const was = compared ? escapedOf(compared) : 0
  if (now === 0 && was === 0) return null
  const row: ScoreRow = { id: 'escaped', label: MEASURES.escaped.name, value: formatCount(now) }
  if (compared) {
    row.was = formatCount(was)
    row.better = betterThan('escaped', now, was, formatCount)
  }
  return row
}

/* ----------------------------------------------------------------- dropped */

/** "290 dropped at Filter"; "324 dropped, most at Filter" when several shapes dropped work. */
function droppedLine(run: FactoryRun, graph: FactoryGraph, cases: readonly CaseSummary[]): string | null {
  const total = run.totals.dropped
  if (total <= 0) return null
  const where = new Map<StationId, number>()
  for (const one of cases) if (one.fate === 'dropped') where.set(one.at, (where.get(one.at) ?? 0) + 1)
  // The shape that dropped most; the first one met wins among equals.
  let at: StationId | null = null
  let top = 0
  for (const [id, n] of where) {
    if (n > top) {
      top = n
      at = id
    }
  }
  if (at === null) return `${formatCount(total)} dropped`
  const name = shapeName(graph, at)
  return where.size === 1 ? `${formatCount(total)} dropped at ${name}` : `${formatCount(total)} dropped, most at ${name}`
}

/* -------------------------------------------------------------------- card */

/**
 * The card for what is on the stage. It is asked for a run that is ready; with no run it is the card of a
 * factory that cannot run, of a tour, or of one whose first run is still being worked out.
 */
export function scorecard(input: ScoreInput): Scorecard {
  const { run, graph, scenario, whatIf, compared, problems } = input
  const errors = problems.filter((problem) => problem.level === 'error').length
  const card: Scorecard = {
    state: 'ready',
    scenario: scenario.name,
    covers: 'whole run',
    coversTip: run && run.ended > 0
      ? `The result of the whole run, ${formatClock(run, 0)} to ${formatClock(run, run.ended)}, not of what has played so far.`
      : 'The result of the whole run, not of what has played so far.',
    whatIf: whatIf ? whatIf.name : null,
    headline: '',
    verdict: { kind: 'workingOut', tone: 'plain', say: 'Working it out…' },
    changed: null,
    tries: [],
    rows: [],
    findings: [],
    dropped: null,
    notes: [],
    problems: errors === 0 ? null : errors === 1 ? '1 thing will not run. See it in Build.' : `${formatCount(errors)} things will not run. See them in Build.`,
    offers: [],
    luck: runNamed(run ? run.seed : (scenario.clock?.seed ?? 1)),
  }
  if (input.doc) card.load = loadWords(input.doc, scenario)

  let taking = 0
  for (const station of graph.stations.values()) if (station.role !== 'none') taking++
  if (graph.stations.size === 0) {
    card.state = 'empty'
    card.verdict = { kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing to simulate yet', more: 'Draw a factory, or open an example.' }
    card.problems = null
    card.offers = [
      { label: 'Go to Build', action: 'build' },
      { label: 'Open an example', action: 'examples' },
    ]
    return card
  }
  if (taking === 0) {
    card.state = 'nothingTakesPart'
    card.verdict = { kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing here takes part in a run' }
    card.problems = null
    card.offers = [{ label: 'Go to Build', action: 'build' }]
    return card
  }
  const noLoad = !hasLoad(scenario)
  if (noLoad && isTour(scenario)) {
    // A tour tells the drawing and has no lead: there is no result to show, with a run or without.
    card.state = 'tour'
    card.verdict = { kind: 'nothingArrives', tone: 'plain', say: 'This scenario is a tour of the drawing: nothing travels' }
    card.offers = [{ label: KEEP_ARRIVING_TITLE, action: 'stream' }]
    return card
  }
  if (!run) {
    if (errors > 0) card.offers = [{ label: 'Go to Build', action: 'build' }]
    return card
  }

  const reader = input.reader ?? readRun(run, graph)
  const said = verdict(run, graph, reader, compared)
  card.headline = runHeadline(run, graph)
  card.rows = [doneRow(run, compared), leadRow(run, compared), waitsRow(run, graph, compared), peopleRow(run, graph, compared), costRow(run, compared)]
  const escaped = escapedRow(run, compared)
  if (escaped) card.rows.push(escaped)
  card.findings = findingsOf(run, graph, reader).slice(0, MOST_FINDINGS)
  card.dropped = droppedLine(run, graph, reader.cases())
  card.notes = notes(run, graph, compared !== null, reader)

  if (noLoad) {
    // The scenario sends its lead and nothing else: nothing to queue. The headline says how the lead ended, the
    // bar is in the tone of its end when it did not go well, and its own verdict leads the notes. The card of one
    // piece of work has no line of what changed (10.3; 12.2 gives it "for a load"): the rows say "was", and
    // nothing is offered to try on it.
    card.state = 'onePiece'
    card.verdict = { kind: 'allDone', tone: said.tone === 'good' ? 'plain' : said.tone, say: 'This scenario sends one piece of work', more: 'There is nothing to queue.' }
    card.notes = [verdictText(said), ...card.notes].slice(0, 2)
    card.offers = [{ label: KEEP_ARRIVING_TITLE, action: 'stream' }]
    return card
  }

  card.verdict = said
  card.changed = compared ? whatChanged(run, compared, graph, { scenario, whatIf }) : (input.apart ?? null)
  // With the reader: where a bottleneck limits what gets done, the things to try are for it (ai-factory-toc.md, T4.4).
  card.tries = thingsToTry(run, graph, { scenario, whatIf }, reader)
  if (errors > 0) card.offers = [{ label: 'Go to Build', action: 'build' }]
  else if (said.kind === 'stalled') card.offers = [{ label: 'See it in Build', action: 'build' }]
  // A stream that ran too short to say anything: nothing finished, or too little to tell.
  else if ((said.kind === 'nothingFinished' || said.kind === 'tooShort') && scenario.load === 'stream' && run.ended < WEEK) card.offers = [{ label: 'Run for a week', action: 'week' }]
  // The what-if on the stage is a load and the run falls behind under it. It makes no what-if, so it is an
  // offer and never the first thing to try.
  if (keepLoadOffered(run, graph, { scenario, whatIf }, reader)) card.offers.push({ label: 'Keep this load and try fixes', action: 'keepLoad' })
  return card
}
