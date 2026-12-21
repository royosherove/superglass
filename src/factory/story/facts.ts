import { flattenToRoot } from '../../model/diagrams'
import { outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { ArchDocument, Doer, FactoryRun, ID, RunItem, RunSpan, RunTotals, Scenario, ScenarioStep, Seconds, WorkKindId } from '../../model/types'
import type { Beat, FactoryGraph, FactoryProblem, RunReader, Station } from '../engine/types'
import { THRESHOLDS } from '../findings'
import { WAIT_WORDS, worthTelling } from '../waits'
import { formatClock, formatMoney, formatSpan } from '../words'
import { asksAPerson, captionFor, caseView, firstWords, hopsInWords, itemOf, leadOf, nameWorn, readStep, shapeName, spanOf, visitAfter } from './captions'
import type { BeatHop } from './captions'
import { workOf } from './beatLights'
import { namesWornAt } from './namesWorn'
import type { NamesWorn } from './namesWorn'
import { stepsOf } from './path'

/**
 * The facts of a step, read from the run (docs/design/ai-factory-spec.md, 9.4 and 9.5), the lineage of the
 * work, the one line of totals an ending prints, and the rows the dock's cards and the tab's list both print,
 * so that the two cannot disagree. Every time and sum of money is written by the words module. Pure.
 */

export interface StepFacts {
  /** "Mon 09:04" */
  clock: string
  kindBefore: WorkKindId
  kindAfter: WorkKindId
  /**
   * In line or held before the visit, and why; 0 when it did not wait. A call that stands in line where a person
   * answers (an inbox, a person) waits for an 'answer'. So does a visit that asks, lets go and is held until the
   * answer is back, at the stop that tells the ask with it: the call sets out in the same beat, because no step
   * of its own tells it (a minute or more; where a step tells the ask, the wait is that stop's).
   */
  waited: Seconds
  waitedFor: 'line' | NonNullable<RunSpan['reason']> | null
  /**
   * The visit the step leads to: how long the work on it took. The time it was held for an answer, having let
   * go, is not part of it: nobody works on it meanwhile, and whoever answers has that time ("takes 20 min, by a
   * person").
   */
  took: Seconds
  by: Doer | null
  /** The outcome the step leaves on ('' for none), and its tone. */
  outcome: string
  tone: Tone
  lap: number
  /** So far, for the whole run. */
  cost: number
  tokens: number
  /** The shape whose diagram the step is in; null in the main diagram. */
  inside: string | null
  calls: number
}

/** One row a beat: what the dock's card and the tab's list both print. */
export interface StepRow {
  /** The beat's index. */
  index: number
  /** The step's number, from 1. */
  number: number
  /** The ids of the document's steps the beat shows; none for a path the work finds by itself. */
  steps: ID[]
  /** The title and the caption of the beat: its first step's (4.6). */
  title: string
  say: string
  /**
   * The steps told in the beat after its first (4.6: a step with hops and no caption is told with the step
   * before it), in order, each with its `title`, else its hops in words: "Post to conversation to
   * Conversation". The list shows them under the row, with no number. Empty for a beat of one step.
   */
  folded: Array<{ id: ID; title: string }>
  tone: Tone
  facts: StepFacts
  /** The layer the step arrives on, or "Inside Coding agent" for a step in a diagram inside a shape. */
  band: { label: string; color: string | null; inside: boolean }
  /** Why the step cannot happen, in one sentence; null when it can. */
  problem: string | null
}

/**
 * The facts of the step a beat shows. What moved is the beat's own moves; the visit it leads to is read from
 * the spans of that piece of work (`reader.caseOf`), never from a pass over the whole record. A beat that tells
 * several steps (4.6) is one stop: what the work was before its first hop and is after its last, the outcome
 * it leaves on, and the visit its last hop leads to (`beatOfStep` gives the part of one step, for its own).
 */
export function factsOf(run: FactoryRun, reader: RunReader, graph: FactoryGraph, beat: Beat): StepFacts {
  const reading = readStep(run, graph, beat, reader)
  const totals = reader.totals(beat.end)
  const facts: StepFacts = {
    clock: formatClock(run, beat.start),
    kindBefore: reading.before,
    kindAfter: reading.after,
    waited: 0,
    waitedFor: null,
    took: 0,
    by: null,
    outcome: reading.outcome,
    tone: reading.outcome === '' ? 'plain' : outcomeTone(reading.outcome),
    lap: 1,
    cost: totals.cost,
    tokens: totals.tokens,
    inside: beat.scope === '' ? null : shapeName(graph.stations.get(beat.scope)),
    calls: reading.calls,
  }
  const hop = reading.last
  if (hop === null) {
    // Nothing moves: the work is where it was, on the lap it was on.
    const resting = restingSpan(run, reader, leadOf(run, reader), beat.start)
    if (resting) facts.lap = resting.span.lap ?? 1
    return facts
  }
  // The visit asks, lets go and is held until the answer is back. Where the ask sets out in this beat (no step of
  // its own tells it), this is the stop that tells the wait: the tag, the plate and the line of facts say it.
  const times = timesOf(visitAfter(caseView(run, reader, hop.span.case), hop), (hold) => asksIn(run, graph, beat, hop, hold))
  // A call that stands in line where a person answers (an inbox, a person) waits for an answer (9.5: "Waits
  // 2.6 days for an answer"): the record says only that it waits. A reason the record does give stays.
  if (times.waitedFor === 'line' && hop.item.call && asksAPerson(hop.to)) times.waitedFor = 'answer'
  return { ...facts, ...times }
}

/**
 * True when the call a visit is held for sets out in a beat: a call that visit made (its item is the call's
 * `parent`), out of the shape the visit is at, while the hold lasts. A call a step of its own tells sets out in
 * that step's beat, and one told a stop for each call in its own.
 */
function asksIn(run: FactoryRun, graph: FactoryGraph, beat: Beat, hop: Pick<BeatHop, 'item' | 'to'>, hold: RunSpan): boolean {
  for (const id of beat.moves) {
    const span = spanOf(run, id)
    if (!span || span.kind !== 'move' || span.back === true || span.start < hold.start || span.start >= hold.end) continue
    const item = itemOf(run, span.item)
    if (item?.call === true && item.parent === hop.item.id && graph.links.get(span.at)?.from === hop.to.id) return true
  }
  return false
}

/**
 * A visit, from the spans of one item at one shape between two hops: how long it waited before the work began
 * and for what, how long the work then took and by whom, and which lap it was.
 *
 * A pause once the work has begun (a crash) is part of how long the visit took. A hold for an answer is not:
 * the work has let go and nobody works on it meanwhile, so that time is the time of whoever answers (the
 * engine's measures count what is left of such a hold as waiting, too). `tells`: says of such a hold whether it
 * is told with this visit; one that is, and lasts a minute or more, is a wait of the visit, for an answer.
 */
function timesOf(visit: readonly RunSpan[], tells?: (hold: RunSpan) => boolean): Pick<StepFacts, 'waited' | 'waitedFor' | 'took' | 'by' | 'lap'> {
  let waited = 0
  let waitedFor: StepFacts['waitedFor'] = null
  let first: RunSpan | null = null
  let last: RunSpan | null = null
  let longest = 0
  // Held for an answer between the first work of the visit and its last; and since its last work so far.
  let away = 0
  let since = 0
  for (const span of visit) {
    if (span.kind === 'work') {
      first ??= span
      last = span
      away += since
      since = 0
      continue
    }
    const length = span.end - span.start
    if (!(length > 0)) continue
    if (first !== null) {
      if (span.kind !== 'hold' || span.reason !== 'answer') continue
      since += length
      if (length < WAIT_WORTH_TELLING || tells?.(span) !== true) continue
    }
    waited += length
    if (length > longest) {
      longest = length
      // In line, unless the record says why: a hold always does, and a wait in line may (opening hours).
      waitedFor = span.reason ?? 'line'
    }
  }
  return {
    waited,
    waitedFor,
    took: first !== null && last !== null ? Math.max(0, last.end - first.start - away) : 0,
    by: first?.by ?? null,
    lap: first?.lap ?? visit[0]?.lap ?? 1,
  }
}

/**
 * What work waits for, in words, as it is said after how long ("Waits 2.6 days for an answer"): "in line", "for
 * an answer", "for opening hours". The words are the product's one table of them (`WAIT_WORDS` of
 * `src/factory/waits`: the hover on the stage and Observe's card read it too); the plate on the stage, the tab
 * and the storyboard's line of facts say it from here.
 */
export function waitWords(reason: NonNullable<StepFacts['waitedFor']>): string {
  return WAIT_WORDS[reason] ?? ''
}

/**
 * How long work waits and for what, as it is said after "Waits": "2.6 days for an answer", "3 h in line"; and
 * only how long ("1 day") where it stands in line at a waiting place or is held by that place's timer: the
 * place is its own reason. `at`: the shape it waits at. The one writer of a wait: the plate on the stage says
 * it from here, and a line of facts that says the same wait can.
 */
export function waitInWords(facts: Pick<StepFacts, 'waited' | 'waitedFor'>, at: Pick<Station, 'role'> | null | undefined): string {
  const own = at?.role === 'wait' && (facts.waitedFor === 'line' || facts.waitedFor === 'timer')
  const why = facts.waitedFor === null || own ? '' : waitWords(facts.waitedFor)
  return why === '' ? formatSpan(facts.waited) : `${formatSpan(facts.waited)} ${why}`
}

/**
 * A wait shorter than this is told only when it is as long as the visit it leads to: the minute of the one rule
 * of what is worth telling (`THRESHOLDS.standsStill`), written once for the caption and for the signs on the stage.
 */
const WAIT_WORTH_TELLING: Seconds = THRESHOLDS.standsStill

/**
 * True when the wait before a step's visit is worth a plate, a chip and "waiting" on the name tag: a minute or
 * more, or as long as the visit itself (always, where the work arrives at a place that only holds it). The ten
 * seconds an agent takes to get a computer are a fact of the step, not news. The rule is `worthTelling` of
 * `src/factory/waits`, which the stage asks for its signs: the caption and the picture tell the same waits.
 */
export function tellsWait(facts: Pick<StepFacts, 'waited' | 'took'>): boolean {
  return worthTelling(facts.waited, facts.took, WAIT_WORTH_TELLING)
}

/**
 * Where the item that entered as a piece of work rests at a moment: its latest span that is not a hop and not a
 * unit it holds elsewhere, with the visit that span is part of.
 */
function restingSpan(run: FactoryRun, reader: RunReader, caseId: number, time: Seconds): { span: RunSpan; visit: RunSpan[] } | undefined {
  if (caseId < 0) return undefined
  const spans = caseView(run, reader, caseId).byItem.get(caseId) ?? []
  let at = -1
  for (let i = 0; i < spans.length && spans[i].start <= time; i++) if (spans[i].kind !== 'move' && spans[i].via === undefined) at = i
  if (at < 0) return undefined
  const span = spans[at]
  let from = at
  while (from > 0 && spans[from - 1].kind !== 'move') from--
  let to = at
  while (to + 1 < spans.length && spans[to + 1].kind !== 'move') to++
  return { span, visit: spans.slice(from, to + 1).filter((one) => one.via === undefined && one.at === span.at) }
}

/**
 * Where the work of a case rests once everything up to `time` has happened, on which lap, and whether it is
 * still waiting there for its visit to begin (a wait worth telling, as `tellsWait` has it), with what that
 * wait is for (`null` when it does not wait). Undefined before it enters.
 */
export function restingAt(
  run: FactoryRun,
  reader: RunReader,
  caseId: number,
  time: Seconds,
): { at: string; lap: number; waiting: boolean; waitedFor: StepFacts['waitedFor'] } | undefined {
  const resting = restingSpan(run, reader, caseId, time)
  if (!resting) return undefined
  const { span, visit } = resting
  const begun = visit.some((one) => one.kind === 'work' && one.start <= time)
  const times = timesOf(visit)
  const waiting = !begun && span.kind !== 'work' && span.end > time && tellsWait(times)
  return { at: span.at, lap: span.lap ?? 1, waiting, waitedFor: waiting ? times.waitedFor : null }
}

/**
 * True when the work of a case is held for an answer at a moment, for a time worth telling (a minute or more):
 * a caller that lets go while its call is out is held, with the reason `answer`, from the moment the call
 * leaves until its answer is back. The name tag then says ", waiting for an answer" (9.5), also when the call
 * itself never stood in line: a person who is free still takes their time to answer.
 */
export function waitsForAnswer(run: FactoryRun, reader: RunReader, caseId: number, time: Seconds): boolean {
  if (caseId < 0) return false
  for (const span of caseView(run, reader, caseId).byItem.get(caseId) ?? []) {
    if (span.kind !== 'hold' || span.reason !== 'answer' || span.via !== undefined) continue
    if (span.start <= time && span.end > time) return span.end - span.start >= WAIT_WORTH_TELLING
  }
  return false
}

/**
 * What the work was, is and will become: the kinds of the item that entered, each with the moment it became
 * it. The run is worked out ahead, so the list knows what is still to come.
 */
export function lineage(run: FactoryRun, caseId: number): Array<{ kind: WorkKindId; from: Seconds }> {
  const item = itemOf(run, caseId) ?? run.items.find((other) => other.id === caseId)
  return (item?.kinds ?? []).map(([from, kind]) => ({ kind, from }))
}

/** How many people, how often: "no person touched it", "one person, once", "2 people, 3 times". */
function touchWords(touches: number, people: number | undefined): string {
  if (!(touches > 0)) return 'no person touched it'
  const times = touches === 1 ? 'once' : touches === 2 ? 'twice' : `${touches} times`
  if (people === undefined) return touches === 1 ? 'one person, once' : `people touched it ${times}`
  const count = Math.max(1, Math.min(Math.round(people), touches))
  return count === 1 ? `one person, ${times}` : `${count} people, ${times}`
}

/**
 * The one line an ending prints: "33 min, $0.54, no person touched it". The time is the lead time of the
 * totals given (left out when they have none: nothing was done), "so far" for work the run stopped before;
 * the money is left out when it reads as nothing. `people`: how many different people touched it; without it
 * the line can only say how often.
 */
export function endLine(totals: RunTotals, fate: RunItem['fate'], people?: number): string {
  const parts: string[] = []
  if (totals.leadTime) parts.push(fate === 'open' ? `${formatSpan(totals.leadTime.typical)} so far` : formatSpan(totals.leadTime.typical))
  const spent = formatMoney(totals.cost)
  if (totals.cost > 0 && spent !== '$0') parts.push(spent)
  parts.push(touchWords(totals.touches, people))
  return parts.join(', ')
}

/**
 * What one piece of work came to, as totals of its own: how long from entering to its end (to the end of the
 * run for work that was still inside), what it and its calls cost, the visits people made to it and how many
 * different people they were. In a run of one piece of work these are the run's; in a stream they are that
 * piece's and not the day's. `endLine(totals, fate, people)` says them in one line. A case the run does not
 * have: the totals of the run, nobody, still open.
 */
export function journeyOf(run: FactoryRun, reader: RunReader, caseId: number): { totals: RunTotals; people: number; fate: RunItem['fate'] } {
  const whole = reader.totals()
  const work = itemOf(run, caseId)
  if (!work || work.parent !== null) return { totals: whole, people: 0, fate: 'open' }
  const view = caseView(run, reader, caseId)
  const elapsed = Math.max(0, (work.ended ?? run.ended) - work.born)
  let cost = 0
  let tokens = 0
  for (const item of view.items) {
    cost += item.cost
    tokens += item.tokens
  }
  const visits = new Set<string>()
  const people = new Set<string>()
  for (const span of view.spans) {
    if (span.kind !== 'work' || span.by !== 'person' || span.via !== undefined) continue
    visits.add(`${span.item}|${span.at}|${span.lap ?? 1}`)
    people.add(span.at)
  }
  return { totals: { ...whole, leadTime: { typical: elapsed, slow: elapsed }, cost, tokens, touches: visits.size }, people: people.size, fate: work.fate }
}

type Band = StepRow['band']

/** What a list calls a step that is told with the step before it: its title, else its hops in words, each shape as it is worn at the beat. */
function foldedTitle(graph: FactoryGraph, step: ScenarioStep, worn: NamesWorn): string {
  return (step.title ?? '').trim() || hopsInWords(graph, step.hops ?? [], worn) || 'A step with no connector'
}

/**
 * One row for each beat: the number, the title (the step's, else the first words of its caption), the caption
 * as the stage shows it, the facts, the band over the card and why the step cannot happen. The band "Inside …"
 * and the steps told with the first name each shape as it is worn at the beat, as the caption does. `problems`: what is
 * wrong with the scenario, as the engine's `checkScenario` found it or as advice says it (`useRun.advice`): a
 * problem of the engine's and a finding of advice's both fit, whatever the code.
 */
export function rowsOf(
  doc: ArchDocument,
  graph: FactoryGraph,
  run: FactoryRun,
  reader: RunReader,
  scenario: Scenario,
  beats: readonly Beat[],
  problems: readonly (Omit<FactoryProblem, 'code'> & { code: string })[],
): StepRow[] {
  const sentences = new Map<ID, string>()
  for (const problem of problems) {
    if (problem.code !== 'stepCannotHappen' && problem.code !== 'stepWithoutConnector') continue
    if (!('scenario' in problem.at) || problem.at.step === undefined || problem.at.scenario !== scenario.id) continue
    if (!sentences.has(problem.at.step)) sentences.set(problem.at.step, problem.say)
  }
  const root = flattenToRoot(doc)
  const layers = new Map(root.layers.map((layer) => [layer.id, layer]))
  const bandOfNode = (nodeId: ID | undefined): Band | null => {
    const node = nodeId === undefined ? undefined : root.nodes[nodeId]
    const layer = node ? layers.get(node.layerId) : undefined
    return layer ? { label: layer.name, color: layer.color, inside: false } : null
  }

  const rows: StepRow[] = []
  let band: Band = { label: '', color: null, inside: false }
  beats.forEach((beat, index) => {
    const steps = stepsOf(scenario, beat)
    const caption = captionFor(doc, graph, run, scenario, beat, { reader, beats })
    const reading = readStep(run, graph, beat, reader)
    const worn = namesWornAt(scenario, beats, beat.index)
    if (beat.scope !== '') band = { label: `Inside ${nameWorn(graph.stations.get(beat.scope), worn)}`, color: null, inside: true }
    else {
      // The layer the step arrives on; a step that did not happen, by the connector it names; a caption, by what it points at.
      const named = steps[0]?.hops?.[0]
      const link = named && named.diagram === undefined ? graph.links.get(named.edge) : undefined
      const arrives = reading.hop?.to.nodeId ?? (link ? graph.stations.get(named?.back ? link.from : link.to)?.nodeId : undefined) ?? workOf(beat).nodes[0]
      // A caption that points at nothing stays on the band of the step before it, unless that was inside a shape.
      band = bandOfNode(arrives) ?? (band.inside ? { label: '', color: null, inside: false } : band)
    }
    let problem: string | null = null
    for (const step of steps) problem ??= sentences.get(step.id) ?? null
    rows.push({
      index: beat.index,
      number: index + 1,
      steps: steps.map((step) => step.id),
      title: caption.title ?? firstWords(caption.text),
      say: caption.text,
      folded: steps.slice(1).map((step) => ({ id: step.id, title: foldedTitle(graph, step, worn) })),
      tone: caption.tone,
      facts: factsOf(run, reader, graph, beat),
      band,
      problem,
    })
  })
  return rows
}
