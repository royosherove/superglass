import { isBadOutcome, isTour } from '../../model/factory'
import { newId } from '../../model/ids'
import type {
  FactoryRun,
  ID,
  LinkId,
  LinkRole,
  NodeRef,
  RunItem,
  RunSpan,
  Scenario,
  ScenarioStart,
  ScenarioStep,
  Seconds,
  StationId,
  StepHop,
  WorkKindId,
} from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { passedOver } from '../engine/passedOver'
import { copiesOf, endOf, hopAlong, hopsIn, refOf, startOf, stationAt, stepsIn, travels } from '../engine/toldSteps'
import type { Beat, FactoryGraph, Link, RunReader, Station } from '../engine/types'
import { outcomeWords } from '../words'

/**
 * The path of a story as plain data (docs/design/ai-factory-story.md, 4.2, 4.4, 4.5): where the told work is,
 * the connectors that lead on from there, the shortest chain to a shape further away, the path the work finds
 * by itself kept as steps, and the edits of the list of steps. Pure: nothing here mutates what it is given.
 *
 * One condition rules this file: it never offers a step the engine would refuse. `recordingWays` therefore follows
 * what the engine does with a step (`src/factory/engine/told.ts` and the visit in `simulate.ts`), not only
 * what the drawing allows, and path.test.ts takes every way it offers and runs it.
 */

/**
 * A way a story that is being recorded can go on from where the work is: the steps it would add, and how it
 * reads in a list. Recording's own (docs/design/ai-factory-spec.md, 9.10):
 * `WayOn` and `waysOn` name the engine's alone (`src/factory/engine/ways.ts`, four kinds, one hop each); this
 * one also knows a chain to a shape further away, a hand-off taken against its arrow and the way into a
 * shape's diagram, which recording by clicking stands on.
 */
export interface RecordingWay {
  /** The steps it would add: one, or one for each hop of a chain. */
  hops: StepHop[][]
  to: NodeRef
  role: LinkRole
  /** The outcome the first connector asks for; '' for none. */
  on: string
  /** 'next': one connector away. 'nested': out of a shape the last step called. 'route': a chain. 'back': against an arrow. 'newWork': from a source. 'inside': into the shape's diagram. */
  kind: 'next' | 'nested' | 'route' | 'back' | 'newWork' | 'inside'
  /** As listed: "Pull request", "Coding agent, on failed", "through Slack". */
  label: string
}

/** What the walker of a path tells the writer of a caption about the step it describes (`describeStep` of captions.ts takes it). */
export interface StepContext {
  /** The kind of the work before the hop, and after it. A call: the kind of the call. */
  before: WorkKindId
  after: WorkKindId
  /** The first step of the story, where its hop brings the work in out of a source (`comesIn`): the first row of 9.6. */
  first?: boolean
  /** The work has been at the shape it goes to. */
  been?: boolean
  /** The step before was a call into the shape this call leaves. */
  passedOn?: boolean
  /** The name of the shape whose diagram the step is the first in. */
  inside?: string
}

/* ------------------------------------------------------------ the list of steps */

/** The steps put in after the step at `after` (-1 = before the first; past the last = at the end). */
export function insertSteps(scenario: Scenario, after: number, steps: readonly ScenarioStep[]): Scenario {
  if (steps.length === 0) return scenario
  const list = stepsIn(scenario)
  const at = Number.isFinite(after) ? Math.min(list.length, Math.max(0, Math.floor(after) + 1)) : list.length
  return { ...scenario, steps: [...list.slice(0, at), ...steps, ...list.slice(at)] }
}

/** One step put in after the step at `after` (-1 = before the first; past the last = at the end). */
export function insertStep(scenario: Scenario, after: number, step: ScenarioStep): Scenario {
  return insertSteps(scenario, after, [step])
}

/** Without the steps with these ids. The same object when none of them is in it. */
export function removeSteps(scenario: Scenario, ids: readonly ID[]): Scenario {
  const gone = new Set(ids)
  const list = stepsIn(scenario)
  const steps = list.filter((step) => !gone.has(step.id))
  return steps.length === list.length ? scenario : { ...scenario, steps }
}

/** The step one place earlier (-1) or later (1); the same object when it cannot move. */
export function moveStep(scenario: Scenario, id: ID, by: -1 | 1): Scenario {
  const list = stepsIn(scenario)
  const from = list.findIndex((step) => step.id === id)
  const to = from + (by < 0 ? -1 : 1)
  if (from < 0 || to < 0 || to >= list.length) return scenario
  const steps = [...list]
  steps[from] = list[to]
  steps[to] = list[from]
  return { ...scenario, steps }
}

/** Keeps steps 0 … index (-1: none). The same object when nothing comes after. */
export function cutAfter(scenario: Scenario, index: number): Scenario {
  const list = stepsIn(scenario)
  const keep = Number.isFinite(index) ? Math.max(0, Math.floor(index) + 1) : list.length
  return keep >= list.length ? scenario : { ...scenario, steps: list.slice(0, keep) }
}

/** A caption with nothing moving, pointing at a shape when one is given. */
export function noteStep(at?: NodeRef, say?: string): ScenarioStep {
  const step: ScenarioStep = { id: newId('st'), hops: [], say: say ?? '' }
  if (at) step.at = at.diagram === undefined ? { node: at.node } : { node: at.node, diagram: at.diagram }
  return step
}

/** One step for each entry of `way.hops`, each with a new id and an empty caption. */
export function stepsFor(way: RecordingWay): ScenarioStep[] {
  return way.hops.map((hops) => ({ id: newId('st'), hops: hops.map((hop) => ({ ...hop })), say: '' }))
}

/**
 * The document's steps a beat shows, in the order of the scenario: those the engine names in `beat.steps`
 * when it folds several into one stop, else the one in `beat.step`; `[]` for a path the work finds by itself.
 */
export function stepsOf(scenario: Scenario, beat: Beat): ScenarioStep[] {
  const folded = (beat as Beat & { steps?: readonly ID[] }).steps
  const ids = new Set<ID>(Array.isArray(folded) && folded.length > 0 ? folded : [])
  if (beat.step !== undefined) ids.add(beat.step)
  if (ids.size === 0) return []
  return stepsIn(scenario).filter((step) => ids.has(step.id))
}

const firstStart = (scenario: Scenario): ScenarioStart | undefined => (scenario.starts ?? [])[0]

/**
 * What the lead is called; '' when it has no name of its own. The name is on the start of the lead
 * (docs/design/ai-factory-spec.md, 3.1: `starts[0].label`); a story written before starts carried it has it on
 * its first hop, and is read there while no start says one.
 */
export function workName(scenario: Scenario): string {
  const start = firstStart(scenario)
  if (start && typeof start.label === 'string' && start.label.trim() !== '') return start.label.trim()
  const moving = stepsIn(scenario).find((step) => hopsIn(step).length > 0)
  return moving?.hops[0].label?.trim() ?? ''
}

/**
 * The scenario with its lead called that ('' takes the name away), on the start of the lead. The same object
 * when nothing changes, and for a tour: it has no lead, and a start would send work.
 *
 * A scenario that lists no start gets one: the lead, where the engine starts it anyway (R3: at the shape the
 * first step that moves leaves, else at the graph's first entry, at 0), so the run is the same and the name has
 * a place before the first step is told. That needs the graph. Without one a story is named where stories
 * written before have it, on its first hop, and a scenario with no step that moves is given back as it is.
 * A name on the first hop is taken off once the start carries one: the engine would call the work by it again
 * from that hop on.
 */
export function withWorkName(scenario: Scenario, name: string, graph?: FactoryGraph): Scenario {
  if (isTour(scenario)) return scenario
  const text = name.replace(/\s+/g, ' ').trim().slice(0, FACTORY_LIMITS.startLabel).trimEnd()
  const list = stepsIn(scenario)
  const at = list.findIndex((step) => hopsIn(step).length > 0)
  const onHop = at >= 0 ? list[at].hops[0].label : undefined
  const start = firstStart(scenario)

  let starts = scenario.starts
  if (start) {
    if ((start.label ?? '') !== text) {
      const named: ScenarioStart = { ...start }
      if (text === '') delete named.label
      else named.label = text
      starts = [named, ...scenario.starts.slice(1)]
    }
  } else if (text !== '') {
    const entry = graph ? leadEntry(graph, scenario) : undefined
    if (entry) starts = [{ at: refOf(entry), when: 0, label: text }]
    else if (graph !== undefined || at < 0) return scenario
    else {
      // No graph to say where the lead starts: the name stays where a story written before has it.
      if ((onHop ?? '') === text) return scenario
      const steps = [...list]
      steps[at] = { ...list[at], hops: [{ ...list[at].hops[0], label: text }, ...list[at].hops.slice(1)] }
      return { ...scenario, steps }
    }
  }

  let steps = scenario.steps
  if (onHop !== undefined) {
    const hop: StepHop = { ...list[at].hops[0] }
    delete hop.label
    steps = [...list]
    steps[at] = { ...list[at], hops: [hop, ...list[at].hops.slice(1)] }
  }
  if (starts === scenario.starts && steps === scenario.steps) return scenario
  return { ...scenario, starts, steps }
}

/** The piece of work a story follows: the `case` of the first item with no parent; -1 for none. */
export function leadCase(run: FactoryRun): number {
  for (const item of run.items ?? []) if (item.parent === null) return item.case
  return -1
}

/* ------------------------------------------------------------ reading the graph */

/** The hand-offs that arrive at each shape of a graph, in the order they were drawn. Made once for a graph: its connectors do not change once it is made. */
const arrivingByGraph = new WeakMap<FactoryGraph, Map<StationId, Link[]>>()

function arrivingIn(graph: FactoryGraph): Map<StationId, Link[]> {
  let arriving = arrivingByGraph.get(graph)
  if (!arriving) {
    arriving = new Map()
    for (const link of graph.links.values()) {
      if (link.role !== 'flow') continue
      const list = arriving.get(link.to)
      if (list) list.push(link)
      else arriving.set(link.to, [link])
    }
    arrivingByGraph.set(graph, arriving)
  }
  return arriving
}

function nameOf(station: Station | undefined): string {
  return station?.label.trim() || 'a shape with no name'
}

/**
 * A shape as a hop names it: its diagram and its node, the same for every shape that opens the diagram it is in.
 * A step inside a diagram names the connector in all of them, and the engine reads a later step by that name
 * (`hopsFrom` in told.ts), so whatever is remembered about "a shape the story has used" is kept under this.
 */
function namedAs(graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  return station ? `${station.diagram ?? ''}|${station.nodeId}` : id
}

/** "A", "A and B", "A, B and C"; from four on the first two and how many more. */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`
}

/* ------------------------------------------------------------ where the work is */

/** The graph a reader was made with, when it keeps one (the engine's does): what tells which shape a connector ends at. */
function graphBehind(reader: RunReader): FactoryGraph | undefined {
  const graph = (reader as { graph?: unknown }).graph as FactoryGraph | undefined
  return graph && graph.links instanceof Map && graph.stations instanceof Map ? graph : undefined
}

/**
 * The last span of the record that has happened once a beat has played: its last move, or for a caption the
 * last move of the steps before it (-1: nothing has moved yet). Null for a beat this reader does not know.
 */
function lastMoveBy(reader: RunReader, beat: Beat): number | null {
  const lastOf = (moves: readonly number[]): number => {
    let last = -1
    for (const id of moves) if (id > last) last = id
    return last
  }
  if (beat.moves.length > 0) return lastOf(beat.moves)
  const beats = reader.beats()
  const same = beats[beat.index]
  if (!same || same.step !== beat.step || same.start !== beat.start) return null
  for (let i = beat.index - 1; i >= 0; i--) if (beats[i].moves.length > 0) return lastOf(beats[i].moves)
  return -1
}

/**
 * The shapes the piece of work and its parts (not its calls) rest at once everything up to `until` has
 * happened: one, several after a split, none when it has not begun, has become part of other work, or is
 * stuck for good. From `reader.caseOf(caseId)`.
 *
 * `until` is a moment, or a beat of `reader.beats()`: "once this stop has played". Give the beat when you have
 * one. A hop takes no time, so two steps can fall on one moment (work goes straight through a shape that takes
 * no time), and then only the beat says which of them has happened.
 *
 * Work whose journey has ended is still at the shape it ended at: a story ends where its steps end (T6), and
 * goes on from there when a step is added. Work that is still open when the run stopped and never moves again
 * (a shape that never opens, a batch that never fills, a run whose time was up) is left out: the engine cannot
 * take it on from there. Work inside a shape with a diagram is at the inner shape it rests at.
 *
 * With one exception (docs/design/ai-factory-spec.md, 4.6, T7): a story that stays outside a shape lets the
 * diagram inside it run by itself, and the record then has the work somewhere in there, where no step followed
 * it. The story is still at that shape, and goes on from it by a hand-off out of the shape or by the first step
 * inside. Such work is said to be where it came in, at the way into the diagram: where it stood before T7, and
 * where `recordingWays` and `clickOn` take a story inside from. A hop inside counts as told when the step it
 * carries names its connector; in a run no story tells, the work is where the record has it.
 *
 * `graph`: the factory the run was made on. Without it the reader's own is used when it keeps one, and else a
 * hop is read by where the work rests next (and nothing can be said of T7).
 */
export function whereIsTheWork(run: FactoryRun, reader: RunReader, caseId: number, until: Seconds | Beat, graph?: FactoryGraph): StationId[] {
  const { items, spans } = reader.caseOf(caseId)
  if (items.length === 0) return []
  const drawn = graph ?? graphBehind(reader)
  const links = drawn?.links

  /** What has happened: the spans up to this id, begun by this moment. */
  let lastId = Infinity
  let lastTime: Seconds
  if (typeof until === 'number') {
    if (Number.isNaN(until)) return []
    lastTime = until
  } else {
    const last = lastMoveBy(reader, until)
    lastTime = until.start
    if (last !== null) {
      lastId = last
      if (last >= 0) lastTime = Math.max(lastTime, run.spans[last]?.start ?? lastTime)
    }
  }

  interface Trace {
    item: RunItem
    first: RunSpan | null
    last: RunSpan | null
    /** Where it rests after `last`, until it moves again. */
    rests: RunSpan[]
    movesLater: boolean
    /** Every span of it, in the order of the record. */
    all: RunSpan[]
  }
  const happened = (span: RunSpan): boolean => span.id <= lastId && span.start <= lastTime
  const traces = new Map<number, Trace>()
  for (const item of items) if (!item.call) traces.set(item.id, { item, first: null, last: null, rests: [], movesLater: false, all: [] })
  for (const span of spans) {
    const trace = traces.get(span.item)
    // A unit in use is a span at the shape that lends it: the work is not there.
    if (!trace || span.via !== undefined) continue
    trace.all.push(span)
    if (trace.first === null) trace.first = span
    if (happened(span)) {
      trace.last = span
      trace.rests = []
    } else if (span.kind === 'move') trace.movesLater = true
    else if (!trace.movesLater) trace.rests.push(span)
  }

  const endOfMove = (span: RunSpan, arriving: boolean): StationId | null => {
    const link = links?.get(span.at)
    if (!link) return null
    return arriving !== !!span.back ? link.to : link.from
  }

  /** What happened to a piece of work: its own spans, after those of the work it was copied from up to then. */
  const historyOf = (trace: Trace, depth = 0): RunSpan[] => {
    const parent = trace.item.parent === null || depth > 32 ? undefined : traces.get(trace.item.parent)
    if (!parent) return trace.all
    const born = trace.all[0]?.id ?? Infinity
    return [...historyOf(parent, depth + 1).filter((span) => span.id < born), ...trace.all]
  }
  const stepsById = new Map<ID, ScenarioStep>()
  for (const step of run.scenario?.steps ?? []) stepsById.set(step.id, step)
  /** A hop the story itself tells (the step it carries names its connector), or a hop of a run no story tells: the work is where the record has it. */
  const followed = (span: RunSpan): boolean => {
    const step = span.step === undefined ? undefined : stepsById.get(span.step)
    const link = links?.get(span.at)
    if (!step || !link) return true
    return hopsIn(step).some((hop) => hop.edge === link.edgeId && (hop.diagram ?? null) === link.diagram)
  }
  /**
   * T7: work the record has inside a shape, where no step has moved it since it came through the door, is at the
   * way in it took (the entry its first span in there is at; else the first way in). The outermost such shape
   * says: a story that never went into Outer agent has not gone into what is inside it either.
   *
   * Null for a part the inside made while it ran by itself (a split in there) once the piece that came through the
   * door has gone on from the shape: the story took the work on, and what the inside left behind is not the
   * story's to take anywhere.
   */
  const whereTheStoryHasIt = (place: StationId, history: readonly RunSpan[], item: RunItem): StationId | null => {
    for (let slash = place.indexOf('/'); slash >= 0; slash = place.indexOf('/', slash + 1)) {
      const door = place.slice(0, slash)
      const within = `${door}/`
      let cameIn = -1
      for (let i = history.length - 1; i >= 0; i--) {
        const span = history[i]
        if (!happened(span)) continue
        if (!span.at.startsWith(within)) cameIn = i
        if (cameIn >= 0 || (span.kind === 'move' && followed(span))) break
      }
      // It was told in there, or it never came through the door (a scenario can start work inside a shape).
      if (cameIn < 0) continue
      const through = history[cameIn]
      if (through.item !== item.id) {
        const gone = (traces.get(through.item)?.all ?? []).some((span) => span.id > through.id && happened(span) && span.at !== door && !span.at.startsWith(within))
        if (gone) return null
      }
      const entries = drawn?.stations.get(door)?.inner?.entries ?? []
      let first: StationId | undefined
      for (let i = cameIn + 1; i < history.length && first === undefined; i++) {
        const span = history[i]
        if (span.at.startsWith(within)) first = span.kind === 'move' ? links?.get(span.at)?.from : span.at
      }
      if (first !== undefined && (entries.length === 0 || entries.includes(first))) return first
      return entries.find((entry) => history.some((span) => span.at === entry)) ?? entries[0] ?? first ?? place
    }
    return place
  }

  const out: StationId[] = []
  for (const trace of traces.values()) {
    const { item, first, last } = trace
    if (item.fate === 'merged' && item.ended !== null && item.ended <= lastTime) continue
    if (item.ended === null && !trace.movesLater) continue
    let place: StationId | null = null
    if (last !== null) place = last.kind === 'move' ? (endOfMove(last, true) ?? trace.rests[0]?.at ?? null) : last.at
    else if (lastId !== Infinity && item.parent === null && item.born <= lastTime && first !== null) {
      // A stop before anything has moved, and the work is in the factory: it is where it came in.
      place = first.kind === 'move' ? endOfMove(first, false) : first.at
    }
    if (place === null) continue
    // It went into the diagram inside the shape it arrived at: it is at the inner shape it rests at.
    for (const rest of trace.rests) if (rest.at.startsWith(`${place}/`)) place = rest.at
    // It ran the inside of a shape by itself while the story stayed outside (T7): the story has it at the way in.
    if (links && place.includes('/')) {
      const told = whereTheStoryHasIt(place, historyOf(trace), item)
      if (told === null) continue
      place = told
    }
    if (!out.includes(place)) out.push(place)
  }
  return out
}

/* ------------------------------------------------------------------- ways on */

function wayAlong(graph: FactoryGraph, link: Link, kind: RecordingWay['kind'], back = false): RecordingWay {
  const from = graph.stations.get(back ? link.to : link.from)
  const to = graph.stations.get(back ? link.from : link.to) as Station
  const on = back ? '' : link.on
  let label = nameOf(to)
  if (kind === 'nested' || kind === 'newWork') label += `, from ${nameOf(from)}`
  if (on !== '') label += `, on ${outcomeWords(on)}`
  return { hops: [[hopAlong(link, back)]], to: refOf(to), role: link.role, on, kind, label }
}

/** How deep the calls a called shape makes by itself are read from the drawing; deeper, or round in a circle, the answer is not known. */
const CALLS_DEEP = 8

/** The hand-offs that take work a shape passes on by itself: those for `done`, else those that ask for nothing (R11). */
function passesOnBy(graph: FactoryGraph, station: Station): Link | undefined {
  const flows = station.flows.map((id) => graph.links.get(id) as Link)
  let ways = flows.filter((link) => link.on === 'done')
  if (ways.length === 0) ways = flows.filter((link) => link.on === '')
  let way = ways[0]
  for (const one of ways) if (one.share > way.share) way = one
  return way
}

/**
 * How a told call that rests at a shape is answered (R9, R10): the first outcome of the shape that works on it,
 * a waiting place passing it on to whoever serves it. Null when that cannot be said from the drawing: a diagram
 * inside, a wait that can run out, a call into a source, calls that go round in a circle.
 *
 * The shape that works on it makes every call its own connectors ask for, whether a step names them or not (T3,
 * docs/design/ai-factory-spec.md, 4.6), as a single piece of work makes them (R9: a call made in under half of
 * the visits is not made). An answer to one of those that is bad, or that the shape has a hand-off for, ends its
 * visit and is its own answer (R10): a reviewer behind an inbox who rejects, a circle of calls that gives up.
 */
function answerAt(graph: FactoryGraph, place: StationId, depth = 0): string | null {
  let station = graph.stations.get(place)
  for (let hops = 0; hops < 32; hops++) {
    if (!station || station.inner || station.role === 'source' || station.role === 'none') return null
    if (station.patience > 0 || station.holds > 0 || station.gathers > 1 || station.joins) return null
    if (station.role === 'work') {
      for (const id of station.calls) {
        const link = graph.links.get(id)
        if (!link || link.share < 0.5 || link.times < 1) continue
        if (depth >= CALLS_DEEP) return null
        const answer = answerAt(graph, link.to, depth + 1)
        if (answer === null) return null
        if (stopsOn(graph, station, answer)) return answer
      }
      return Object.keys(station.outcomes)[0] ?? 'done'
    }
    const way = passesOnBy(graph, station)
    if (!way) return 'done'
    station = graph.stations.get(way.to)
  }
  return null
}

/** The shapes a call that rests at a shape is passed on to by itself, until one works on it: a waiting place hands it to whoever serves it (R9). */
function servesFrom(graph: FactoryGraph, place: StationId): StationId[] {
  const out: StationId[] = []
  let station = graph.stations.get(place)
  // Only a shape that works on a call answers it: a waiting place, and a source a call was sent into, pass it on.
  for (let hops = 0; hops < 32 && station && (station.role === 'wait' || station.role === 'source'); hops++) {
    const way = passesOnBy(graph, station)
    if (!way || out.includes(way.to)) break
    out.push(way.to)
    station = graph.stations.get(way.to)
  }
  return out
}

/** A visit stops making calls on an answer that is bad or that the shape has a hand-off for (R10). Null: not known. */
function stopsOn(graph: FactoryGraph, station: Station | undefined, answer: string | null): boolean {
  if (answer === null || !station) return true
  if (isBadOutcome(answer)) return true
  return station.flows.some((id) => graph.links.get(id)?.on === answer)
}

/** A call the story has made and that is still being served: where it rests, and whether that shape can still call. */
interface OpenCall {
  caller: StationId
  place: StationId
  /** The shape it rests at has had an answer that ends its calls; `answer` is then what it answers itself. */
  stopped: boolean
  answer?: string | null
}

/** Where the scenario starts its first piece of work, when it says. */
function startStation(graph: FactoryGraph, scenario: Scenario): Station | undefined {
  let first: ScenarioStart | undefined
  for (const start of scenario.starts ?? []) if (start?.at && (!first || (start.when ?? 0) < (first.when ?? 0))) first = start
  return first ? stationAt(graph, first.at) : undefined
}

/**
 * Where the engine starts the lead of a scenario that lists no start (R3; `opening` in told.ts and the arrival
 * at 0 in simulate.ts): at the shape the first step that moves leaves, else at the graph's first entry.
 * Undefined when there is neither, and when a start written there would not be read as that shape (a copy
 * behind the second door of a diagram several shapes open): the run would not be the same.
 */
function leadEntry(graph: FactoryGraph, scenario: Scenario): Station | undefined {
  let opening: Station | undefined
  for (const step of stepsIn(scenario)) {
    for (const hop of hopsIn(step)) {
      const link = copiesOf(graph, hop).find(travels)
      if (link) opening = graph.stations.get(startOf(link, hop))
      if (opening) break
    }
    if (opening) break
  }
  const first = graph.entries[0]
  const entry = opening ?? (first === undefined ? undefined : graph.stations.get(first))
  if (!entry || entry.role === 'none') return undefined
  return stationAt(graph, refOf(entry)) === entry ? entry : undefined
}

/** The connector a hop names, when work travels it: its copy in the main diagram, or the first of those behind the doors of the diagram it is in. */
export function linkOfHop(graph: FactoryGraph, hop: StepHop): Link | undefined {
  return copiesOf(graph, hop).find(travels)
}

/**
 * True for a hand-off that brings work into the factory: taken along its arrow, out of a shape that starts work
 * (a source, or the shape that stands in as one where a drawing has none: the graph gives it that role). The
 * first row of 9.6, "A request comes in at Chat message and goes to Slack.", is of "the first hop, out of a
 * source". A story that starts its work at any other shape tells its first hop as the hop it is, so the outcome
 * it is taken on is said ("Passed at CI pipeline. The pull request goes on to Reviewer agent.") and the shape
 * that worked on it hands it on ("Coding agent hands it on to Pull request, as a pull request.").
 */
export function comesIn(graph: FactoryGraph, link: Link, back = false): boolean {
  return link.role === 'flow' && !back && graph.stations.get(link.from)?.role === 'source'
}

/**
 * The ways the story can go on once step `afterStep` has happened (-1: before the first), with the work at
 * the shapes of `at` (`whereIsTheWork`), in the order of the design's 4.4, rule 4:
 *
 * 1. hand-offs out of each shape the work is at, and out of the shapes whose diagram it is inside;
 * 2. calls out of each shape it is at;
 * 3. calls out of a shape a call of the story is being served at: the one step `afterStep` called first, then
 *    those that called it (kind `'nested'`, T3);
 * 4. hand-offs out of a waiting place that step called: someone picks the call up (kind `'nested'`);
 * 5. for a shape with a diagram inside: the connectors out of the inner shape the work goes in at (kind `'inside'`);
 * 6. hand-offs that arrive where the work is, or at a shape whose diagram it is inside, taken against their arrow
 *    (kind `'back'`);
 * 7. hand-offs out of a source of the main diagram no told work is at (kind `'newWork'`, T5).
 *
 * Never a relation or a `uses` connector. What is offered is judged for the story up to step `afterStep`: each
 * way, put in after that step with the steps after it cut, is a step the engine takes. Before the first hop of
 * a story the work is where the scenario starts it, whatever `at` says; a story that has begun and whose work
 * is nowhere (`at` is empty) cannot go on, and nothing is offered.
 *
 * Left out, because the engine would refuse them:
 * - a call out of a source the work came in at, out of a waiting place, out of a shape with a diagram inside
 *   (its inside is what runs), out of a shape the work has come to more often than its laps allow or whose line
 *   can run out, and out of a shape whose visit an answer has already ended (R10: the answer of a called shape is
 *   read through the calls that shape makes by itself, T3; where it cannot be read, the visit counts as ended);
 * - a hand-off out of a waiting place into a shape that never opens;
 * - with several ways into a diagram: the first step inside, unless `at` names the inner shape the work went in
 *   at (`whereIsTheWork` does);
 * - whatever the engine, asked, does not take. Where whose turn it is decides, the drawing cannot say, so the
 *   way is tried on the engine (the story cut after `afterStep` with the way put in) and offered when the engine
 *   takes it and passes over nothing it took before: a call out of a shape that has already served a call of
 *   the story, or that several pieces of told work have come to; anything out of an inner shape the work has
 *   left a diagram from; and every way while several pieces of told work are about (the parts of a split, a
 *   second piece sent from a source). Everything else is read from the drawing.
 * A zone that has spent its budget and a scenario's own changes are not seen here: they are the run's.
 */
export function recordingWays(graph: FactoryGraph, scenario: Scenario, afterStep: number, at: readonly StationId[]): RecordingWay[] {
  const steps = stepsIn(scenario)
  const last = Number.isFinite(afterStep) ? Math.min(steps.length - 1, Math.floor(afterStep)) : steps.length - 1
  const arriving = arrivingIn(graph)

  let begun = false
  for (let i = 0; i <= last; i++) if (hopsIn(steps[i]).some((hop) => copiesOf(graph, hop).some(travels))) begun = true
  const start = begun ? undefined : startStation(graph, scenario)

  const places: Station[] = []
  for (const id of start ? [start.id] : at) {
    const station = graph.stations.get(id)
    if (station && station.role !== 'none' && !places.includes(station)) places.push(station)
  }
  const here = new Set(places.map((station) => station.id))
  // A story that has begun and whose work is nowhere (it is stuck for good, or has become part of other work) cannot go on.
  if (begun && places.length === 0) return []

  /**
   * The copy of the connector a hop names that the story is at when the step is told: one that starts where told
   * work or a call is then, as the steps before it say. Only when they do not say is it the one that starts where
   * the work is now (`at`): that is where the work is after the last step, not where it was at an earlier one, and
   * a step told behind one door of a diagram must not be read as a step behind the door the work is in now.
   */
  const linkOf = (hop: StepHop, near: (id: StationId) => boolean): Link | undefined => {
    const copies = copiesOf(graph, hop).filter(travels)
    return copies.find((link) => near(startOf(link, hop))) ?? copies.find((link) => here.has(startOf(link, hop))) ?? copies[0]
  }

  /* The calls of the story that are still being served, and the shapes whose visit an answer has ended. */
  let open: OpenCall[] = []
  const ended = new Set<StationId>()
  const leftFrom = new Set<string>()
  /** An inner shape as a hop names it: the same for every shape that opens the diagram it is in, since a step inside names them all. */
  const innerKey = (id: StationId): string => namedAs(graph, id)
  /** The shapes that have served a call of the story that is over, and every shape a call of the story has come to. */
  const served = new Set<StationId>()
  const called = new Set<StationId>()
  /** A call of the story comes to a shape, and to whoever a waiting place passes it on to by itself. */
  const callAt = (place: StationId): void => {
    for (const id of [place, ...servesFrom(graph, place)]) {
      if (called.has(id)) served.add(id)
      called.add(id)
      // A call into a shape with a diagram inside goes in, and comes out from the way in.
      for (const entry of graph.stations.get(id)?.inner?.entries ?? []) leftFrom.add(innerKey(entry))
    }
  }
  /** Where the work rests inside each shape whose diagram it is in (null: at one of several ways in), and the inner shapes it has come out from. */
  const resting = new Map<StationId, StationId | null>()
  /** The story has made its first hop or call: the work is in the factory. */
  let opened = false
  /**
   * Where every piece of told work rests, as the hops of the story so far say: the lead, its parts, and the
   * pieces of work a step sent from a source (T5). Two at one shape get in each other's way (see `crowded`).
   */
  const spots: StationId[] = []
  /** The split each of them is a part of; 0 for work that is whole. */
  const partOf: number[] = []
  let splitsMade = 0
  const past = new Set<StationId>()
  /** How often told work has come to each shape, and whether the story has had more than one piece of told work at once. */
  const cameTo = new Map<StationId, number>()
  let several = false
  const came = (id: StationId, split = 0): void => {
    spots.push(id)
    partOf.push(split)
    cameTo.set(id, (cameTo.get(id) ?? 0) + 1)
    if (spots.length > 1) several = true
  }
  const firstSpot = (): void => {
    if (opened) return
    opened = true
    const first = startStation(graph, scenario)
    if (first) came(first.id)
  }
  /**
   * Takes the piece of work that a hop starting at a shape moves: one that is there, inside it, or at the door of
   * the diagram the shape is in. Returns the split it is a part of; -1 when no told work is there.
   */
  const lift = (from: StationId): number => {
    let at = spots.indexOf(from)
    if (at < 0) at = spots.findIndex((spot) => spot.startsWith(`${from}/`) || from.startsWith(`${spot}/`))
    if (at < 0) return -1
    const [split] = partOf.splice(at, 1)
    spots.splice(at, 1)
    // Work that stays behind where other told work left by a hand-off is past its calls: its visit took that step for its own way on.
    if (spots.includes(from)) past.add(from)
    else past.delete(from)
    return split
  }
  const drop = (to: Station, split: number): void => {
    // The parts of one split that come together at a join are one piece of work again.
    if (to.joins && split > 0 && spots.some((spot, at) => spot === to.id && partOf[at] === split)) return
    came(to.id, split)
  }
  const mainSource = (id: StationId): boolean => graph.stations.get(id)?.role === 'source' && graph.stations.get(id)?.parent === null
  /**
   * The calls from `depth` up have been answered, the last made first. An answer that ends the calls of whoever
   * asked is noted on the call below when that is who asked, else in `stopped`: a shape the work is at.
   * Returns the calls that are still open, as copies. `done` takes the shapes that served the calls now over.
   */
  const settle = (calls: readonly OpenCall[], depth: number, stopped: Set<StationId>, done?: Set<StationId>): OpenCall[] => {
    const all = calls.map((call) => ({ ...call }))
    for (let i = all.length - 1; i >= depth; i--) {
      const call = all[i]
      if (done) {
        for (const id of [call.place, ...servesFrom(graph, call.place)]) {
          done.add(id)
          // A call into a shape with a diagram inside went in and came out from the way in.
          for (const entry of graph.stations.get(id)?.inner?.entries ?? []) leftFrom.add(innerKey(entry))
        }
      }
      // A shape whose calls an answer ended answers with that answer itself (R10).
      const answer = call.stopped ? (call.answer ?? null) : answerAt(graph, call.place)
      if (!stopsOn(graph, graph.stations.get(call.caller), answer)) continue
      const asker = i > 0 && all[i - 1].place === call.caller ? all[i - 1] : undefined
      if (asker) {
        asker.stopped = true
        asker.answer = answer
      } else stopped.add(call.caller)
    }
    return all.slice(0, depth)
  }
  /** The copy of its connector each hand-off of the story was told along: a step inside a diagram names the connector behind every door. */
  const toldAlong = new Map<StepHop, Link>()
  /** The work, or a part of it, has travelled a hand-off. */
  const moved = (link: Link, hop: StepHop): void => {
    const from = graph.stations.get(startOf(link, hop))
    const to = graph.stations.get(endOf(link, hop))
    if (!from || !to) return
    toldAlong.set(hop, link)
    ended.delete(from.id)
    ended.delete(to.id)
    if (from.inner) {
      // It comes out of the diagram inside: from the inner shape it rested at, or from the way in.
      let inner = resting.get(from.id)
      for (let deeper = inner ? resting.get(inner) : undefined; inner && deeper; deeper = resting.get(deeper)) inner = deeper
      if (inner) leftFrom.add(innerKey(inner))
      else for (const entry of from.inner.entries) leftFrom.add(innerKey(entry))
      resting.delete(from.id)
    }
    if (from.parent !== null && to.parent === from.parent) resting.set(from.parent, to.id)
    if (to.inner) resting.set(to.id, to.inner.entries.length === 1 ? to.inner.entries[0] : null)
  }
  for (let i = 0; i <= last; i++) {
    const hops = hopsIn(steps[i])
    if (hops.length === 0) continue
    // Told work is at the shape, inside it, or at the door of the diagram the shape is in (as `lift` finds it); or a call rests there.
    const near = (id: StationId): boolean =>
      spots.some((spot) => spot === id || spot.startsWith(`${id}/`) || id.startsWith(`${spot}/`)) || open.some((call) => call.place === id)
    if (hops.length > 1) {
      // A split or a join: the work moves, and whatever it asked has been answered.
      open = settle(open, 0, ended, served)
      const leaving = new Map<StationId, number>()
      for (const hop of hops) {
        const link = linkOf(hop, near)
        if (link?.role !== 'flow') continue
        const from = startOf(link, hop)
        const to = graph.stations.get(endOf(link, hop))
        if (!opened) {
          opened = true
          came(startStation(graph, scenario)?.id ?? from)
        }
        // The work goes down the first hop out of a shape, a copy down each of the others: the parts of one split.
        let split = leaving.get(from)
        if (split === undefined) {
          const was = lift(from)
          if (was >= 0 || mainSource(from)) {
            // Several hops out of one shape are a new split; one hop out of it is a part going on as the part it is.
            const fan = hops.filter((one) => {
              const other = linkOf(one, near)
              return other?.role === 'flow' && startOf(other, one) === from
            }).length
            split = fan > 1 ? ++splitsMade : Math.max(was, 0)
            leaving.set(from, split)
          }
        }
        if (split !== undefined && to) drop(to, split)
        moved(link, hop)
      }
      continue
    }
    const hop = hops[0]
    const link = linkOf(hop, near)
    if (!link) continue
    if (link.role === 'call') {
      callAt(link.to)
      if (!opened) {
        opened = true
        came(startStation(graph, scenario)?.id ?? link.from)
      }
      let depth = -1
      for (let d = open.length - 1; d >= 0; d--) {
        if (open[d].place === link.from) {
          depth = d
          break
        }
      }
      if (depth >= 0) {
        const kept = settle(open, depth + 1, ended, served)
        // A call out of a shape whose calls an answer has ended cannot happen: the story is where it was.
        open = kept[depth].stopped ? kept : [...kept, { caller: link.from, place: link.to, stopped: false }]
      } else if (spots.includes(link.from) || here.has(link.from)) {
        // A call out of a shape told work is at, as the story stood then.
        open = settle(open, 0, ended, served)
        if (!ended.has(link.from)) open = [{ caller: link.from, place: link.to, stopped: false }]
      }
      continue
    }
    const top = open[open.length - 1]
    if (top && top.place === startOf(link, hop) && graph.stations.get(top.place)?.role === 'wait') {
      // Someone picks the call up from where it waits.
      callAt(endOf(link, hop))
      open = [...open.slice(0, -1), { ...top, place: endOf(link, hop) }]
      continue
    }
    open = settle(open, 0, ended, served)
    const from = startOf(link, hop)
    const to = graph.stations.get(endOf(link, hop))
    if (!opened) {
      opened = true
      came(startStation(graph, scenario)?.id ?? from)
    }
    // The piece of work that is there travels it; from a source nothing told is at, a new one (T5).
    const split = lift(from)
    if (to && (split >= 0 || mainSource(from))) drop(to, Math.max(split, 0))
    moved(link, hop)
  }
  firstSpot()
  /*
   * T7: a story that stays outside a shape leaves the diagram inside it to run by itself. The run then finds
   * the work somewhere in there, but the story has it at the shape, and that is where it goes on from: by a
   * hand-off out of the shape, or by the first step inside. So work that `at` finds inside a shape the story
   * has left it at (no step so far has gone into its diagram) is said to be at that shape.
   */
  /** For each such shape, the inner shape the run found the work at: with several ways in, it tells which the work took. */
  const foundInside = new Map<StationId, Station>()
  if (!start) {
    for (let i = 0; i < places.length; i++) {
      let door: Station | undefined
      let below: Station = places[i]
      for (let inner = places[i], up = inner.parent; up !== null; ) {
        const outer = graph.stations.get(up)
        if (!outer) break
        if (spots.includes(outer.id)) {
          door = outer
          below = inner
        }
        inner = outer
        up = outer.parent
      }
      if (!door) continue
      foundInside.set(door.id, below)
      if (places.includes(door)) places.splice(i--, 1)
      else places[i] = door
    }
    here.clear()
    for (const station of places) here.add(station.id)
  }
  /**
   * Told work shares the shape with other told work, or has: whichever is past its calls passes a call of the
   * other's over, and which of them that is is a matter of whose turn it was. The engine is asked.
   */
  const crowded = (station: Station): boolean =>
    spots.filter((spot) => spot === station.id).length > (here.has(station.id) ? 1 : 0) || (several && (cameTo.get(station.id) ?? 0) > 1) || past.has(station.id)

  /** How the work came to be at a shape: by a hop that arrives there, through the door of the shape it is inside, or at the start. */
  const cameBy = (station: Station): 'hop' | 'door' | 'start' => {
    const outer: StationId[] = []
    for (let up = station.parent; up !== null; up = graph.stations.get(up)?.parent ?? null) outer.push(up)
    for (let i = last; i >= 0; i--) {
      let door = false
      for (const hop of hopsIn(steps[i])) {
        for (const link of copiesOf(graph, hop)) {
          if (link.role !== 'flow') continue
          const end = endOf(link, hop)
          if (end === station.id) return 'hop'
          if (outer.includes(end)) door = true
        }
      }
      if (door) return 'door'
    }
    return 'start'
  }

  /**
   * What the engine does with a story where whose turn it is decides is not for this file to guess (told.ts: a
   * visit that waits for a later step of its own, and which of several pieces of told work asks first): a step out
   * of a shape that has served a call of the story or that several pieces of told work have come to, a step out of
   * an inner shape the work has left a diagram from, and any step while several pieces of told work are about.
   * Such a way is tried on the engine, as the story stands after step `afterStep`, and offered when the engine
   * takes it and passes over nothing it took before.
   */
  const told = cutAfter(scenario, last)
  let refusedBefore: Set<ID> | undefined
  const engineTakes = (link: Link, back: boolean): boolean => {
    refusedBefore ??= passedOver(graph, told)
    const probe: ScenarioStep = { id: newId('st'), hops: [hopAlong(link, back)], say: '' }
    for (const id of passedOver(graph, { ...told, steps: [...stepsIn(told), probe] })) if (!refusedBefore.has(id)) return false
    return true
  }

  const ways: RecordingWay[] = []
  const offered = new Set<string>()
  const offer = (link: Link, kind: RecordingWay['kind'], back = false, doubtful = false): void => {
    const key = `${link.id}|${back}`
    if (offered.has(key) || !graph.stations.has(link.from) || !graph.stations.has(link.to)) return
    // A waiting place keeps the work until the shape the hop leads to can take it (R6): one that never opens never does.
    const from = graph.stations.get(back ? link.to : link.from) as Station
    const to = graph.stations.get(back ? link.from : link.to) as Station
    if (from.role === 'wait' && to.hours === 'closed') return
    // The engine has had work wait at an inner shape for a later step that leaves it, and the step that took it out of the diagram from there then did not happen.
    // And with several pieces of told work about, which of them a step is given to is a matter of whose turn it is: every way is tried then.
    const unsure = doubtful || leftFrom.has(innerKey(from.id)) || spots.length > 1
    if (unsure && !engineTakes(link, back)) return
    offered.add(key)
    ways.push(wayAlong(graph, link, kind, back))
  }
  const linksOf = (ids: readonly LinkId[]): Link[] => ids.map((id) => graph.links.get(id)).filter((link): link is Link => link !== undefined)

  /** True when hand-offs lead from one shape to another, or they are the same. */
  const leadsTo = (from: StationId, to: StationId): boolean => {
    const seen = new Set<StationId>([from])
    const walk: StationId[] = [from]
    for (let i = 0; i < walk.length; i++) {
      if (walk[i] === to) return true
      for (const link of linksOf(graph.stations.get(walk[i])?.flows ?? [])) {
        if (seen.has(link.to)) continue
        seen.add(link.to)
        walk.push(link.to)
      }
    }
    return false
  }
  /**
   * The shape work goes in at when it enters a shape with a diagram inside: said when there is one way in, and
   * with several when the run found the work inside and only one of them leads to where it found it.
   */
  const entryOf = (door: Station): Station | undefined => {
    if (!door.inner || !worksOn(door)) return undefined
    if (door.inner.entries.length === 1) return graph.stations.get(door.inner.entries[0])
    const found = foundInside.get(door.id)
    if (!found) return undefined
    const leading = door.inner.entries.filter((id) => leadsTo(id, found.id))
    return leading.length === 1 ? graph.stations.get(leading[0]) : undefined
  }
  /** The work stands at the way into a diagram, having come through the door: what leads on is the first step inside. */
  const justIn = (station: Station): boolean => {
    const door = station.parent === null ? undefined : graph.stations.get(station.parent)
    return !!door?.inner?.entries.includes(station.id) && cameBy(station) !== 'hop'
  }
  /**
   * How often the story has brought work to a shape: each arrival is a lap (R12). A step inside a diagram names
   * its connector behind every door: `anywhere` counts it for the shape behind each of them, else it counts where
   * the story was when the step was told.
   */
  const arrivals = (station: Station, anywhere = false): number => {
    let count = 0
    let opened = false
    for (let i = 0; i <= last; i++) {
      for (const hop of hopsIn(steps[i])) {
        const copies = copiesOf(graph, hop).filter(travels)
        // A story that says no start opens where its first hop starts: the work's first visit, when that is no source.
        if (!opened && copies.length > 0) {
          opened = true
          const first = start ?? startStation(graph, scenario) ?? graph.stations.get(startOf(copies[0], hop))
          if (first === station && station.role !== 'source') count++
        }
        const along = toldAlong.get(hop)
        if (anywhere || !along ? copies.some((link) => link.role === 'flow' && endOf(link, hop) === station.id) : endOf(along, hop) === station.id) count++
      }
    }
    return count
  }
  /**
   * The work is let in and worked on: not a lap too many, and no wait at the door that can run out (R5, R12). A lap
   * is one piece of work's: once the story has had several, the arrivals of all of them say nothing sure.
   */
  const worksOn = (station: Station): boolean => !(station.laps > 0 && !several && arrivals(station) > station.laps) && !(station.patience > 0 || station.holds > 0)
  /** The story has been to the shape's copies behind other doors as well, or with another piece of work: whether this is a lap too many is the engine's to say. */
  const lapsElsewhere = (station: Station): boolean => station.laps > 0 && arrivals(station, true) > station.laps
  /** A visit makes calls: not a source the work came in at, not a waiting place, not a shape whose inside is what runs. */
  const calls = (station: Station): boolean => station.role !== 'wait' && !station.inner && !(station.role === 'source' && cameBy(station) !== 'hop') && worksOn(station)
  /** A shape a call of the story has come to, or that told work shares or has shared, or whose laps were told behind another door: whether it can make a call of its own from here on is the engine's to say. */
  const hasServed = (station: Station): boolean => served.has(station.id) || called.has(station.id) || crowded(station) || lapsElsewhere(station)

  // What the calls that are open come to once they are answered, without the story moving on.
  const stopped = new Set(ended)
  const serving: OpenCall[] = []
  for (let depth = open.length - 1; depth >= 0; depth--) serving.unshift(settle(open, depth + 1, new Set())[depth])
  settle(open, 0, stopped)

  const inside: Station[] = []
  const outer: Station[] = []
  for (const station of places) {
    if (justIn(station)) inside.push(station)
    else if (station.inner) {
      const entry = entryOf(station)
      if (entry && !inside.includes(entry)) inside.push(entry)
    }
    for (let up = station.parent; up !== null; ) {
      const door = graph.stations.get(up)
      if (!door) break
      if (!places.includes(door) && !outer.includes(door)) outer.push(door)
      up = door.parent
    }
  }

  // 1. Hand-offs out of where the work is, then out of the shapes whose diagram it is inside.
  for (const station of [...places, ...outer]) if (!inside.includes(station)) for (const link of linksOf(station.flows)) offer(link, 'next')
  // 2. Calls out of where the work is.
  for (const station of places) {
    if (inside.includes(station) || !calls(station) || stopped.has(station.id)) continue
    for (const link of linksOf(station.calls)) offer(link, 'next', false, hasServed(station))
  }
  // 3. Calls out of the shapes a call is being served at, the last one called first.
  for (let depth = serving.length - 1; depth >= 0; depth--) {
    const station = graph.stations.get(serving[depth].place)
    if (!station || serving[depth].stopped || station.role !== 'work' || station.inner || spots.includes(station.id)) continue
    for (const link of linksOf(station.calls)) offer(link, 'nested', false, served.has(station.id))
  }
  // 4. Hand-offs out of the waiting place the last call rests at: someone picks it up.
  const waiting = open.length > 0 ? graph.stations.get(open[open.length - 1].place) : undefined
  if (waiting && waiting.role === 'wait' && !waiting.inner) for (const link of linksOf(waiting.flows)) offer(link, 'nested')
  // 5. Into the diagram inside: the connectors out of the shape the work goes in at.
  // The engine passes a first step inside over when other told work asks for its turn before this work has gone in: work that is not alone is offered it when the engine takes it.
  const alone = places.length === 1 && spots.length <= 1
  for (const station of inside) {
    const door = station.parent === null ? undefined : graph.stations.get(station.parent)
    const unsure = !alone || (door !== undefined && lapsElsewhere(door))
    for (const link of linksOf(station.flows)) offer(link, 'inside', false, unsure)
    if (calls(station) && !stopped.has(station.id)) for (const link of linksOf(station.calls)) offer(link, 'inside', false, unsure || hasServed(station))
  }
  // 6. Hand-offs that arrive where the work is, against their arrow: at the shape itself, then at the shapes whose
  // diagram it is inside (the hop takes the work out of the shape, as a hand-off out of it does).
  for (const station of [...places, ...outer]) for (const link of arriving.get(station.id) ?? []) if (link.from !== link.to) offer(link, 'back', true)
  // 7. A new piece of work from a source no told work is at: some told work has to be there to make room for it.
  // With several pieces of told work about already, which of them makes room for one more is a matter of timing: the engine is asked.
  if (places.length > 0 || !begun) {
    for (const id of graph.entries) {
      const source = graph.stations.get(id)
      if (!source || source.role !== 'source' || source.parent !== null || here.has(id) || open.some((call) => call.place === id)) continue
      for (const link of linksOf(source.flows)) offer(link, 'newWork', false, spots.length > 1)
    }
  }
  return ways
}

/** How many chains `routesTo` lists at most: a grid of shapes has more shortest chains than anyone can choose from. */
const MOST_ROUTES = 12

/** Work that comes to the shape never leaves it: it never opens, or it gathers a batch that one piece of work cannot fill and never gives up on. */
const keepsWork = (station: Station): boolean => station.hours === 'closed' || (station.gathers > 1 && !(station.patience > 0))

/**
 * The shortest chains of hand-offs from one shape to another, within one diagram: the one whose first connector
 * was drawn first first, `MOST_ROUTES` of them at most. One entry of `hops` for each hop; `[]` when no chain
 * leads there, and for the shape itself.
 *
 * A chain is read from the drawing alone: this function is given no story, so it cannot judge the first hop.
 * **A chain holds only when its first hop is a way on** (`recordingWays` offers a hand-off along it from where the work
 * is): whoever takes a chain checks that first, as `clicks.ts` does. From there every hop leaves the shape the
 * work has just come to, and no chain leads through a shape that work never leaves (one that never opens, a
 * batch one piece of work cannot fill) or out of a waiting place into a shape that never opens: the story would
 * end there. Such a shape can still be where a chain ends.
 *
 * It is given no scenario either, so, as with `recordingWays`, a scenario's own changes are not seen here: a chain can
 * lead through a shape that a change of the scenario shuts (its hours set to closed), and the engine then passes
 * its later steps over. Whoever takes a chain tries it on the engine first (`checkScenario`), as `clicks.ts` does.
 */
export function routesTo(graph: FactoryGraph, from: StationId, to: StationId): RecordingWay[] {
  const origin = graph.stations.get(from)
  const target = graph.stations.get(to)
  if (!origin || !target || from === to || origin.parent !== target.parent) return []
  const flowsOf = (station: Station): Link[] =>
    station.flows
      .map((id) => graph.links.get(id))
      .filter((link): link is Link => {
        const next = link === undefined ? undefined : graph.stations.get(link.to)
        if (!next) return false
        // Work goes through the shape only when it is let out of it again, and a waiting place keeps it from a shape that never opens (R6).
        if (next.id !== to && keepsWork(next)) return false
        return !(station.role === 'wait' && next.hours === 'closed')
      })

  // Breadth first: how far every shape is from the start.
  const far = new Map<StationId, number>([[from, 0]])
  let edge: StationId[] = [from]
  while (edge.length > 0 && !far.has(to)) {
    const next: StationId[] = []
    for (const id of edge) {
      for (const link of flowsOf(graph.stations.get(id) as Station)) {
        if (far.has(link.to)) continue
        far.set(link.to, (far.get(id) as number) + 1)
        next.push(link.to)
      }
    }
    edge = next
  }
  const length = far.get(to)
  if (length === undefined) return []

  // The shapes that lie on a shortest chain: those from which the target is as far as the chain has left.
  const left = new Map<StationId, number>([[to, 0]])
  const arriving = arrivingIn(graph)
  let back: StationId[] = [to]
  for (let steps = 1; steps <= length; steps++) {
    const next: StationId[] = []
    for (const id of back) {
      for (const link of arriving.get(id) ?? []) {
        if (left.has(link.from) || far.get(link.from) !== length - steps) continue
        const before = graph.stations.get(link.from)
        if (!before || !flowsOf(before).includes(link)) continue
        left.set(link.from, steps)
        next.push(link.from)
      }
    }
    back = next
  }

  const chains: Link[][] = []
  const walk = (station: Station, chain: Link[]): void => {
    if (chains.length >= MOST_ROUTES) return
    if (station.id === to) {
      chains.push([...chain])
      return
    }
    for (const link of flowsOf(station)) {
      if (left.get(link.to) !== length - chain.length - 1) continue
      chain.push(link)
      walk(graph.stations.get(link.to) as Station, chain)
      chain.pop()
    }
  }
  walk(origin, [])

  return chains.map((chain): RecordingWay => {
    const through = chain.slice(0, -1).map((link) => nameOf(graph.stations.get(link.to)))
    const on = chain[0].on
    let label = through.length > 0 ? `through ${listed(through)}` : nameOf(target)
    if (on !== '') label += `, on ${outcomeWords(on)}`
    return { hops: chain.map((link) => [hopAlong(link)]), to: refOf(target), role: 'flow', on, kind: 'route', label }
  })
}

/* ------------------------------------------------------ a path kept as steps */

/** A step being written: what it will say is worked out when the list is whole. */
interface Draft {
  hops: StepHop[]
  links: Link[]
  /** The shapes its hops leave. */
  from: StationId[]
  items: Set<number>
  call: boolean
  before: WorkKindId
  after: WorkKindId
  been: boolean
}

/** What `pathAsSteps` is asked. */
export interface PathOptions {
  /** The piece of work whose path it is. Absent: the lead, the case `reader.cases()` marks, else the first that entered. */
  caseId?: number
  /**
   * True: the hops in the diagrams inside shapes are steps too, each with its `diagram` (a story inside a shape,
   * docs/design/ai-factory-spec.md, 15.4, item 11). Absent or false: the path is kept from outside the shapes
   * (9.6), and what happened in a diagram inside is the one visit of the shape that holds it.
   */
  inside?: boolean
  /** Writes each caption; without it `say` is ''. */
  describe?: (hops: StepHop[], context: StepContext) => string
}

/** The piece of work a path is kept of when nobody says: the lead as the reader marks it (4.2), else the first that entered. */
function caseToKeep(run: FactoryRun, reader: RunReader, caseId?: number): number {
  if (caseId !== undefined && Number.isFinite(caseId)) return caseId
  const cases = typeof reader.cases === 'function' ? reader.cases() : []
  return cases.find((one) => one.lead)?.case ?? leadCase(run)
}

/**
 * The path a piece of work found by itself, as steps a person owns (9.6): one step for each hand-off, in
 * order, a split as one step with several hops and the parts that come together at a join as one; after each,
 * one step for the first call along each connector that the visit makes, a nested call after the call that
 * makes it, and the hand-off that takes a call on from where it waits.
 *
 * It stays outside the shapes unless `inside` is asked for: no step for a hop in a diagram inside a shape, none
 * for what a call does in one, and none for a call out of a shape with a diagram inside (I2). The work runs the
 * inside by itself when the story is told (T7). With `inside` the hops inside are steps and carry `diagram`.
 *
 * Told again, the steps send the work where it went: every one is a hop the work made.
 *
 * The path is written as 9.6 has it, and tried on the engine. Should the engine pass a step of it over, the path
 * is written again with less of what the calls did, and the one the engine passes over least is kept (the fuller
 * one of two alike): first with each shape passing a call on once in the whole story, in whichever of the shapes
 * that open its diagram comes first (the engine has held a shape that served a call for a later call of that
 * shape's own); then with the calls of the work itself only, and nothing of what a call did where it was served
 * (a call that is handed on to the shape the work is at takes the work's next hand-off for its own).
 */
export function pathAsSteps(graph: FactoryGraph, run: FactoryRun, reader: RunReader, options: PathOptions = {}): ScenarioStep[] {
  const caseId = caseToKeep(run, reader, options.caseId)
  const inside = options.inside === true
  const describe = options.describe
  let drafts = walkOf(graph, reader, caseId, 'whole', inside)
  if (drafts.some((draft) => draft.call)) {
    const refusedOf = (path: readonly Draft[]): number =>
      passedOver(graph, { ...run.scenario, steps: path.map((draft, index) => ({ id: `kept-${index}`, hops: draft.hops, say: '' })) }).size
    let fewest = refusedOf(drafts)
    for (const telling of ['sparing', 'plain'] as const) {
      if (fewest === 0) break
      const other = walkOf(graph, reader, caseId, telling, inside)
      const refused = refusedOf(other)
      if (refused < fewest) {
        drafts = other
        fewest = refused
      }
    }
  }

  /** The shape whose diagram each step is in; null for the main diagram. */
  const doors = drafts.map((draft) => graph.stations.get(draft.from[0])?.parent ?? null)
  /**
   * A step is the first inside a shape when it is the first in that diagram since the story came into it: steps
   * in a diagram deeper inside are part of the same visit, so coming back out of one is not coming in again (as
   * `captionFor` says it on the stage).
   */
  const firstInside = (index: number): boolean => {
    const door = doors[index]
    if (door === null) return false
    for (let i = index - 1; i >= 0; i--) {
      const scope = doors[i]
      if (scope === door) return false
      if (scope === null || !scope.startsWith(`${door}/`)) break
    }
    return true
  }
  return drafts.map((draft, index) => {
    const context: StepContext = { before: draft.before, after: draft.after }
    // "The first hop, out of a source" (9.6): a path that begins at any other shape tells its first hop as the hop it is.
    if (index === 0 && !draft.call && comesIn(graph, draft.links[0], draft.hops[0]?.back === true)) context.first = true
    if (draft.been && !draft.call) context.been = true
    const before = index > 0 ? drafts[index - 1] : undefined
    if (draft.call && before?.call && before.links[0].to === draft.links[0].from) context.passedOn = true
    if (firstInside(index)) context.inside = nameOf(graph.stations.get(doors[index] as StationId))
    return { id: newId('st'), hops: draft.hops, say: describe ? describe(draft.hops, context) : '' }
  })
}

/**
 * The walk of one piece of work, as steps being written. `telling`: how much of what the calls did is told.
 * 'whole': all of it. 'sparing': a shape that has served a call that is over is told no more calls of its own,
 * the way round an engine that holds such a shape for them. 'plain': only the calls the work itself makes.
 * `inside`: false leaves out what happened in the diagrams inside shapes.
 */
function walkOf(graph: FactoryGraph, reader: RunReader, caseId: number, telling: 'whole' | 'sparing' | 'plain', inside: boolean): Draft[] {
  const sparing = telling !== 'whole'
  const plain = telling === 'plain'
  /** A hop the path is told by: any with `inside`; else one of the main diagram that is no call out of a shape with a diagram inside (I2). */
  const keeps = (link: Link): boolean => inside || (link.diagram === null && !(link.role === 'call' && graph.stations.get(link.from)?.inner))
  const { items, spans } = reader.caseOf(caseId)
  const byId = new Map(items.map((item) => [item.id, item]))
  /** The piece of work, or part of it, whose visit a call belongs to. */
  const workerOf = (item: RunItem): RunItem => {
    let worker = item
    for (let up = 0; up < 64 && worker.call && worker.parent !== null; up++) {
      const parent = byId.get(worker.parent)
      if (!parent) break
      worker = parent
    }
    return worker
  }

  /** The call a part belongs to: a call that goes several ways at once inside a diagram leaves parts of its own. */
  const callAbove = (item: RunItem): RunItem | undefined => {
    let above = item
    for (let up = 0; up < 64 && !above.call && above.parent !== null; up++) {
      const parent = byId.get(above.parent)
      if (!parent) break
      above = parent
    }
    return above.call ? above : undefined
  }

  const drafts: Draft[] = []
  /** Which visit each piece of work is on, and the connectors its calls have been told along in it. */
  const visit = new Map<number, number>()
  const told = new Set<string>()
  const toldCalls = new Set<number>()
  const moved = new Set<number>()
  /** When each piece of work last moved: two hops in one instant are told apart by it. */
  const movedAt = new Map<number, Seconds>()
  /** What each piece of work was after the last of its hops that is told: a path kept from outside says on the hop out of a shape what the work became inside it. */
  const saidAs = new Map<number, WorkKindId>()
  const been = new Set<StationId>()
  const splits = new Map<string, Draft>()
  const joins = new Map<StationId, Draft>()
  /**
   * The shapes serving the call the work has made last, and those that served a call that is over: each as a hop
   * names it (`namedAs`), so the copy of a shape behind another door of the same diagram counts as the shape.
   */
  const serving = new Set<string>()
  const served = new Set<string>()
  const answered = (): void => {
    for (const id of serving) served.add(id)
    serving.clear()
  }

  for (const span of spans) {
    const item = byId.get(span.item)
    if (!item) continue
    if (span.kind !== 'move') {
      if (!item.call && span.via === undefined) been.add(span.at)
      continue
    }
    const link = graph.links.get(span.at)
    if (!link || !travels(link)) continue
    const first = !moved.has(item.id)
    moved.add(item.id)

    if (item.call) {
      // The answer on its way back is part of the step that asked.
      if (span.back) continue
      const worker = workerOf(item)
      const key = `${worker.id}|${visit.get(worker.id) ?? 0}|${link.id}`
      const parent = item.parent === null ? undefined : byId.get(item.parent)
      // The call itself, when the work or a call that was told makes it; then the hand-offs that take a told call on.
      const tell = first ? link.role === 'call' && (!parent?.call || (!plain && toldCalls.has(parent.id))) : !plain && link.role === 'flow' && toldCalls.has(item.id)
      // A new call of the work itself: what it asked before has been answered.
      if (first && !parent?.call) answered()
      // "The first call along each connector" (4.2) is about calls: a hand-off that takes a told call on is told every
      // time, as the work's own are, or a call that goes round inside a diagram could not be told past its first lap.
      if (!tell || (link.role === 'call' && told.has(key))) continue
      // Kept from outside: what a call does in a diagram inside a shape is the shape's one visit.
      if (!keeps(link)) continue
      // A told call that goes several ways at once inside a diagram: its own hop goes first in the step its copies made.
      const fan = link.role === 'flow' ? splits.get(`${item.id}|${span.start}|${link.from}`) : undefined
      if (fan && !fan.items.has(item.id) && !fan.links.includes(link)) {
        fan.hops.unshift(hopAlong(link))
        fan.links.unshift(link)
        fan.items.add(item.id)
        fan.call = true
        fan.before = fan.after = item.kinds[0]?.[1] ?? 'request'
        continue
      }
      // The engine has had a shape that served a call wait for a later call of its own: once it has served one that is over, it is told no more calls.
      // A step inside a diagram is a step of every shape that opens it: the same holds for the shape's copy behind another door.
      if (sparing && link.role === 'call' && served.has(namedAs(graph, link.from))) continue
      told.add(key)
      serving.add(namedAs(graph, link.to))
      for (const id of servesFrom(graph, link.to)) serving.add(namedAs(graph, id))
      if (first) toldCalls.add(item.id)
      const kind = item.kinds[0]?.[1] ?? 'request'
      drafts.push({ hops: [hopAlong(link)], links: [link], from: [link.from], items: new Set([item.id]), call: true, before: kind, after: kind, been: false })
      continue
    }

    // A part of a call that went several ways inside a diagram is told only where the call was.
    const asked = callAbove(item)
    if (asked && (plain || !toldCalls.has(asked.id))) continue

    // A hand-off of the work or of a part of it.
    const back = !!span.back
    const from = back ? link.to : link.from
    const to = back ? link.from : link.to
    // The record says when the work became something else, to the instant, and the stage draws the tile by that. Where
    // several hops of the work fall in one instant (a shape that takes no time), the first of them is the one the kind
    // changes on, and those after it carry what it has become: the kept sentence says what the tile showed (4.3).
    let before = item.kinds[0]?.[1] ?? 'task'
    let after = before
    for (const [since, kind] of item.kinds) {
      if (since < span.start) before = kind
      if (since <= span.start) after = kind
    }
    const kept = keeps(link)
    if (kept) {
      // Kept from outside, the hops inside a shape are not told: the hop that brings the work out says what it became in there.
      const said = inside ? undefined : saidAs.get(item.id)
      if (said !== undefined) before = said
      if (movedAt.get(item.id) === span.start) before = after
      movedAt.set(item.id, span.start)
      saidAs.set(item.id, after)
    }
    visit.set(item.id, (visit.get(item.id) ?? 0) + 1)
    answered()
    joins.delete(from)
    const hop = hopAlong(link, back)
    const visited = been.has(to)
    been.add(from)
    been.add(to)
    if (!kept) continue

    // A split: the copies are made at this moment and leave first, the work itself after them.
    const copy = first && item.parent !== null && item.born === span.start
    const splitKey = `${copy ? item.parent : item.id}|${span.start}|${from}`
    const split = splits.get(splitKey)
    // The work itself leaves last: once it is in the step, the split is whole.
    if (split && !split.items.has(item.id) && !split.links.includes(link) && !(copy && split.items.has(item.parent as number))) {
      // The work itself goes down the first hop of the step.
      if (copy) split.hops.push(hop)
      else split.hops.unshift(hop)
      if (copy) split.links.push(link)
      else split.links.unshift(link)
      split.items.add(item.id)
      if (!copy) {
        split.before = before
        split.after = after
      }
      split.been = split.been && visited
      continue
    }

    // The parts that come together: one step, told when the last of them arrives.
    const join = graph.stations.get(to)?.joins && !back ? joins.get(to) : undefined
    if (join && !copy && !join.items.has(item.id) && !join.from.includes(from) && !join.links.includes(link)) {
      join.hops.push(hop)
      join.links.push(link)
      join.from.push(from)
      join.items.add(item.id)
      drafts.splice(drafts.indexOf(join), 1)
      drafts.push(join)
      continue
    }

    const draft: Draft = { hops: [hop], links: [link], from: [from], items: new Set([item.id]), call: false, before, after, been: visited }
    drafts.push(draft)
    splits.set(splitKey, draft)
    if (graph.stations.get(to)?.joins && !back && !copy) joins.set(to, draft)
  }
  return drafts
}

/** How many steps after `index` travel a connector: those a hand-off put in after `index` would strand. Captions with nothing moving do not count. */
export function followers(graph: FactoryGraph, scenario: Scenario, index: number): number {
  const steps = stepsIn(scenario)
  let count = 0
  for (let i = Math.max(0, Math.floor(Number.isFinite(index) ? index : steps.length) + 1); i < steps.length; i++) {
    if (hopsIn(steps[i]).some((hop) => copiesOf(graph, hop).some(travels))) count++
  }
  return count
}
