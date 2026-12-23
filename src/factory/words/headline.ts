import { hasLoad, isTour } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { FactoryRun, RunItem, Scenario, Seconds, StationId } from '../../model/types'
import type { FactoryGraph, Station } from '../engine'
import { formatCount, formatMoney, formatSpan } from './format'
import { KEEP_ARRIVING_TITLE, PLAY_ALL_TITLE } from './loadTitles'

/** The seconds of a day: a run that ended too big says the day it stopped on. */
const DAY = 86_400

/**
 * The run chip in words (docs/design/ai-factory-spec.md, 2.5): `runHeadline` says a run in one sentence, the
 * sentence `describeRun` starts with, so a person and an agent read the same words; `chipWords` writes the whole
 * chip from what the store holds. Pure: no React, no stores.
 */

/** A sum of money for a headline; null when it reads as nothing, which a headline leaves out. */
function spentWords(dollars: number | null): string | null {
  if (dollars === null || !(dollars > 0)) return null
  const said = formatMoney(dollars)
  return said === '$0' ? null : said
}

/** The shape of the diagram the run is of: a shape inside another's diagram is said by the shape that was opened to reach it. */
function outermost(id: StationId): StationId {
  const cut = id.indexOf('/')
  return cut < 0 ? id : id.slice(0, cut)
}

/** The one piece of work of a record: the first item that entered, and the item it became part of, followed to the last. */
function onePieceOfWork(run: FactoryRun): { entered: RunItem; last: RunItem } | null {
  const items = Array.isArray(run.items) ? run.items : []
  const entered = items.find((item) => item.parent === null && !item.call)
  if (!entered) return null
  const byId = (id: number): RunItem | undefined => (items[id]?.id === id ? items[id] : items.find((item) => item.id === id))
  let last = entered
  for (let hops = 0; hops < items.length && last.fate === 'merged' && last.into !== null; hops++) {
    const next = byId(last.into)
    if (!next || next === last) break
    last = next
  }
  return { entered, last }
}

/**
 * Where a piece of work ended, or where it is: the shape of its last span that is not a move (a unit it holds
 * and a call it made apart), named as the run was made (`run.names`), else as the drawing has it. Null when the
 * record cannot say.
 */
function whereItIs(run: FactoryRun, graph: FactoryGraph, work: { entered: RunItem; last: RunItem }): string | null {
  const spans = Array.isArray(run.spans) ? run.spans : []
  const items = Array.isArray(run.items) ? run.items : []
  const isCall = (id: number): boolean => (items[id]?.id === id ? items[id] : items.find((item) => item.id === id))?.call === true
  const named = (id: StationId): string | null => {
    const shape = outermost(id)
    const name = (run.names ? run.names[shape] : undefined) ?? graph.stations.get(shape)?.label
    return typeof name === 'string' && name.trim() !== '' ? name.trim() : null
  }
  // The item the work ended as first; else anything of the piece of work that is not a call (a copy in a split).
  let fallback: string | null = null
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i]
    if (span.case !== work.entered.case || span.kind === 'move' || span.via !== undefined) continue
    if (span.item === work.last.id) return named(span.at) ?? fallback
    if (fallback === null && !isCall(span.item)) fallback = named(span.at)
  }
  return fallback
}

/** The sentence for one piece of work (2.5): "Done in 2.1 days, $0.72", "Failed at CI pipeline after 23 min, $0.91". */
function leadHeadline(run: FactoryRun, graph: FactoryGraph, spent: string): string {
  const { totals } = run
  if (totals.done >= 1) return `Done in ${formatSpan(totals.leadTime?.typical ?? run.ended)}${spent}`
  const work = onePieceOfWork(run)
  const where = work ? whereItIs(run, graph, work) : null
  const at = where === null ? '' : ` at ${where}`
  const born: Seconds = work ? work.entered.born : 0
  const ended = work && work.last.ended !== null ? work.last.ended : run.ended
  if (totals.failed >= 1) return `Failed${at} after ${formatSpan(Math.max(0, ended - born))}${spent}`
  if (totals.dropped >= 1) return `Dropped${at} after ${formatSpan(Math.max(0, ended - born))}${spent}`
  return `Still${where === null ? ' open' : at} after ${formatSpan(Math.max(0, run.ended - born))}${spent}`
}

/** True for a whole record that nothing started in. A record that is still being worked out has work in it and no totals yet: that is another thing. */
function nothingEntered(run: FactoryRun): boolean {
  return run.totals.started <= 0 && !(Array.isArray(run.items) && run.items.length > 0)
}

/** True when a shape takes part in a run. */
const takesPart = (station: Station): boolean => station.role !== 'none'

/**
 * How far the work of a run got: "Work came to 21 of 42 shapes". The count is of the shapes of the main diagram
 * that take part, and of those the record says work arrived at; `graph` is the graph the run was worked out on,
 * so for a run of one inner diagram alone that diagram is its main one. Empty where no shape takes part.
 */
export function reachWords(run: FactoryRun, graph: FactoryGraph): string {
  let part = 0
  let reached = 0
  for (const station of graph.stations.values()) {
    // Inside no other shape: a shape of the diagram the run starts in.
    if (station.parent !== null || !takesPart(station)) continue
    part += 1
    const totals = Object.hasOwn(run.stations, station.id) ? run.stations[station.id] : undefined
    if (totals && totals.arrived > 0) reached += 1
  }
  return part === 0 ? '' : `Work came to ${formatCount(reached)} of ${formatCount(part)} ${part === 1 ? 'shape' : 'shapes'}`
}

/**
 * The one line that says what a run came to, for the strip and for `describeRun` (2.5).
 *
 * One piece of work (the lead): "Done in 2.1 days, $0.72"; "Failed at CI pipeline after 23 min, $0.91";
 * "Dropped at Filter after 1 s"; "Still at Wait for documents after 8 h". The shape is where the work's last
 * span that is not a move is, by the name the run was made with. A stream: "127 of 437 done, 1.3 days typical,
 * $6.50 each". What is listed (and what was sent by hand beside a lead): "40 of 40 done in 4.4 days, $1.76
 * each", with the run's length. A cost of nothing is left out. A record that is still being worked out has work
 * in it and no totals yet: it reads "Working it out…", never "No work entered".
 *
 * `saysWork` false: nothing in the drawing says how work runs, so every time and cost of the record comes from
 * usual numbers that nobody set. The line then says how far the work got (`reachWords`) and no time or cost.
 */
export function runHeadline(run: FactoryRun, graph: FactoryGraph, saysWork = true): string {
  const { totals } = run
  if (totals.started <= 0) return nothingEntered(run) ? 'No work entered' : 'Working it out…'
  // A run that ended too big says how far the working out got, not what the run comes to: its headline is the stop, with no count that would read as the whole run's.
  if (run.stopped === 'tooBig') return `Stopped on day ${formatCount(Math.floor(run.ended / DAY) + 1)}, too big to work out whole`
  if (!saysWork) return reachWords(run, graph) || 'No work entered'
  const cost = spentWords(totals.cost)
  if (totals.started === 1) return leadHeadline(run, graph, cost === null ? '' : `, ${cost}`)
  // A record that does not say what its scenario was (one that was not written by the engine) is read as a stream.
  const listed = !!run.scenario && run.scenario.load !== 'stream'
  const count = `${formatCount(totals.done)} of ${formatCount(totals.started)} done`
  const parts = [listed ? `${count} in ${formatSpan(run.ended)}` : count]
  if (!listed && totals.leadTime) parts.push(`${formatSpan(totals.leadTime.typical)} typical`)
  const each = spentWords(totals.costPerDone)
  if (each !== null) parts.push(`${each} each`)
  else if (cost !== null) parts.push(`${cost} spent`)
  return parts.join(', ')
}

/** What the chip is written from: what the store holds (2.5). Plain data: this folder imports no store. */
export interface ChipState {
  run: FactoryRun | null
  status: 'none' | 'working' | 'ready' | 'old'
  graph: FactoryGraph
  /** The scenario in hand and the part on the stage: a tour in the lead's part has a row of its own. */
  scenario: Scenario
  part: 'lead' | 'load'
  advice: ReadonlyArray<{ level: 'error' | 'warning' | 'hint' }>
  /** The name of the what-if on the stage; null for none. */
  whatIf: string | null
  /** The run is of the open inner diagram by itself (I7). */
  alone: boolean
  lastChange: { say: string; at: number } | null
  /** The moment the chip is drawn, as `Date.now()` gives it: what an edit did is said for six seconds. */
  now: number
  /**
   * How much of the lead's time was waiting (ai-factory-toc.md, T2.6), from `heldLongest` of `src/factory/waits`:
   * `time` of its `of` (the whole time the piece of work took), and the name of the shape it waited for longest.
   * Handed in only for a whole run of the lead. `time` 0 (and `longest` ''): the lead met no wait worth telling.
   * Absent: nothing is said, as before the signs.
   */
  waited?: { time: Seconds; of: Seconds; longest: string }
  /**
   * Set only when the lead met no wait worth telling and the scenario has a load (T2.6): what the whole stream
   * does where this one piece of work passed freely. `waits` pieces of work wait at the shape named `at`, read
   * from the load's record when one is held; `'notRun'` when none is held (no run is worked out for the sentence).
   * Absent: nothing is said of the stream.
   */
  stream?: { waits: number; at: string } | 'notRun'
  /**
   * A recorded run is on the stage (the feature "traces"): what stands before the headline
   * ("Recorded 21 Nov, 14:02 UTC") and the headline itself ("Done in 42.5 s, 7,040 tokens"). Both are said by
   * the reader of traces (src/factory/traces/words.ts) and handed in as they are: nothing of them is written
   * here. Absent or null: the chip is what it is without it, character for character.
   */
  recorded?: { before: string; text: string } | null
  /**
   * False where nothing in the drawing says how work runs: the headline of a run then says how far the work got
   * and no time or cost (`runHeadline`). Absent: the drawing says work.
   */
  saysWork?: boolean
  /**
   * True where the flows of the drawing would play with no run made: a dot travels along a connector, or would
   * at a press of Play. The chip then never says that there is nothing to run. Absent: no dot would travel.
   */
  flowsWouldPlay?: boolean
}

/** The chip, part by part. The shell's `RunChip` draws what this returns and decides nothing. */
export interface ChipWords {
  /** Before the headline: "What if: A second reviewer"; '' for none. */
  before: string
  /** The headline, or the row for no run: "Working it out…", "2 will not run"; '' before the first run where nothing is wrong. */
  text: string
  tone: Tone
  /** After it, in muted ink: "3 worth fixing"; '' for none. Never ideas. */
  after: string
  /** True while the run is being worked out: the chip shows its spinner. */
  busy: boolean
  /** True when a click on the chip opens Build's dock: something will not run, or is worth fixing. */
  toFix: boolean
  /**
   * After the headline, what the lead waited for (T2.6): "It waited 2.6 days of its 2.7, longest for Reviewer.",
   * "With all the work 403 wait at Reviewers.", "Nothing held this piece of work up." Absent for none.
   */
  waits?: string
  /**
   * The button that ends that line, as "2 will not run" is one: its label and the id of the command it runs.
   * "Play all the work from the start" runs `factory.stream`; with no load in the scenario it is Simulate's "Keep work arriving for the whole run"
   * (`simulate.load.stream`, which the shell runs through its shared action from any view). Absent for none.
   */
  button?: { label: string; command: string }
}

/** For how long after an edit the chip says what the edit did (5.4), in milliseconds. */
const SAYS_CHANGE_FOR = 6000

/**
 * What the chip says of an open inner diagram that is run alone and that nothing started in: the scenario in
 * hand sends its work somewhere else, and none of it comes into this diagram.
 */
const NOTHING_COMES_IN = 'Nothing of this scenario comes in here'

/** What the chip says where no shape of the drawing takes part in a run; a card that greys a button for it says the same. */
export const NOTHING_TO_RUN = 'Nothing to run yet'

/** True when a shape of the drawing takes part in a run. */
export function somethingTakesPart(graph: FactoryGraph): boolean {
  for (const station of graph.stations.values()) if (takesPart(station)) return true
  return false
}

/** The command of the strip's button "Play all the work from the start" (ai-factory-toc.md, T7.1). */
export const STREAM_COMMAND = 'factory.stream'

/** Simulate's "Keep work arriving for the whole run": the strip's button where the scenario has no load to play (T2.6). */
export const SEND_STREAM_COMMAND = 'simulate.load.stream'

/** The unit a length of time is said in, a day and days as one: "2.6 days" and "1 day" are both said in days. */
function unitOf(span: string): string {
  const unit = span.slice(span.lastIndexOf(' ') + 1)
  return unit === 'day' ? 'days' : unit
}

/**
 * How much of the lead's time was waiting (T2.6): "It waited 2.6 days of its 2.7, longest for Reviewer." The
 * whole time keeps its unit only where it is another one ("It waited 40 min of its 2.1 days"); the shape is
 * left out when none is named.
 *
 * Where the two lengths read alike once they are rounded (226,347 s of 228,808 s are both "2.6 days"), a part
 * of a whole in two equal figures reads as a slip: there it is said in words, "It waited almost all of its 2.6
 * days, longest for Reviewer.", and "all of its …" where the wait is the whole time.
 */
function waitedWords(waited: { time: Seconds; of: Seconds; longest: string }): string {
  const time = formatSpan(waited.time)
  const all = Math.max(waited.of, waited.time)
  const whole = formatSpan(all)
  const longest = waited.longest.trim()
  const after = longest === '' ? '' : `, longest for ${longest}`
  if (time === whole) return `It waited ${waited.time < all ? 'almost all' : 'all'} of its ${whole}${after}.`
  const of = unitOf(whole) === unitOf(time) ? whole.slice(0, whole.lastIndexOf(' ')) : whole
  return `It waited ${time} of its ${of}${after}.`
}

/** What is said where the lead met no wait worth telling (T2.6), before the button. */
export const NOTHING_HELD = 'Nothing held this piece of work up.'

/**
 * The strip's line after the lead's headline, and its button (T2.6). Where the lead waited: how much of its time.
 * Where it met no wait worth telling: what the whole stream does there when the load's record is held ("With the
 * whole stream 403 wait at Reviewers."), else "Nothing held this piece of work up.", and the button that plays
 * the whole stream; with no load in the scenario the button is Simulate's "Keep work arriving for the whole run". Nothing when neither
 * was handed in, and nothing for a run of the load.
 */
function waitsWords(state: ChipState): Pick<ChipWords, 'waits' | 'button'> {
  if (state.part !== 'lead') return {}
  const { waited, stream } = state
  // A wait it met is said first: the stream's line is for a lead that met none.
  if (waited && waited.time > 0 && Number.isFinite(waited.time)) return { waits: waitedWords(waited) }
  if (!stream && !(waited && waited.time <= 0)) return {}
  if (!hasLoad(state.scenario)) return { waits: NOTHING_HELD, button: { label: KEEP_ARRIVING_TITLE, command: SEND_STREAM_COMMAND } }
  const button = { label: PLAY_ALL_TITLE, command: STREAM_COMMAND }
  if (!stream || stream === 'notRun' || !(stream.waits >= 1) || stream.at.trim() === '') return { waits: NOTHING_HELD, button }
  const count = Math.round(stream.waits)
  return { waits: `With all the work ${formatCount(count)} ${count === 1 ? 'waits' : 'wait'} at ${stream.at.trim()}.`, button }
}

/**
 * The whole chip, from what the store holds (2.5), the first row that applies:
 *
 * - no shape takes part: "Nothing to run yet"; nothing where the flows of the drawing would play with no run made;
 * - a tour in the lead's part, run or not: "A tour in 8 steps: nothing travels";
 * - being worked out: "Working it out…", with the spinner;
 * - no run, and something will not run: "2 will not run", in the bad tone;
 * - no run otherwise: no headline (''); what is worth fixing stands alone;
 * - a run: its headline, after "This diagram alone: " when it is of the open inner diagram by itself; and for
 *   six seconds after an edit that changed the run, what the edit did in its place;
 * - a run of the open inner diagram by itself in which nothing started: "Nothing of this scenario comes in
 *   here", in the headline's place (never "This diagram alone: No work entered").
 *
 * Before it, the what-if on the stage ("What if: A second reviewer"); after it, what is worth fixing ("3 worth
 * fixing": warnings only, never ideas). It never says "out of date", "Not run yet" or "N to fix".
 *
 * After the headline of a run of the lead, and only there, what the lead waited for when the runtime hands it
 * in (ai-factory-toc.md, T2.6; `ChipState.waited`, `ChipState.stream`): "It waited 2.6 days of its 2.7, longest
 * for Reviewer."; where it met no wait worth telling, "With all the work 403 wait at Reviewers." or "Nothing
 * held this piece of work up.", and the button "Play all the work from the start" (with no load in the scenario, "Send a
 * stream"). With neither handed in the chip is what it was.
 */
export function chipWords(state: ChipState): ChipWords {
  const count = (level: 'error' | 'warning'): number => state.advice.filter((one) => one.level === level).length
  const broken = count('error')
  const worth = count('warning')
  const after = worth > 0 ? `${formatCount(worth)} worth fixing` : ''
  const toFix = broken > 0 || worth > 0
  if (!somethingTakesPart(state.graph)) return { before: '', text: state.flowsWouldPlay ? '' : NOTHING_TO_RUN, tone: 'plain', after: '', busy: false, toFix: false }
  if (state.part === 'lead' && isTour(state.scenario)) {
    const steps = state.scenario.steps.length
    return { before: '', text: `A tour in ${formatCount(steps)} ${steps === 1 ? 'step' : 'steps'}: nothing travels`, tone: 'plain', after, busy: false, toFix }
  }
  const before = state.whatIf === null || state.whatIf.trim() === '' ? '' : `What if: ${state.whatIf.trim()}`
  if (state.status === 'working') return { before, text: 'Working it out…', tone: 'plain', after: '', busy: true, toFix: false }
  if (!state.run || state.status === 'none') {
    if (broken > 0) return { before, text: `${formatCount(broken)} will not run`, tone: 'bad', after, busy: false, toFix: true }
    return { before, text: '', tone: 'plain', after, busy: false, toFix }
  }
  const change = state.lastChange
  if (change && change.say && state.now - change.at < SAYS_CHANGE_FOR) return { before, text: change.say, tone: 'plain', after, busy: false, toFix }
  if (state.alone && nothingEntered(state.run)) return { before, text: NOTHING_COMES_IN, tone: 'plain', after, busy: false, toFix }
  // A recorded run says where it comes from and its own figures. Nothing is worth fixing beside a record (it
  // cannot follow a change of the drawing), and it has no line of what the lead waited for: a trace says no wait.
  if (state.recorded) return { before: state.recorded.before, text: state.recorded.text, tone: 'plain', after: '', busy: false, toFix: false }
  const headline = runHeadline(state.run, state.graph, state.saysWork)
  return { before, text: state.alone ? `This diagram alone: ${headline}` : headline, tone: 'plain', after, busy: false, toFix, ...waitsWords(state) }
}
