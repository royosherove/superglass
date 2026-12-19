import type { FactoryRun, MeasureId, NodeRef, ScenarioCheck, Seconds, StationId, WorkKindId } from '../../model/types'
import { MEASURES, measure } from '../engine'
import type { FactoryGraph } from '../engine'
import { callHoldsWords, formatAverage, formatCount, formatMeasure, formatMoney, formatShare, formatSpan, kindName, outcomeWords } from '../words'

/**
 * The sentences of the findings about a run (docs/design/ai-factory-spec.md, 10.5), each a function of its
 * numbers and names, and the two sentences every view says of an expectation: what was expected and what the run
 * answered. Every time, sum, share, count and kind of work is said by `src/factory/words`. Pure: no React, no
 * store.
 */

/* ------------------------------------------------------------- counts and lists */

/** "1 visit", "3 visits", "1,250 visits". */
export function countOf(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`
}

/** "A", "A and B", "A, B and C". */
export function listWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** "once", "twice", "9 times". */
export function timesWords(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${formatCount(count)} times`
}

/** So many of a kind of work: "7 pull requests", "1 task"; of several kinds, "7 pieces of work". */
export function workWords(graph: FactoryGraph, kinds: ReadonlySet<WorkKindId>, count: number): string {
  const kind = kinds.size === 1 ? kinds.values().next().value : undefined
  if (kind !== undefined) return `${formatCount(count)} ${kindName(graph, kind, count)}`
  return countOf(count, 'piece of work', 'pieces of work')
}

/* ------------------------------------------------------------------ the shapes */

const GONE = 'a shape that is no longer in the drawing'
/** How many diagrams deep a place is named. */
const DEPTHS = 4

/** A shape's name as it is written on it; when the drawing no longer has the shape, what it was called when the run was made. */
export function shapeName(run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  if (station) return station.label.trim() || station.concept || station.nodeId
  return run?.names?.[id]?.trim() || GONE
}

/** A shape's name at the start of a sentence: as it is written; the words for a shape that is gone begin with a capital. */
function atStart(name: string): string {
  return name.startsWith(GONE) ? `A${name.slice(1)}` : name
}

/** The shape a shape of an inner diagram is inside of; null in the main diagram. */
function doorOf(graph: FactoryGraph, id: StationId): StationId | null {
  const station = graph.stations.get(id)
  if (station) return station.parent
  const cut = id.lastIndexOf('/')
  return cut < 0 ? null : id.slice(0, cut)
}

/** A doorway by its name, with the shapes it is itself inside of: "Tool call inside Coding agent". */
function doorName(run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph, id: StationId): string {
  let text = shapeName(run, graph, id)
  let parent = doorOf(graph, id)
  for (let hops = 0; parent !== null && hops < DEPTHS; hops++) {
    text += ` inside ${shapeName(run, graph, parent)}`
    parent = doorOf(graph, parent)
  }
  return text
}

/** What the copies of one shape share (4.7): a shape of a diagram that several shapes open is one shape of the document. */
export function sharedKey(graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  return station && station.parent !== null ? `${station.diagram ?? ''}#${station.nodeId}` : id
}

/**
 * Shapes that share one inner diagram, named with where they are and how many of what is counted was at each
 * (4.7): "Guardrail, inside Coding agent (2), Review agent and Chief of staff". One copy reads "Tool call,
 * inside Coding agent"; a shape of the main diagram is its name alone. The first key names the shape.
 */
export function placesWords(run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph, counts: ReadonlyMap<StationId, number>): string {
  const first = counts.keys().next().value
  if (first === undefined) return ''
  const name = shapeName(run, graph, first)
  const doors = new Map<string, number>()
  for (const [id, count] of counts) {
    const parent = doorOf(graph, id)
    if (parent === null) continue
    const door = doorName(run, graph, parent)
    doors.set(door, (doors.get(door) ?? 0) + count)
  }
  if (doors.size === 0) return name
  if (doors.size === 1) return `${name}, inside ${doors.keys().next().value}`
  const where = [...doors].sort((a, b) => b[1] - a[1]).map(([door, many]) => (many > 1 ? `${door} (${formatCount(many)})` : door))
  return `${name}, inside ${listWords(where)}`
}

/** One shape with where it is: "Reviewer"; "Tool call, inside Review agent". */
export function placeWords(run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph, id: StationId): string {
  return placesWords(run, graph, new Map([[id, 1]]))
}

/** The stations of a run that are the shape a `NodeRef` names: one, or one for each doorway that leads to it (4.7). */
export function stationsOfRef(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph, at: NodeRef): StationId[] {
  const ids: StationId[] = []
  const diagram = at.diagram ?? null
  for (const [id, station] of graph.stations) if (station.nodeId === at.node && station.diagram === diagram && Object.hasOwn(run.stations, id)) ids.push(id)
  return ids
}

/* ------------------------------------------------------------- the expectations */

/** What a measure is called: of the whole run, or at one shape, where "waiting" is the longest anything waited there. */
function measureName(id: MeasureId, atShape: boolean): string {
  if (atShape && id === 'waiting') return MEASURES.longestWait.name
  return MEASURES[id]?.name ?? String(id)
}

/** The shape an expectation names, as it is called: the drawing's name for it, else what the run called it. */
function refName(check: ScenarioCheck, run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph): string {
  const at = check.at
  if (!at) return ''
  const diagram = at.diagram ?? null
  for (const [id, station] of graph.stations) if (station.nodeId === at.node && station.diagram === diagram) return shapeName(run, graph, id)
  return (diagram === null ? run?.names?.[at.node]?.trim() : undefined) || GONE
}

/**
 * The measure of an expectation with where it is asked: "Lead time of the slow ones", "Cost at Cloud computers".
 * `copy`: the station that answers for a shape several shapes share, named with where it is (4.7): "Longest wait
 * at Tool call, inside Review agent".
 */
export function measureAt(check: ScenarioCheck, graph: FactoryGraph, run: Pick<FactoryRun, 'names'> | null = null, copy?: StationId): string {
  const name = measureName(check.measure, check.at !== undefined)
  if (!check.at) return name
  return `${name} at ${copy !== undefined ? placeWords(run, graph, copy) : refName(check, run, graph)}`
}

/**
 * An expectation as a rule, from its measure, its side and its limit: "Lead time of the slow ones under 5 days".
 * The limit is said by the words module, in the unit of the measure (`formatMeasure`).
 */
export function ruleWords(check: ScenarioCheck, graph: FactoryGraph): string {
  return `${measureAt(check, graph)} ${check.is === 'over' ? 'over' : 'under'} ${formatMeasure(check.measure, check.value)}`
}

/**
 * The sentence an expectation was written with, on one line (a line break, a tab or several spaces in it are one
 * space) and without the mark at its end (a stop, a question or exclamation mark, an ellipsis, a comma, a colon),
 * so that whoever says it ends it once; '' when it has none.
 */
function ownWords(check: ScenarioCheck): string {
  return (check.say ?? '').replace(/\s+/g, ' ').trim().replace(/[\s.,;:!?\u2026]+$/, '')
}

/**
 * What a scenario expects, in words: the sentence it was written with ("A computer is not held while people
 * decide"), else the rule itself: "Lead time of the slow ones under 5 days".
 */
export function sayExpectation(check: ScenarioCheck, graph: FactoryGraph): string {
  return ownWords(check) || ruleWords(check, graph)
}

/** Words a sentence begins with that are never a name: after "Expected:" they are written small. */
const PLAIN_START = new Set([
  ...['a', 'an', 'the', 'no', 'nobody', 'nothing', 'none', 'every', 'everyone', 'everything', 'each', 'all', 'any', 'anyone', 'anything'],
  ...['most', 'some', 'someone', 'something', 'few', 'fewer', 'less', 'more', 'many', 'much', 'half', 'one', 'two', 'three'],
  ...['work', 'people', 'it', 'its', 'there', 'this', 'that', 'these', 'those', 'they', 'their', 'we', 'our', 'what'],
  ...['never', 'always', 'only', 'not', 'at', 'in', 'on', 'for', 'by', 'with', 'within', 'without', 'when', 'while', 'if', 'after', 'before', 'under', 'over', 'until', 'once'],
])

/**
 * What a scenario expects as it reads after "Expected:", in the middle of a sentence. The expectation's own
 * sentence begins small there ("Expected: a computer is not held while people decide."), when its first word is
 * plainly no name: a word of `PLAIN_START` by itself, written with one capital, and not the beginning of what a
 * shape of the drawing is called. Anything else stays as it was written ("CI stays green", "Reviewer is asked
 * once", "A/B tests end within a week"), and so does the rule in words, which begins with the name of its measure.
 */
export function expectedWords(check: ScenarioCheck, graph: FactoryGraph): string {
  const own = ownWords(check)
  if (!own) return ruleWords(check, graph)
  const first = /^[A-Z][a-z]*(?=[\s,]|$)/.exec(own)?.[0]
  if (first === undefined || !PLAIN_START.has(first.toLowerCase())) return own
  for (const station of graph.stations.values()) {
    const label = station.label.trim()
    if (label && own.startsWith(label) && !/^[A-Za-z0-9]/.test(own.slice(label.length))) return own
  }
  return own.charAt(0).toLowerCase() + own.slice(1)
}

/** The copy of a shape that does worst by an expectation, with what it came to; null when no copy can say. */
export function worstCopy(check: ScenarioCheck, run: Pick<FactoryRun, 'stations' | 'totals'>, graph: FactoryGraph): { at: StationId; value: number; copies: number } | null {
  if (!check.at) return null
  const copies = stationsOfRef(run, graph, check.at)
  let worst: { at: StationId; value: number; copies: number } | null = null
  for (const id of copies) {
    const value = measure(run as FactoryRun, check.measure, id)
    if (value === null) continue
    if (worst === null || (check.is === 'under' ? value > worst.value : value < worst.value)) worst = { at: id, value, copies: copies.length }
  }
  return worst
}

/** What stands for the answer to an expectation of a run that ended too big: nothing is checked on such a run. */
const NOT_CHECKED = 'not checked'

/** Why an expectation has no answer. */
function unanswered(check: ScenarioCheck, run: Pick<FactoryRun, 'stations' | 'totals' | 'names' | 'stopped'>, graph: FactoryGraph): string {
  if (run.stopped === 'tooBig') return NOT_CHECKED
  const cannot = 'cannot be said'
  const at = check.at
  if (!at) {
    if (check.measure === 'line' || check.measure === 'busy') return `${cannot}: it is measured at one shape`
    if (run.totals.started === 0) return `${cannot}: nothing started`
    if (run.totals.done === 0) return `${cannot}: nothing finished`
    return cannot
  }
  const name = refName(check, run, graph)
  if (stationsOfRef(run, graph, at).length === 0) {
    const diagram = at.diagram ?? null
    for (const station of graph.stations.values()) if (station.nodeId === at.node && station.diagram === diagram) return `${cannot}: ${name} took no part in this run`
    return `${cannot}: the shape is no longer in the drawing`
  }
  if (check.measure === 'busy') return `${cannot}: ${name} has no limit`
  if (check.measure === 'costPerDone') return `${cannot}: nothing finished at ${name}`
  return `${cannot}: it is measured for the whole run`
}

/**
 * What a run answered to an expectation: "2.9 days"; "cannot be said: nothing finished"; and of a shape that
 * several shapes share, the copy that did worst, named (4.7): "Longest wait at Tool call, inside Review agent:
 * 4 min".
 */
export function sayAnswer(entry: FactoryRun['checks'][number], run: FactoryRun, graph: FactoryGraph): string {
  const { check, value } = entry
  if (value === null || !Number.isFinite(value)) return unanswered(check, run, graph)
  const said = formatMeasure(check.measure, value)
  const worst = worstCopy(check, run, graph)
  if (!worst || worst.copies < 2) return said
  return `${measureAt(check, graph, run, worst.at)}: ${said}`
}

/* ------------------------------------------------------- the findings, one by one */

/** How work that ended badly at a shape is said to have ended, after "7 pull requests" or a name. */
export function endedWords(outcome: string, count: number, where: string): string {
  const were = count === 1 ? 'was' : 'were'
  switch (outcome) {
    case 'failed':
      return `ended at ${where}, failed`
    case 'denied':
      return `${were} denied at ${where}`
    case 'rejected':
      return `${were} rejected at ${where}`
    case 'turnedAway':
      return `${were} turned away at ${where}`
    case 'timedOut':
      return `timed out at ${where}`
    case 'gaveUp':
      return `gave up at ${where}`
    case 'crashed':
      return `crashed at ${where}`
    default:
      return `ended at ${where}, ${outcomeWords(outcome)}`
  }
}

/** Work that ended with an outcome, as it is said after "for": the engine's own ways of ending badly are said in full. */
function endedAs(outcome: string): string {
  switch (outcome) {
    case 'gaveUp':
      return 'work that gave up'
    case 'timedOut':
      return 'work that timed out'
    case 'turnedAway':
      return 'work that was turned away'
    case 'overBudget':
      return 'work that is over budget'
    case 'crashed':
      return 'work that crashed'
    default:
      return outcomeWords(outcome)
  }
}

/** "A", "A or B", "A, B or C". */
function eitherWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/** The second sentence of `endedBadly`: no hand-off asks for the outcome, so the work stops at the shape. */
export function noWayOnWords(shapes: readonly string[], outcome: string): string {
  return `Nothing leaves ${eitherWords(shapes)} for ${endedAs(outcome)}, so the work stops there.`
}

/**
 * `endedBadly`: "7 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the
 * work stops there." `who`: so many of a kind of work. `stops`: the shapes the work stops at, by their names
 * alone, given only when nothing leaves them for the outcome: the shape itself, or for a shape inside another
 * the shape it is inside of.
 */
export function sayEndedBadly(input: { who: string; count: number; outcome: string; where: string; stops?: readonly string[] }): string {
  const first = `${input.who} ${endedWords(input.outcome, input.count, input.where)}.`
  return input.stops === undefined || input.stops.length === 0 ? first : `${first} ${noWayOnWords(input.stops, input.outcome)}`
}

/**
 * `notMet`: "Expected: a computer is not held while people decide. Cost at Cloud computers was $31.52, over $1."
 * `expected`: `expectedWords`. `measure`: `measureAt`, or with a shape several shapes share, the copy that did
 * worst. The value and the limit are said by the words module, in the unit of the measure.
 */
export function sayNotMet(input: { expected: string; measure: string; id: MeasureId; value: number; is: 'under' | 'over'; limit: number }): string {
  const { value, limit } = input
  const side = input.is === 'under' ? (value > limit ? 'over' : 'not under') : value < limit ? 'under' : 'not over'
  // One stop after what was expected. Words that close on a mark inside a quote have theirs ('\u2026 says "fine."');
  // a mark inside a bracket is the bracket's own ("(e.g.)"), and the stop follows the bracket.
  const stop = /[.!?\u2026]["'\u201d\u2019\u00bb]+$/.test(input.expected) ? '' : '.'
  return `Expected: ${input.expected}${stop} ${input.measure} was ${formatMeasure(input.id, value)}, ${side} ${formatMeasure(input.id, limit)}.`
}

/** Why work that is still inside stands where it does: the reason of a hold, 'line' for a wait, null when it cannot be said. */
export type StuckReason = 'answer' | 'machine' | 'hours' | 'parts' | 'batch' | 'budget' | 'crash' | 'timer' | 'line' | null

/** Where work that is still inside stands and what for, after "is" or "are". */
export function stuckWords(reason: StuckReason, where: string, count: number): string {
  switch (reason) {
    case 'parts':
      return `held at ${where} for parts that never came`
    case 'batch':
      return `held at ${where} for a batch that never filled`
    case 'answer':
      return `held at ${where} for an answer that never came`
    case 'machine':
      return `held at ${where} for a machine that never came free`
    case 'hours':
      return `held at ${where}, which never opened again`
    case 'budget':
      return `held at ${where}, where the budget ran out`
    case 'line':
      return `in line at ${where}, where nothing takes ${count === 1 ? 'it' : 'them'}`
    default:
      return `still at ${where}`
  }
}

/**
 * `stopped`, a run where nothing could move any more: "The run stopped because nothing could move any more. 3
 * pieces of work are held at Join for parts that never came." Without what stands where: the first sentence.
 */
export function sayStalled(input?: { count: number; reason: StuckReason; where: string }): string {
  const first = 'The run stopped because nothing could move any more.'
  if (!input) return first
  return `${first} ${countOf(input.count, 'piece of work is', 'pieces of work are')} ${stuckWords(input.reason, input.where, input.count)}.`
}

/**
 * `stopped`, a run that outgrew a limit: "The run stopped because it grew too big to work out whole. Pull
 * request 3 came to Coding agent 12 times." or "… 40 pieces of work were still inside."
 */
export function sayTooBig(input?: { round: { name: string; where: string; times: number } } | { open: number }): string {
  const first = 'The run stopped because it grew too big to work out whole.'
  if (!input) return first
  if ('round' in input) return `${first} ${input.round.name} came to ${input.round.where} ${timesWords(input.round.times)}.`
  return `${first} ${countOf(input.open, 'piece of work was', 'pieces of work were')} still inside.`
}

/**
 * `waitsMost`: "Work stood in line at Reviewer for 3.5 days at the longest, with up to 339 waiting. 57% of all
 * the waiting in this run was here." At a waiting place it names who the line is for (`servedFor`): "Work waited
 * in Inbox for Reviewer for 3.5 days at the longest, …".
 */
export function sayWaitsMost(input: { where: string; servedFor?: string; longest: Seconds; most: number; share: number }): string {
  const stood = input.servedFor !== undefined ? `Work waited in ${input.where} for ${input.servedFor}` : `Work stood in line at ${input.where}`
  return `${stood} for ${formatSpan(input.longest)} at the longest, with up to ${formatCount(input.most)} waiting. ${formatShare(input.share)} of all the waiting in this run was here.`
}

/** `waitsMost` of one piece of work: "Pull request 27 stood in line at Reviewer for 2.1 days, 88% of its 2.4 days." */
export function sayWaitedMost(input: { name: string; where: string; servedFor?: string; waited: Seconds; lead: Seconds }): string {
  const stood = input.servedFor !== undefined ? `waited in ${input.where} for ${input.servedFor}` : `stood in line at ${input.where}`
  return `${input.name} ${stood} for ${formatSpan(input.waited)}, ${formatShare(input.waited / input.lead)} of its ${formatSpan(input.lead)}.`
}

/**
 * `stillOpen`: "579 pieces of work were still in the factory when the run stopped, 339 of them at Reviewer."
 * `there`: how many of them stand where most of them do.
 */
export function sayStillOpen(input: { count: number; there?: number; where?: string }): string {
  const { count, where } = input
  const at = where === undefined || input.there === undefined ? '' : count === 1 ? `, at ${where}` : input.there === count ? `, all of them at ${where}` : `, ${formatCount(input.there)} of them at ${where}`
  return `${countOf(count, 'piece of work was', 'pieces of work were')} still in the factory when the run stopped${at}.`
}

/**
 * `heldMachine`: "Lead agent kept a Cloud computer for 2.6 days while it waited for an answer: $31.52. If the
 * ask lets go, the computer goes back." `unit`: what is used, as it is written on the shape. A name that does not
 * plainly say one or many of a thing ("Runners (macOS)", "Test devices 2", "An office", "Kubernetes", "Warm
 * pool") is said whole, as a use is: "Lead agent kept one of Runners (macOS) for 2.6 days … If the ask lets go,
 * it goes back."
 */
export function sayHeldMachine(input: { who: string; unit: string; longest: Seconds; cost: number }): string {
  const spent = input.cost > 0 ? `: ${formatMoney(input.cost)}` : ''
  const unit = oneUnit(oneLine(input.unit))
  return `${atStart(input.who)} kept ${unitWords(input.unit)} for ${formatSpan(input.longest)} while it waited for an answer${spent}. If the ask ${callHoldsWords(true)}, ${unit ? `the ${unit.short}` : 'it'} goes back.`
}

/**
 * One unit of what a shape lends, as it is said after "kept" or "had": "a Cloud computer" of "Cloud computers",
 * "one of Runners (macOS)" of a name that does not plainly say one or many of a thing, "a machine" of a shape with
 * no name. The one rule for the finding `heldMachine` and for a row of a unit in use (11.5).
 */
export function unitWords(name: string): string {
  const text = oneLine(name)
  const unit = oneUnit(text)
  return unit ? `${article(unit.one)} ${unit.one}` : text === '' ? 'a machine' : text.startsWith(GONE) ? `a machine of ${text}` : `one of ${text}`
}

/**
 * `wentRound`: "175 pieces of work went round again, most of them from CI pipeline back to Coding agent. The
 * most laps were 3." `ways`: how many ways back there were; `taken`: how many of the pieces of work took the way
 * that is named. "Most of them" is said only where over half of them took it: of three ways back that a third
 * each took, "281 pieces of work went round again, 102 of them from Check A back to Worker A." `name`: the one
 * piece of work the finding is about.
 */
export function sayWentRound(input: { count: number; from?: string; back?: string; ways?: number; taken?: number; most: number; name?: string }): string {
  const who = input.name !== undefined ? input.name : countOf(input.count, 'piece of work', 'pieces of work')
  const how = input.from === undefined || input.back === undefined ? '' : `${input.name !== undefined ? ',' : ofThem(input.count, input.ways ?? 1, input.taken)} from ${input.from} back to ${input.back}`
  const most = input.most > 1 ? ` The most laps were ${formatCount(input.most)}.` : ''
  return `${who} went round again${how}.${most}`
}

/**
 * How many of the work that went round took the way that is named, after a comma: nothing where it is the one
 * way back and all of them took it, "most of them" where over half did, else their number. A caller that does
 * not say how many took it is taken to mean most of them where there are several ways, and all where there is one.
 */
function ofThem(count: number, ways: number, taken: number | undefined): string {
  if (count <= 1) return ','
  if (taken === undefined || taken >= count) return ways > 1 ? ', most of them' : ','
  return taken * 2 > count ? ', most of them' : `, ${formatCount(taken)} of them`
}

/**
 * `escaped`: "9 flawed pieces of work ended as done. Reviewer caught 21 others." or "… Nothing on their way
 * could catch them."
 */
export function sayEscaped(input: { count: number; caughtBy?: string; caught?: number }): string {
  const first = `${countOf(input.count, 'flawed piece of work', 'flawed pieces of work')} ended as done.`
  if (input.caughtBy === undefined || !(input.caught !== undefined && input.caught > 0)) return `${first} Nothing on ${input.count === 1 ? 'its' : 'their'} way could catch ${input.count === 1 ? 'it' : 'them'}.`
  return `${first} ${atStart(input.caughtBy)} caught ${countOf(input.caught, 'other', 'others')}.`
}

/* ------------------------------------ the five about the bottleneck (ai-factory-toc.md, T6.2) */

/**
 * `secondLine`: "A second line grows at Coding agents: 188 in line at the end. Work sent back feeds it: 912
 * arrivals for 704 pieces of work." The second sentence only with `arrived`: what arrived there is over what
 * started by a tenth.
 */
export function saySecondLine(input: { where: string; line: number; arrived?: number; started?: number }): string {
  const first = `A second line grows at ${input.where}: ${formatCount(input.line)} in line at the end.`
  if (input.arrived === undefined || input.started === undefined) return first
  return `${first} Work sent back feeds it: ${countOf(input.arrived, 'arrival', 'arrivals')} for ${countOf(input.started, 'piece of work', 'pieces of work')}.`
}

/** `hasRoom`: "Merge queue has room: busy 13% of the time. It can only finish what Reviewers lets through." `after`: the bottleneck. */
export function sayHasRoom(input: { who: string; busy: number; after: string }): string {
  return `${atStart(input.who)} has room: busy ${formatShare(input.busy)} of the time. It can only finish what ${input.after} lets through.`
}

/** `keepsPlace`: "Lead agent is busy 100% of the time, and for 96% of that it only waits for an answer." */
export function sayKeepsPlace(input: { who: string; busy: number; share: number }): string {
  return `${atStart(input.who)} is busy ${formatShare(input.busy)} of the time, and for ${formatShare(input.share)} of that it only waits for an answer.`
}

/**
 * `hourWorth`: "The factory got 2.7 pull requests done for each hour Reviewers was open." What was done over the
 * hours the bottleneck was open: an average of this run, never what one more hour would bring. `work`: the kind
 * of work that was done, as many of it are called.
 */
export function sayHourWorth(input: { done: number; hours: number; work: string; who: string }): string {
  return `The factory got ${formatAverage(input.done / input.hours)} ${input.work} done for each hour ${input.who} was open.`
}

/** `openMoney`: "$517.50 of the $639.00 this run cost is in work that was not finished." */
export function sayOpenMoney(input: { open: number; cost: number }): string {
  return `${formatMoney(input.open)} of the ${formatMoney(input.cost)} this run cost is in work that was not finished.`
}

/* ----------------------------------------------------------------- small words */

/** A name on one line: a line break, a tab or several spaces in it are one space. */
function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

/** Names of a product that keep their capital when they are said for short: "the Mac goes back". */
const KEEPS_CAPITAL = /^(Mac|Android|Pixel|Chromebook|Jetson|Arduino|Kindle|Xbox)$/

function lowerFirst(text: string): string {
  // A word with a capital after its first letter ("GPU", "GitHub", "MacBook") stays as it is written.
  return /^[A-Z][^A-Z]*$/.test(text) && !KEEPS_CAPITAL.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text
}

/** Capitals that are said as a word, not letter by letter: "a RAID array". */
const SAID_AS_WORDS = /^(RAM|ROM|RAG|SIM|LAN|NAS|NAT|RAID|SATA|SCSI|RISC|MIPS|NUMA|NAND|LIDAR|SOAP|REST|FIFO|LIFO|NASA)$/

/** "a" or "an", by how the first word is said: "an Emulator", "an LLM slot", "an E2E box", "a USB hub", "a User seat". */
function article(name: string): string {
  const word = name.split(/[\s-]/)[0]
  // Said letter by letter ("LLM", "E2E", "M4", "x86"): by the sound of the first letter's name.
  if ((/^[A-Z][A-Z0-9]*$/.test(word) || /^[A-Za-z][0-9]/.test(word)) && !SAID_AS_WORDS.test(word)) return /^[AEFHILMNORSX]/i.test(word) ? 'an' : 'a'
  // "A unit", "a user", "a utility", "a European": a "u" that is said "you"; "an hour": an "h" that is not said.
  if (/^(uni(t|x|on|que|vers|form|corn|code|f[iy])|use|usu|uti|eu|one)/i.test(word)) return 'a'
  if (/^(hour|hones|hono|heir)/i.test(word)) return 'an'
  return /^[aeiou]/i.test(word) ? 'an' : 'a'
}

/** First words that begin a phrase and no name: a name that begins so is not read as one of a thing. */
const NO_NAME = new Set(['a', 'an', 'the', 'one', 'some', 'all', 'any', 'every', 'each', 'no', 'my', 'our', 'your', 'their', 'more', 'many', 'few', 'several', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'])
/** Names that end in "s" and are one thing. */
const ENDS_IN_S = 'kubernetes|postgres|jenkins|windows|hermes|devops|mlops|lens|series|species|analytics|logistics|robotics|news|databricks'
/** Names of a product, a service or a place work is put: there is no "a Docker", "a Chrome" or "a Staging". */
const PRODUCTS = 'docker|podman|chrome|chromium|firefox|safari|github|gitlab|bitbucket|jira|slack|linux|android|azure|gcp|terraform|ansible|redis|kafka|bedrock|openai|anthropic|heroku|vercel|netlify|cloudflare|datadog|grafana|sentry'
const PLACES = 'staging|production|prod|qa|uat'
const ONE_THING = new RegExp(`^(${ENDS_IN_S}|${PRODUCTS}|${PLACES})$`, 'i')
/** Words in "ie", whose plural looks like that of a word in "y": one of "Movies" is no "Movy". */
const IN_IE = /^(movie|cookie|zombie|selfie|calorie|newbie|rookie|techie|hoodie|genie|pixie|birdie|brownie|smoothie|sortie|prairie|goalie|freebie|roadie|veggie|foodie|oldie|goodie|homie|junkie|groupie|bookie|kiddie|doggie|auntie|cutie|sweetie|softie|meanie|pinkie|cabbie|caddie|budgie|collie|magpie|necktie|lassie|laddie|townie|quickie|preemie|reverie|coterie|menagerie|talkie|walkie|indie)s$/i
/** Words for many things under one name, or for something that is not counted: one of them is not "a pool". */
const MANY_IN_ONE = /^(pool|cluster|farm|fleet|lab|grid|rack|bank|capacity|quota|compute|hardware|cloud|infrastructure|storage|staff|people)$/i

/**
 * One of what a shape lends, when its name plainly says what that is: "Cloud computers" and "Cloud computer" are
 * "Cloud computer", "computer" for short. Null for a name that is not plain words ("Runners (macOS)", "Test
 * devices 2"), that begins as a phrase does ("An office"), that names many things as one ("Warm pool") or one
 * thing that ends in "s" ("Kubernetes"), and for a plural whose singular would be a guess ("Buses", "Caches").
 */
function oneUnit(name: string): { one: string; short: string } | null {
  const words = name.split(' ')
  const last = words[words.length - 1]
  if (!words.every((word) => /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(word))) return null
  if (!/^[A-Za-z]{2,}$/.test(last) || /^[0-9]/.test(words[0]) || NO_NAME.has(words[0].toLowerCase())) return null
  const one = oneWord(last)
  return one === null ? null : { one: [...words.slice(0, -1), one].join(' '), short: lowerFirst(one) }
}

/** One of what a word names many of ("computers", "GPUs", "boxes"); the word itself when it names one; null when that is a guess. */
function oneWord(word: string): string | null {
  // A capital "S" at the end is a name's own ("macOS", "AWS") or a word in capitals: neither is told apart here.
  if (ONE_THING.test(word) || MANY_IN_ONE.test(word) || word.endsWith('S')) return null
  // Capitals and "s": "GPUs", "VMs".
  if (/^[A-Z]{2,}s$/.test(word)) return word.slice(0, -1)
  if (!word.endsWith('s') || word.endsWith('ss')) return word
  if (IN_IE.test(word)) return word.slice(0, -1)
  if (/[^aeiou]ies$/.test(word) && word.length > 4) return `${word.slice(0, -3)}y`
  if (/(tches|nches|rches|shes|xes|sses)$/.test(word)) return word.slice(0, -2)
  // "Buses" and "Licenses", "Caches" and "Coaches", "Shelves" and "Drives", "Atlas" and "Replicas" are not told apart here.
  if (/([aiou]s|ches|ses|zes|oes|ves)$/.test(word) || word.length < 4) return null
  return word.slice(0, -1)
}
