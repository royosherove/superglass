import { isBadOutcome } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { ArchDocument, Doer, FactoryRun, LinkId, RunItem, RunSpan, Seconds, StationId, WorkKindId } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import { opensAt } from '../engine/measures'
import { saysNo } from '../engine/problems'
import type { CaseSummary, FactoryGraph, RunReader, Station } from '../engine/types'
import { isRecord as recordByRule, isStore as storeByRule, leavesRecord as leavesByRule, RECORD_CONCEPTS, takesPart, WRITTEN_KINDS } from '../lenses/rules'
import { betweenLook } from '../teams/run/look'
import { clockToSecond, formatClock, formatCount, formatMoney, formatSpan, kindName, outcomeWords } from '../words'
import { sayWork } from './say'
import type { Trace, TraceRow } from './trace'
import type { WorkRow } from './work'

/**
 * The ways of looking at a run (docs/design/ai-factory-observe.md, 7.1): each turns the same record into the
 * answer to one question. A look is a few small functions over the same rows; none of them changes the run.
 * Pure: no React, no stores.
 *
 * A look puts on the lens of its name (docs/design/ai-factory-spec.md, 2.7) and says nothing the lens says
 * another way: what a store is, what writes one, what a record is and who leaves one are the lens's rules
 * ("the rules a look shares with its lens", below), so a look's rows, tables and plates and the lens's rings
 * are about the same shapes.
 *
 * The first half of this file is how the looks and the findings (findings.ts) read a record: every visit, every
 * unit in use and every stretch of standing, found in ONE pass over the spans and remembered for the run.
 */

/* ------------------------------------------------------------ reading a record */

/**
 * One stay of an item at a shape on one lap, as the engine's measures count it (a unit in use left out). A hop
 * to a shape the item left no span at is a visit of no length there, ended `done`, with no lap.
 */
export interface RecordVisit {
  station: StationId
  /** The id of the item, and of the piece of work it belongs to. */
  item: number
  case: number
  lap: number
  call: boolean
  /** The call went on from here as another call of the same kind (a gateway): it was answered further on. */
  through: boolean
  /** What the item was when it came. */
  kind: WorkKindId
  /** The place of its first span in `run.spans`. */
  span: number
  start: Seconds
  /** Infinity while it is under way. */
  end: Seconds
  /** How it ended: that of its last span that has one, `done` when none has. */
  outcome: string
  /** In line: waits, and holds for anything but an answer. */
  inLine: Seconds
  /** Held for an answer. */
  held: Seconds
  worked: Seconds
  /** The part of `worked` during which one of its calls was out while it went on holding its worker: the call's time, not its own. */
  out: Seconds
  by: Doer | undefined
  cost: number
  tokens: number
  /** The shape has a diagram inside: its time and money are counted at the shapes inside. */
  doorway: boolean
  /** For a call: the place in `visits` of the visit that made it. -1 otherwise. */
  caller: number
  /** The same item's visit before and after this one in the same diagram. -1 when there is none. */
  before: number
  next: number
  /** The connectors of its diagram the item travelled when it left: a hand-off taken, an answer on its way back. */
  left: LinkId[] | undefined
  /**
   * It made a call that carries a trace. A fact of the visit, for whoever marks it; whether its shape leaves a
   * record is the drawing's to say (`leavesRecord`), as the lens has it.
   */
  recorded: boolean
  /** How many pieces of work it stands for: more than 1 for a batch, once it has left the shape that gathered it. */
  pieces: number
}

/** A unit of a shape in use: a work span with `via`, at the shape that lends it. */
export interface RecordUnit {
  /** The place of its span in `run.spans`. */
  span: number
  station: StationId
  via: LinkId
  item: number
  case: number
  start: Seconds
  /** Infinity while it is still held. */
  end: Seconds
  cost: number
}

export type StandReason = 'line' | NonNullable<RunSpan['reason']>

/** A stretch of standing at a shape: in line, or held for a reason. */
export interface RecordStand {
  case: number
  start: Seconds
  /** Infinity while it is under way. */
  end: Seconds
  reason: StandReason
}

export interface RunRecord {
  /** In order of start. */
  visits: RecordVisit[]
  units: RecordUnit[]
  /** By shape: the places of its visits in `visits`, and what stood there, both in order of start. */
  at: Map<StationId, { visits: number[]; stands: RecordStand[] }>
  /** By piece of work: the places of its visits and of its units. */
  byCase: Map<number, number[]>
  unitsByCase: Map<number, number[]>
  /** The kind of every call to count, by piece of work. A call that went through a gateway is one call. */
  callsByCase: Map<number, WorkKindId[]>
  /** The moment the record reaches. */
  end: Seconds
  /** True while the run is still being worked out: its totals are not there yet. */
  growing: boolean
}

interface Remembered {
  basis: string
  spans: number
  items: number
  ended: Seconds
  record: RunRecord
}

const remembered = new WeakMap<FactoryRun, Remembered>()
/** How many diagrams deep a visit before is looked for. */
const DEPTHS = 4

/** The diagram an id is in: everything before its last '/'. */
function diagramOf(id: string): string {
  const cut = id.lastIndexOf('/')
  return cut < 0 ? '' : id.slice(0, cut)
}

function depthOf(id: string): number {
  let depth = 0
  for (let i = 0; i < id.length; i++) if (id.charCodeAt(i) === 47) depth++
  return depth
}

/** What an item was at a moment. */
export function kindAt(item: RunItem, time: Seconds): WorkKindId {
  const kinds = item.kinds
  let kind = kinds[0]?.[1] ?? 'task'
  for (let i = 1; i < kinds.length && kinds[i][0] <= time; i++) kind = kinds[i][1]
  return kind
}

/**
 * The visits, units and stretches of standing of a run, by shape and by piece of work. One pass over the items
 * and one over the spans; remembered until the record grows or the factory it ran on changes.
 */
export function recordOf(run: FactoryRun, graph: FactoryGraph): RunRecord {
  const known = remembered.get(run)
  if (known && known.basis === graph.basis && known.spans === run.spans.length && known.items === run.items.length && known.ended === run.ended) {
    return known.record
  }
  const record = readRecord(run, graph)
  remembered.set(run, { basis: graph.basis, spans: run.spans.length, items: run.items.length, ended: run.ended, record })
  return record
}

function readRecord(run: FactoryRun, graph: FactoryGraph): RunRecord {
  const items = run.items
  const spans = run.spans
  const count = items.length
  let dense = true
  for (let i = 0; i < count; i++) {
    if (items[i].id !== i) {
      dense = false
      break
    }
  }
  const places = new Map<number, number>()
  if (!dense) for (let i = 0; i < count; i++) places.set(items[i].id, i)
  const placeOf = (id: number): number => (dense ? (id >= 0 && id < count ? id : -1) : (places.get(id) ?? -1))

  // A call that made another call of the same kind was passed on: the one further on is the call to count.
  const through = new Uint8Array(count)
  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (!item.call || item.parent === null) continue
    const p = placeOf(item.parent)
    if (p >= 0 && items[p].call && items[p].kinds[0]?.[1] === item.kinds[0]?.[1]) through[p] = 1
  }
  const callsByCase = new Map<number, WorkKindId[]>()
  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (!item.call || through[k]) continue
    const kind = item.kinds[0]?.[1] ?? 'request'
    const list = callsByCase.get(item.case)
    if (list) list.push(kind)
    else callsByCase.set(item.case, [kind])
  }

  /** The items that have left the shape that gathered work into them: from there on a visit stands for all of it (`RunItem.count`). */
  const gathered = new Uint8Array(count)

  const visits: RecordVisit[] = []
  const units: RecordUnit[] = []
  const at: RunRecord['at'] = new Map()
  const byCase = new Map<number, number[]>()
  const unitsByCase = new Map<number, number[]>()
  /** The visit each item is in, the last span it left, the visit and the stretch of standing that span belongs to. */
  const current = new Int32Array(count).fill(-1)
  /** The visit each item is on its way from, hop after hop: an answer goes back along every connector the call took. */
  const leaving = new Int32Array(count).fill(-1)
  const lastOwn = new Int32Array(count).fill(-1)
  const lastVisit = new Int32Array(count).fill(-1)
  const lastStand: Array<RecordStand | undefined> = new Array(count)
  const lastUnit = new Int32Array(count).fill(-1)
  const callerOf = new Int32Array(count).fill(-1)
  const met = new Uint8Array(count)
  /** When the work span each item was last seen in ends: a call made before then is out while its caller goes on. */
  const workEnd = new Float64Array(count).fill(-1)
  const before = new Int32Array(count * DEPTHS).fill(-1)
  /** The shapes with a diagram inside that each item is inside of. */
  const inside: Array<number[] | undefined> = new Array(count)
  let end = Number.isFinite(run.ended) ? run.ended : 0

  // The next span of the same item after each one: a hop is a visit of no length when the item does not go on
  // with a span at the shape the connector leads to (a wait of no time leaves no span).
  const nextOwn = new Int32Array(spans.length).fill(-1)
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i]
    if (span.via !== undefined) continue
    const k = placeOf(span.item)
    if (k < 0) continue
    nextOwn[i] = lastOwn[k]
    lastOwn[k] = i
  }
  lastOwn.fill(-1)

  const begin = (k: number, item: RunItem, station: StationId, lap: number, start: Seconds, span: number): number => {
    const place = visits.length
    const visit: RecordVisit = {
      station,
      item: item.id,
      case: item.case,
      lap,
      call: item.call,
      through: through[k] === 1,
      kind: kindAt(item, start),
      span,
      start,
      end: start,
      outcome: 'done',
      inLine: 0,
      held: 0,
      worked: 0,
      out: 0,
      by: undefined,
      cost: 0,
      tokens: 0,
      doorway: false,
      caller: callerOf[k],
      before: -1,
      next: -1,
      left: undefined,
      recorded: false,
      pieces: gathered[k] === 1 ? item.count : 1,
    }
    visits.push(visit)
    current[k] = place
    leaving[k] = -1
    lastVisit[k] = place
    const slot = k * DEPTHS + Math.min(depthOf(station), DEPTHS - 1)
    const earlier = before[slot]
    if (earlier >= 0) {
      visit.before = earlier
      visits[earlier].next = place
    }
    before[slot] = place
    let here = at.get(station)
    if (!here) at.set(station, (here = { visits: [], stands: [] }))
    here.visits.push(place)
    const mine = byCase.get(item.case)
    if (mine) mine.push(place)
    else byCase.set(item.case, [place])
    return place
  }

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    const k = placeOf(span.item)
    if (k < 0) continue
    if (span.start > end) end = span.start
    if (Number.isFinite(span.end) && span.end > end) end = span.end
    const item = items[k]
    if (!met[k]) {
      met[k] = 1
      if (item.call && item.parent !== null) {
        const p = placeOf(item.parent)
        if (p >= 0) {
          callerOf[k] = current[p]
          // The caller goes on holding its worker while the call is out: that stretch is the call's, not its own.
          if (current[p] >= 0 && item.ended !== null && workEnd[p] > item.born) visits[current[p]].out += item.ended - item.born
          if (current[p] >= 0 && item.kinds[0]?.[1] === 'trace') visits[current[p]].recorded = true
        }
      }
    }
    if (span.via !== undefined) {
      lastUnit[k] = units.length
      const mine = unitsByCase.get(span.case)
      if (mine) mine.push(units.length)
      else unitsByCase.set(span.case, [units.length])
      units.push({ span: i, station: span.at, via: span.via, item: item.id, case: span.case, start: span.start, end: Math.max(span.end, span.start), cost: span.cost ?? 0 })
      continue
    }
    lastOwn[k] = i
    if (span.kind === 'move') {
      const diagram = diagramOf(span.at)
      const from = current[k] >= 0 ? current[k] : leaving[k]
      if (from >= 0) {
        const visit = visits[from]
        if (item.count > 1 && (graph.stations.get(visit.station)?.gathers ?? 0) > 0) gathered[k] = 1
        if (diagramOf(visit.station) === diagram) (visit.left ??= []).push(span.at)
        current[k] = -1
        leaving[k] = from
      }
      const open = inside[k]
      if (open) {
        // Out of a shape it was inside: the connector is one of the diagram that shape stands in.
        for (let d = open.length - 1; d >= 0; d--) {
          const visit = visits[open[d]]
          if (diagramOf(visit.station) !== diagram) continue
          ;(visit.left ??= []).push(span.at)
          open.splice(d, 1)
        }
      }
      // Where the hop leads: an answer on its way back comes to no shape.
      const link = graph.links.get(span.at)
      const to = !link ? undefined : !span.back ? link.to : item.call ? undefined : link.from
      if (to !== undefined) {
        const after = nextOwn[i]
        const stays = after >= 0 && spans[after].kind !== 'move' && spans[after].at === to
        // Come and gone in the same instant, as done; or come, and nothing more is known yet.
        if (!stays) begin(k, item, to, 0, span.start, i)
      }
      continue
    }
    const lap = span.lap ?? 0
    leaving[k] = -1
    let place = current[k]
    let visit = place >= 0 ? visits[place] : undefined
    if (!visit || visit.station !== span.at || visit.lap !== lap) {
      place = begin(k, item, span.at, lap, span.start, i)
      visit = visits[place]
    }
    lastVisit[k] = place
    lastStand[k] = undefined
    const spanEnd = Math.max(span.end, span.start)
    const length = spanEnd - span.start
    if (spanEnd > visit.end) visit.end = spanEnd
    if (span.outcome !== undefined) visit.outcome = span.outcome
    if (span.cost) visit.cost += span.cost
    if (span.tokens) visit.tokens += span.tokens
    if (span.kind === 'work') {
      const station = graph.stations.get(span.at)
      visit.worked += length
      visit.by = span.by ?? station?.by
      workEnd[k] = spanEnd
      if (station?.inner) {
        // One span for the whole stay inside: what happens inside are visits of their own, begun afresh.
        visit.doorway = true
        const depth = depthOf(span.at)
        for (let d = depth + 1; d < DEPTHS; d++) before[k * DEPTHS + d] = -1
        const open = inside[k]
        if (open) open.push(place)
        else inside[k] = [place]
        current[k] = -1
        workEnd[k] = -1
      }
    } else {
      const reason: StandReason = span.kind === 'wait' ? 'line' : (span.reason ?? 'line')
      if (reason === 'answer') visit.held += length
      else visit.inLine += length
      const stand: RecordStand = { case: span.case, start: span.start, end: spanEnd, reason }
      at.get(span.at)?.stands.push(stand)
      lastStand[k] = stand
    }
  }

  // What is still under way when the record stops lasts until it goes on, whatever its span says.
  for (let k = 0; k < count; k++) {
    if (items[k].ended !== null) continue
    const last = lastOwn[k]
    if (last >= 0 && lastVisit[k] >= 0 && current[k] === lastVisit[k]) {
      visits[lastVisit[k]].end = Infinity
      const stand = lastStand[k]
      if (stand && spans[last].kind !== 'move') stand.end = Infinity
    }
    const open = inside[k]
    if (open) for (const place of open) visits[place].end = Infinity
    if (lastUnit[k] >= 0 && units[lastUnit[k]].end >= end) units[lastUnit[k]].end = Infinity
  }

  let entered = false
  for (let k = 0; k < count && !entered; k++) entered = items[k].parent === null
  return { visits, units, at, byCase, unitsByCase, callsByCase, end, growing: entered && run.totals.started === 0 }
}

/* --------------------------------------------------------------- saying things */

const GONE = 'A shape that is no longer in the drawing'

/** 1250 as "1,250": the shared `formatCount` (src/factory/words), under the name the view imports it by. */
export function countWords(value: number): string {
  return formatCount(value)
}

/** "1 visit", "3 visits". */
export function countOf(count: number, one: string, many: string): string {
  return `${countWords(count)} ${count === 1 ? one : many}`
}

/** "once", "twice", "9 times". */
export function timesWords(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${countWords(count)} times`
}

/** "A", "A and B", "A, B and C". */
export function listWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * A shape's name as it is written on it. `notThere`: what to call a shape that the graph lacks though the drawing
 * has it under another phase, by its id; one that is in neither is no longer in the drawing.
 */
export function labelOf(graph: FactoryGraph, id: StationId, notThere?: ReadonlyMap<StationId, string>): string {
  const station = graph.stations.get(id)
  if (!station) return notThere?.get(id) ?? GONE
  return station.label.trim() || station.concept || station.nodeId
}

/** A shape's name with where it is: "Agent loop inside Chief of staff". */
export function placeWords(graph: FactoryGraph, id: StationId): string {
  let text = labelOf(graph, id)
  let parent = graph.stations.get(id)?.parent ?? null
  for (let hops = 0; parent !== null && hops < DEPTHS; hops++) {
    text += ` inside ${labelOf(graph, parent)}`
    parent = graph.stations.get(parent)?.parent ?? null
  }
  return text
}

/** What the copies of one shape share: a shape of a diagram that several shapes open is one shape, counted together. */
export function sharedKey(graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  return station && station.parent !== null ? `${station.diagram ?? ''}#${station.nodeId}` : id
}

/**
 * Shapes that share one inner diagram, named with where they are, and how many of what is counted was at each:
 * "Guardrail, inside Coding agent (2), Review agent and Chief of staff". One shape reads "Guardrail inside
 * Coding agent"; a shape of the main diagram is its name alone.
 */
export function sharedWords(graph: FactoryGraph, counts: ReadonlyMap<StationId, number>): string {
  const first = counts.keys().next().value
  if (first === undefined) return ''
  const name = labelOf(graph, first)
  const doors = new Map<string, number>()
  for (const [id, count] of counts) {
    const parent = graph.stations.get(id)?.parent
    if (parent === null || parent === undefined) continue
    const door = placeWords(graph, parent)
    doors.set(door, (doors.get(door) ?? 0) + count)
  }
  if (doors.size === 0) return name
  if (doors.size === 1) return `${name} inside ${doors.keys().next().value}`
  const where = [...doors].sort((a, b) => b[1] - a[1]).map(([door, many]) => (many > 1 ? `${door} (${countWords(many)})` : door))
  return `${name}, inside ${listWords(where)}`
}

/* ------------------------------------------ the rules a look shares with its lens */

// The specification's 2.7 is written once, in src/factory/lenses/rules.ts: what a store is, what writes one,
// what a record is, who leaves one. The looks, the view's own findings and the list of work (work.ts) read it
// from there, under the names this file has always had, so that a look and the lens of its name never show
// two sets of shapes.

export { RECORD_CONCEPTS }

/** A store: a shape of the family Context that takes part in a run, or a session, secrets or a checkpoint. */
export function isStore(station: Station | undefined): boolean {
  return station !== undefined && storeByRule(station)
}

/** True for what a call into a store carries when it writes there: a memory write, a trace, a file. A call that carries anything else reads. */
export function writesStore(kind: WorkKindId): boolean {
  return WRITTEN_KINDS.has(kind)
}

/** A record: a shape for traces, an audit log, monitoring, a session, an agent console or a budget. */
export function isRecord(station: Station | undefined): boolean {
  return station !== undefined && recordByRule(station)
}

/** True for a shape a person works at that takes part in a run. */
export function isPerson(station: Station | undefined): boolean {
  return station !== undefined && station.by === 'person' && takesPart(station)
}

/* ------------------------------------------------------------------- the looks */

/** Failures, Waiting and Models and tools come later: each is one more entry. */
export type Look = 'all' | 'memory' | 'people' | 'blind' | 'between'

export interface LookContext {
  doc: ArchDocument
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  work: readonly WorkRow[]
  /** The piece of work in hand; null for all work. */
  trace: Trace | null
  /** Count up to the playhead. */
  until: Seconds
  /**
   * The diagram on the stage, when the callouts are wanted for it alone: '' the main one, else the shape whose
   * diagram is open (`stageScope()`). Absent: the worst of every diagram.
   */
  scope?: StationId
}

export interface LookCallout {
  station: StationId
  title: string
  lines: readonly string[]
  tone: Tone
}

export interface LookTable {
  title: string
  say: string
  /** A few words for the card on the stage: what the look counts so far ("361 reads, 66 writes"). The Summary has none. */
  count?: string
  facts: ReadonlyArray<{ name: string; value: string }>
  columns: readonly string[]
  rows: ReadonlyArray<{ station: StationId | null; name: string; cells: readonly string[]; note?: string }>
  /** `lead`: the list is about this moment, the playhead's ("Waiting on people now, Sat 12:00"), and stands over the rows, between the sentence and the table. */
  lists: ReadonlyArray<{ title: string; lines: readonly string[]; lead?: boolean }>
}

export interface LookInfo {
  id: Look
  name: string
  overlay: FactoryLens
  empty: { title: string; hint: string }
  keepsRow(row: TraceRow, ctx: LookContext): boolean
  keepsWork(work: WorkRow): boolean
  /** Null: the path of the piece of work in hand. */
  lights(ctx: LookContext): { stations: readonly StationId[]; links: readonly LinkId[] } | null
  /** Eight at most, the worst first, counted up to `ctx.until` so that they count up as a run plays. */
  callouts(ctx: LookContext): LookCallout[]
  /** Null: nothing to say. */
  table(ctx: LookContext): LookTable | null
}

/** The most callouts a look puts on the stage. */
export const LOOK_CALLOUTS = 8

type TableRow = { station: StationId | null; name: string; cells: readonly string[]; note?: string }

/** The piece of work in hand, or null for all work. */
function caseInHand(ctx: LookContext): number | null {
  if (!ctx.trace) return null
  return ctx.trace.rows.get(ctx.trace.root)?.case ?? null
}

/** The visits a look reads: those of the piece of work in hand, else all. */
function visitsInHand(ctx: LookContext, record: RunRecord): readonly RecordVisit[] {
  const caseId = caseInHand(ctx)
  if (caseId === null) return record.visits
  return (record.byCase.get(caseId) ?? []).map((place) => record.visits[place])
}

/** The work a look reads: the piece of work in hand, else all. */
function workInHand(ctx: LookContext): readonly WorkRow[] {
  const caseId = caseInHand(ctx)
  return caseId === null ? ctx.work : ctx.work.filter((work) => work.case === caseId)
}

const listed = new WeakMap<readonly CaseSummary[], Map<number, CaseSummary>>()

/** What the list of all work says of a piece of work: the engine's own row (`reader.cases()`, 4.2). Indexed once for a list. */
function listedCase(ctx: LookContext, caseId: number): CaseSummary | undefined {
  const cases = ctx.reader.cases()
  let known = listed.get(cases)
  if (!known) {
    known = new Map()
    for (const one of cases) known.set(one.case, one)
    listed.set(cases, known)
  }
  return known.get(caseId)
}

/**
 * The name of a piece of work as the list says it (`CaseSummary.name`), so that a look and the row beside it
 * call it the same; the name of the look's own row where the engine's list does not have the piece of work.
 */
function saidName(ctx: LookContext, caseId: number): string | undefined {
  return listedCase(ctx, caseId)?.name ?? ctx.work.find((work) => work.case === caseId)?.name
}

/** What is said of the work in hand: its name, or how many there are. */
function subjectOf(ctx: LookContext): string {
  const caseId = caseInHand(ctx)
  if (caseId !== null) return saidName(ctx, caseId) ?? 'This piece of work'
  return countOf(ctx.work.length, 'piece of work', 'pieces of work')
}

/** True for a shape that stands in the diagram the callouts are wanted for: any shape when none is named. */
function onStage(ctx: LookContext, station: StationId): boolean {
  return ctx.scope === undefined || diagramOf(station) === ctx.scope
}

/** The value half of a list is below, as the engine's measures take it. */
function typicalOf(values: number[]): number {
  values.sort((a, b) => a - b)
  return values[Math.min(values.length - 1, Math.floor(values.length / 2))]
}

function article(name: string): string {
  return /^[aeiou]/i.test(name) ? 'an' : 'a'
}

/* ---------------------------------------------------------------- everything */

const DOERS: readonly Doer[] = ['code', 'agent', 'person', 'system']
const DOER_WORDS: Record<Doer, string> = { agent: 'agents', code: 'code', person: 'people', system: 'systems' }

/** Who is said to have worked, in a sentence: "code", "agents", "people", "systems". */
export function doerWords(by: Doer): string {
  return DOER_WORDS[by]
}

/** What a piece of work, or all of it, came to: who worked, who was paid, what was called. */
export interface WorkTally {
  worked: Record<Doer, Seconds>
  inLine: Seconds
  /** Money, by who was paid: agents, models, machines, people, code, systems. */
  paid: Map<string, number>
  calls: Map<WorkKindId, number>
  touches: number
  peopleTime: Seconds
  /** The shapes of the main diagram the work came back to: the highest lap at each. */
  laps: Map<StationId, number>
}

/** One pass over the visits of one piece of work (or of all, when `caseId` is null). */
export function tallyOf(record: RunRecord, graph: FactoryGraph, caseId: number | null): WorkTally {
  const tally: WorkTally = { worked: { agent: 0, code: 0, person: 0, system: 0 }, inLine: 0, paid: new Map(), calls: new Map(), touches: 0, peopleTime: 0, laps: new Map() }
  const pay = (who: string, money: number): void => {
    if (money > 0) tally.paid.set(who, (tally.paid.get(who) ?? 0) + money)
  }
  const visit = (one: RecordVisit): void => {
    tally.inLine += one.inLine
    if (one.lap > 1 && !one.call && !one.station.includes('/')) tally.laps.set(one.station, Math.max(tally.laps.get(one.station) ?? 0, one.lap))
    // The time and the money of a shape with a diagram inside are those of the shapes inside.
    if (one.doorway) return
    const station = graph.stations.get(one.station)
    const by = one.by ?? station?.by ?? 'system'
    // Its own time: while a call is out the time is the call's (the engine's `time` counts each stretch once).
    tally.worked[by] += Math.max(0, one.worked - one.out)
    // A person was needed once work began with them, however long it took.
    if (one.by === 'person') {
      tally.touches++
      tally.peopleTime += one.worked
    }
    pay(station?.family === 'Models' || one.kind === 'model-call' ? 'models' : DOER_WORDS[by], one.cost)
  }
  const unit = (one: RecordUnit): void => pay('machines', one.cost)
  const call = (kind: WorkKindId): void => {
    // A call that carries a trace is the factory's own record-keeping: it marks the visit that made it.
    if (kind !== 'trace') tally.calls.set(kind, (tally.calls.get(kind) ?? 0) + 1)
  }
  if (caseId === null) {
    for (const one of record.visits) visit(one)
    for (const one of record.units) unit(one)
    for (const kinds of record.callsByCase.values()) for (const kind of kinds) call(kind)
  } else {
    for (const place of record.byCase.get(caseId) ?? []) visit(record.visits[place])
    for (const place of record.unitsByCase.get(caseId) ?? []) unit(record.units[place])
    for (const kind of record.callsByCase.get(caseId) ?? []) call(kind)
  }
  return tally
}

/** The kinds of call in the order they are listed: the built-in ones as the catalogue has them, then the document's own. */
const CALL_ORDER: readonly WorkKindId[] = ['model-call', 'tool-call', 'context', 'memory', 'lesson', 'file', 'approval', 'question', 'message']

/** Calls by what they carry, in the Summary's order: "12 model calls, 12 tool calls, 18 context reads". */
export function callsWords(doc: ArchDocument, calls: ReadonlyMap<WorkKindId, number>): string {
  const kinds = [...calls.keys()].sort((a, b) => {
    const x = CALL_ORDER.indexOf(a)
    const y = CALL_ORDER.indexOf(b)
    return (x < 0 ? CALL_ORDER.length : x) - (y < 0 ? CALL_ORDER.length : y) || a.localeCompare(b)
  })
  return kinds.map((kind) => `${countWords(calls.get(kind) ?? 0)} ${kindName(doc, kind, calls.get(kind) ?? 0)}`).join(', ')
}

interface SummaryKept {
  record: RunRecord
  work: WorkRow
  doc: ArchDocument
  table: LookTable
}

const summaries = new WeakMap<FactoryRun, SummaryKept>()

/**
 * The Summary of 3.5 a, for ONE piece of work: the one in hand, or the only one the run has. Null with all work
 * in hand: what is about all work at once is the Simulate view's. Worked out once for a record.
 */
function summaryTable(ctx: LookContext): LookTable | null {
  const caseId = caseInHand(ctx) ?? (ctx.work.length === 1 ? ctx.work[0].case : null)
  const one = caseId === null ? undefined : ctx.work.find((work) => work.case === caseId)
  if (!one) return null
  const record = recordOf(ctx.run, ctx.graph)
  const kept = summaries.get(ctx.run)
  if (kept && kept.record === record && kept.work === one && kept.doc === ctx.doc) return kept.table
  const table = summarize(ctx, record, one)
  summaries.set(ctx.run, { record, work: one, doc: ctx.doc, table })
  return table
}

function summarize(ctx: LookContext, record: RunRecord, one: WorkRow): LookTable {
  const { doc, graph, run } = ctx
  const tally = tallyOf(record, graph, one.case)
  const facts: Array<{ name: string; value: string }> = []

  const took = formatSpan(one.took)
  facts.push({
    name: 'Lead time',
    value: one.fate === 'done' ? took : one.fate === 'open' ? `${took} so far` : `${took}, then it ${one.fate === 'dropped' ? 'was dropped' : 'failed'}`,
  })

  const working = DOERS.reduce((sum, by) => sum + tally.worked[by], 0)
  facts.push({ name: 'Time', value: `working ${formatSpan(working)}, ${tally.inLine > 0 ? `in line ${formatSpan(tally.inLine)}` : 'none in line'}` })

  const doers = DOERS.filter((by) => tally.worked[by] > 0).sort((a, b) => tally.worked[b] - tally.worked[a])
  facts.push({
    name: 'Worked by',
    value: doers.length === 0 ? 'nobody: no work took any time' : doers.map((by) => `${DOER_WORDS[by]} ${formatSpan(tally.worked[by])}`).join(', '),
  })

  const paid = [...tally.paid].sort((a, b) => b[1] - a[1])
  facts.push({ name: 'Money', value: paid.length === 0 ? 'nothing was spent' : paid.map(([who, money]) => `${who} ${formatMoney(money)}`).join(', ') })
  facts.push({ name: 'Calls', value: tally.calls.size === 0 ? 'none' : callsWords(doc, tally.calls) })
  facts.push({
    name: 'People',
    value: tally.touches === 0 ? 'nobody touched this work' : `${countOf(tally.touches, 'visit', 'visits')} to people${tally.peopleTime > 0 ? `, ${formatSpan(tally.peopleTime)} of their time` : ''}`,
  })
  if (tally.laps.size > 0) {
    const laps = [...tally.laps].sort((a, b) => b[1] - a[1])
    facts.push({ name: 'Laps', value: laps.map(([id, lap]) => `${countWords(lap)} at ${labelOf(graph, id)}`).join(', ') })
  }

  // Its story in a sentence, from the engine's list of all work (11.4, 11.5), so that it says what the work ended
  // as where that is not what it entered as: a task that was gathered into a release ends ", as a release.", as
  // the row of the list beside it says. The look's own row only where the list does not have the piece of work.
  const words = { doc, run, graph, workName: (id: number) => saidName(ctx, id) ?? 'This piece of work' }
  const inList = listedCase(ctx, one.case)
  const say = inList ? sayWork(inList, words) : sayWork(one, words)
  return { title: 'Summary', say, facts, columns: [], rows: [], lists: [] }
}

/* --------------------------------------------- what failed at a shape, in words */

// The look Failures comes later. What it would say of one shape is this callout: "CI pipeline", "7 of 39
// failed", "Nothing takes them on". It stood on the shape when the view's own finding `endedBadly` was shown;
// that rule gave way to the shared finding of the same code (src/factory/findings), whose `at` names the shape.

interface FailureCount {
  station: StationId
  /**
   * The work that had come by the moment, and of it what had ended so: a visit counts for the pieces of work it
   * stands for, so that a batch that failed is as many as the sentence about it says.
   */
  visits: number
  ended: number
  bad: boolean
  /** How they ended, the most frequent first. */
  outcomes: Array<[string, number]>
  /** Where the work went after the most frequent of them: null when nothing took it on. */
  next: { to: StationId; back: boolean } | null
}

/** Where a visit's work went next, as '<id' (back to a shape it has been to, or to whoever asked) or '>id' (on); '' when nothing took it on. */
function wentOn(record: RunRecord, graph: FactoryGraph, visit: RecordVisit): string {
  if (visit.call) {
    const caller = visit.caller >= 0 ? record.visits[visit.caller] : undefined
    return caller ? `<${caller.station}` : ''
  }
  const taken = visit.left?.[0]
  if (taken === undefined) return ''
  const link = graph.links.get(taken)
  if (!link) return ''
  const next = visit.next >= 0 ? record.visits[visit.next] : undefined
  return `${next && next.station === link.to && next.lap > 1 ? '<' : '>'}${link.to}`
}

/** The visits to one shape that ended with an outcome that says no up to a moment: what Failures is about. Null when none did. */
function failuresAt(record: RunRecord, graph: FactoryGraph, station: StationId, until: Seconds): FailureCount | null {
  let visits = 0
  let ended = 0
  let bad = false
  const outcomes = new Map<string, number>()
  const went = new Map<string, Map<string, number>>()
  for (const place of record.at.get(station)?.visits ?? []) {
    const visit = record.visits[place]
    if (visit.start > until) continue
    visits += visit.pieces
    if (visit.end > until || !saysNo(visit.outcome)) continue
    ended += visit.pieces
    if (isBadOutcome(visit.outcome)) bad = true
    outcomes.set(visit.outcome, (outcomes.get(visit.outcome) ?? 0) + visit.pieces)
    let ways = went.get(visit.outcome)
    if (!ways) went.set(visit.outcome, (ways = new Map()))
    const where = wentOn(record, graph, visit)
    ways.set(where, (ways.get(where) ?? 0) + visit.pieces)
  }
  if (ended === 0) return null
  const sorted = [...outcomes].sort((a, b) => b[1] - a[1])
  const way = [...(went.get(sorted[0][0]) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  return { station, visits, ended, bad, outcomes: sorted, next: way === '' ? null : { to: way.slice(1), back: way.startsWith('<') } }
}

/**
 * What failed at one shape, as a callout: its name, "7 of 39 failed", and "Nothing takes them on" or where the
 * work went ("Back to Coding agent"). For all work, up to a moment (the whole run when absent). Null when no
 * visit there ended badly or with a warning tone.
 */
export function failureCallout(run: FactoryRun, graph: FactoryGraph, station: StationId, until: Seconds = Infinity): LookCallout | null {
  const row = failuresAt(recordOf(run, graph), graph, station, until)
  if (!row) return null
  const [first, ...rest] = row.outcomes
  const head = `${countWords(first[1])} of ${countWords(row.visits)} ${outcomeWords(first[0])}`
  const more = rest.map(([name, count]) => `${countWords(count)} ${outcomeWords(name)}`)
  const next = row.next === null ? `Nothing takes ${first[1] === 1 ? 'it' : 'them'} on` : `${row.next.back ? 'Back to' : 'On to'} ${labelOf(graph, row.next.to)}`
  return { station, title: labelOf(graph, station), lines: [[head, ...more].join(', '), next], tone: row.bad ? 'bad' : 'warn' }
}

/* -------------------------------------------------------- memory and context */

/** The kinds of work whose rows this look keeps wherever they go: a context read, a memory write, a lesson, a file. */
const MEMORY_KINDS: ReadonlySet<WorkKindId> = new Set(['context', 'memory', 'lesson', 'file'])

interface StoreCount {
  /** The shapes counted together: one shape, or the shapes that are one store (`storeKey`: the copies of a shared shape, a store drawn in several diagrams). */
  stations: StationId[]
  reads: number
  writes: number
  /** Work of another kind that came through, and how much of it was on the main line. */
  passed: number
  passedOnLine: number
  firstRead: RecordVisit | null
  lastRead: RecordVisit | null
  firstWrite: RecordVisit | null
  lastWrite: RecordVisit | null
}

/** True for a visit this look counts, lights and calls out: a visit to a store, as the lens rings them. */
function atStore(graph: FactoryGraph, visit: RecordVisit): boolean {
  return isStore(graph.stations.get(visit.station))
}

/**
 * What the table calls one store: its name. The copies of a shape of a shared diagram are one store, and so is
 * a store drawn both on the main diagram and inside the agents that read it (3.5 d has one line for RAG DB:
 * its reads, "and passed once on the main line").
 */
function storeKey(graph: FactoryGraph, id: StationId): string {
  return labelOf(graph, id)
}

/**
 * Reads, writes and what passed at the stores, up to a moment: by shape, or with the shapes that are one store
 * counted together. A call into a store writes when it carries a memory write, a trace or a file, and reads
 * otherwise (2.7). Work that is handed into a store writes it, whatever the work is: whoever hands it in feeds
 * the store, as the lens of this look's name counts it (`writesStore` of src/factory/lenses/rules.ts),
 * so that the table and the line under the store on the stage say one number. A call the
 * store passed on is counted where it was answered, and work that entered the factory at the store (the store is
 * a source, or a scenario put the work there) came through it: both passed.
 */
function storesOf(graph: FactoryGraph, visits: readonly RecordVisit[], until: Seconds, together: boolean): Map<string, StoreCount> {
  const stores = new Map<string, StoreCount>()
  for (const visit of visits) {
    if (visit.start > until || !atStore(graph, visit)) continue
    const key = together ? storeKey(graph, visit.station) : visit.station
    let store = stores.get(key)
    if (!store) stores.set(key, (store = { stations: [], reads: 0, writes: 0, passed: 0, passedOnLine: 0, firstRead: null, lastRead: null, firstWrite: null, lastWrite: null }))
    if (!store.stations.includes(visit.station)) store.stations.push(visit.station)
    if (visit.through) {
      store.passed++
    } else if (!visit.call && visit.before < 0) {
      store.passed++
      store.passedOnLine++
    } else if (!visit.call || writesStore(visit.kind)) {
      store.writes++
      store.firstWrite ??= visit
      store.lastWrite = visit
    } else {
      store.reads++
      store.firstRead ??= visit
      store.lastRead = visit
    }
  }
  return stores
}

function storeLine(store: StoreCount): string {
  const parts: string[] = []
  if (store.reads > 0) parts.push(countOf(store.reads, 'read', 'reads'))
  if (store.writes > 0) parts.push(countOf(store.writes, 'write', 'writes'))
  if (parts.length === 0) parts.push(`passed ${timesWords(store.passed)}`)
  return parts.join(', ')
}

/** What the rows of this look show beyond the stores: the calls that carried memory or context to a shape that is no store. */
interface Elsewhere {
  /** How many calls of each kind. */
  calls: Map<WorkKindId, number>
  /** The shapes they went to, by name, each with how many came. */
  at: Map<string, number>
}

/**
 * The calls that carry a context read, a memory write, a lesson or a file and were answered at a shape that is
 * no store, up to a moment (the agent that reads its context from the logs: "Logs and traces" is a record). The
 * look keeps their rows (`keepsRow`), so its table says them; it says them by what they carry and never as a
 * read or a write, which 2.7 says of a store alone, and it names their shapes in words, not as lines of the
 * table: the lines and the plates are the stores the lens rings.
 */
function elsewhereOf(graph: FactoryGraph, visits: readonly RecordVisit[], until: Seconds): Elsewhere {
  const calls = new Map<WorkKindId, number>()
  const at = new Map<string, number>()
  for (const visit of visits) {
    if (visit.start > until || !visit.call || visit.through || !MEMORY_KINDS.has(visit.kind) || atStore(graph, visit)) continue
    calls.set(visit.kind, (calls.get(visit.kind) ?? 0) + 1)
    const name = storeKey(graph, visit.station)
    at.set(name, (at.get(name) ?? 0) + 1)
  }
  return { calls, at }
}

/** The most shapes that are no store the sentence names; the rest are counted. */
const ELSEWHERE_NAMED = 3

/**
 * "30 context reads went to Logs and traces, which is no store." Empty when nothing went anywhere but to a store.
 * `soFar`: counted up to the playhead, and no sentence before this one has said so.
 */
function elsewhereWords(doc: ArchDocument, elsewhere: Elsewhere, soFar: boolean): string {
  if (elsewhere.at.size === 0) return ''
  const names = [...elsewhere.at].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const said = names.length > ELSEWHERE_NAMED ? [...names.slice(0, ELSEWHERE_NAMED - 1), `${countWords(names.length - (ELSEWHERE_NAMED - 1))} more shapes`] : names
  const calls = callsWords(doc, elsewhere.calls)
  return `${calls.charAt(0).toUpperCase()}${calls.slice(1)} went to ${listWords(said)}${soFar ? ' so far' : ''}, ${names.length > 1 ? 'none of them a store' : 'which is no store'}.`
}

/**
 * Who made a read or a write: the shape whose visit called, or the shape that handed the work in, with where it
 * is. Null for work that came by itself.
 */
function callerWords(record: RunRecord, graph: FactoryGraph, visit: RecordVisit): string | null {
  const from = visit.call ? visit.caller : visit.before
  const caller = from >= 0 ? record.visits[from] : undefined
  return caller ? placeWords(graph, caller.station) : null
}

/** Where the copies of a shared store are, for its line of the table: "inside Chief of staff, Coding agent and 3 more". Empty for a shape of the main diagram. */
function doorsOf(graph: FactoryGraph, stations: readonly StationId[]): string {
  const doors: string[] = []
  for (const id of stations) {
    const parent = graph.stations.get(id)?.parent
    if (parent === null || parent === undefined) continue
    const door = placeWords(graph, parent)
    if (!doors.includes(door)) doors.push(door)
  }
  if (doors.length === 0) return ''
  const named = doors.length > 3 ? [...doors.slice(0, 2), `${countWords(doors.length - 2)} more`] : doors
  return `inside ${listWords(named)}`
}

function memoryTable(ctx: LookContext): LookTable | null {
  const { graph, run } = ctx
  const record = recordOf(run, graph)
  const visits = visitsInHand(ctx, record)
  const stores = [...storesOf(graph, visits, ctx.until, true).values()].sort((a, b) => b.reads + b.writes - (a.reads + a.writes) || b.passed - a.passed)
  const elsewhere = elsewhereOf(graph, visits, ctx.until)
  const reads = stores.reduce((sum, store) => sum + store.reads, 0)
  const writes = stores.reduce((sum, store) => sum + store.writes, 0)
  const soFar = ctx.until < record.end
  const rows: TableRow[] = stores.map((store) => {
    const notes: string[] = []
    const doors = doorsOf(graph, store.stations)
    if (doors) notes.push(doors)
    if (store.lastWrite) {
      const who = callerWords(record, graph, store.lastWrite)
      notes.push(`written ${who ? `by ${who}` : 'on the main line'}, ${clockToSecond(run, store.lastWrite.start)}`)
    }
    if (store.passed > 0) {
      notes.push(`${store.reads + store.writes > 0 && notes.length === 0 ? 'and ' : ''}passed ${timesWords(store.passed)}${store.passedOnLine === store.passed ? ' on the main line' : ''}`)
    }
    const row: TableRow = { station: store.stations[0], name: labelOf(graph, store.stations[0]), cells: [countWords(store.reads), countWords(store.writes)] }
    if (notes.length > 0) row.note = notes.join('; ')
    return row
  })

  // The stores nothing came to, in one line: a name that has a line above is not among them.
  const touched = new Set(stores.map((store) => storeKey(graph, store.stations[0])))
  const idle = new Map<string, string>()
  for (const [id, station] of graph.stations) {
    if (!isStore(station)) continue
    const key = storeKey(graph, id)
    if (!touched.has(key) && !idle.has(key)) idle.set(key, labelOf(graph, id))
  }
  if (idle.size > 0) rows.push({ station: null, name: [...idle.values()].join(', '), cells: [], note: soFar ? 'not touched so far' : 'not touched in this run' })
  const subject = subjectOf(ctx)
  if (rows.length === 0 && elsewhere.at.size === 0) {
    // Nothing yet, and the rows to the right of the playhead carry what is still to come: said as "so far", so
    // that the tab never says of the whole run that nothing was read while the dock lists the read.
    if (soFar && elsewhereOf(graph, visits, Infinity).at.size > 0) {
      return { title: 'Memory and context', say: `${subject} read nothing and wrote nothing so far.`, count: 'no reads, no writes', facts: [], columns: [], rows: [], lists: [] }
    }
    // Nothing was read or written, nothing of the kind went anywhere and the factory has nowhere to keep anything: nothing to say.
    return null
  }

  const early: string[] = []
  const unread: string[] = []
  for (const store of stores) {
    const name = labelOf(graph, store.stations[0])
    if (store.firstRead && store.firstWrite && store.firstRead.start < store.firstWrite.start) {
      const who = callerWords(record, graph, store.firstRead)
      early.push(`${name}, ${who ? `by ${who}, ` : ''}${clockToSecond(run, store.firstRead.start)}. In this run it read what an earlier run left.`)
    }
    if (store.lastWrite && (!store.lastRead || store.lastRead.start < store.lastWrite.start)) {
      unread.push(`${name}, written ${clockToSecond(run, store.lastWrite.start)}.`)
    }
  }
  const lists: Array<{ title: string; lines: readonly string[] }> = []
  if (early.length > 0) lists.push({ title: 'Read before anything was written', lines: early })
  if (unread.length > 0) lists.push({ title: 'Never read after it was written', lines: unread })

  // What the stores were read and written, as the lens counts it; then what the rows show beyond the stores. Where
  // nothing came to a store, the second is the whole sentence: "read nothing" beside a row that carries a context
  // read would be false by the look's own rows.
  const atStores =
    reads === 0 && writes === 0
      ? `${subject} read nothing and wrote nothing${soFar ? ' so far' : ''}.`
      : `${subject} read ${reads === 0 ? 'nothing' : timesWords(reads)} and wrote ${writes === 0 ? 'nothing' : timesWords(writes)}${soFar ? ' so far' : ''}.`
  const beyond = elsewhereWords(ctx.doc, elsewhere, soFar && reads === 0 && writes === 0)
  const say = beyond === '' ? atStores : reads === 0 && writes === 0 ? beyond : `${atStores} ${beyond}`
  const counted = `${reads === 0 ? 'no reads' : countOf(reads, 'read', 'reads')}, ${writes === 0 ? 'no writes' : countOf(writes, 'write', 'writes')}`
  const carried = beyond === '' ? '' : callsWords(ctx.doc, elsewhere.calls)
  const count = carried === '' ? counted : reads === 0 && writes === 0 ? `${carried}, none at a store` : `${counted}, ${carried} elsewhere`
  return { title: 'Memory and context', say, count, facts: [], columns: rows.length > 0 ? ['Reads', 'Writes'] : [], rows, lists }
}

/* --------------------------------------------------------------------- people */

/** What is asked of a person, and what is only shown to them. */
const ASK_KINDS: ReadonlySet<WorkKindId> = new Set(['approval', 'question'])
const POST_KIND: WorkKindId = 'message'
/** "What reached people" lists this many, the latest. */
const PEOPLE_EVENTS = 12

function isPeopleKind(kind: WorkKindId): boolean {
  return ASK_KINDS.has(kind) || kind === POST_KIND
}

/** True for a visit a person works, or one that stands at the door of a shape a person works at. */
function atPerson(graph: FactoryGraph, visit: RecordVisit): boolean {
  return (visit.by ?? graph.stations.get(visit.station)?.by) === 'person'
}

const behind = new WeakMap<FactoryGraph, Map<StationId, StationId | null>>()

/** The person a waiting place keeps work for: the first shape worked by a person its hand-offs lead to. Null for any other shape. */
function personBehind(graph: FactoryGraph, id: StationId): StationId | null {
  let known = behind.get(graph)
  if (!known) behind.set(graph, (known = new Map()))
  const cached = known.get(id)
  if (cached !== undefined) return cached
  let found: StationId | null = null
  let places: StationId[] = [id]
  for (let hops = 0; hops < 3 && found === null && places.length > 0; hops++) {
    const next: StationId[] = []
    for (const place of places) {
      const station = graph.stations.get(place)
      if (!station || station.role !== 'wait') continue
      for (const link of station.flows) {
        const to = graph.links.get(link)?.to
        const target = to === undefined ? undefined : graph.stations.get(to)
        if (to === undefined || !target) continue
        if (target.by === 'person' && target.role === 'work') found ??= to
        else if (target.role === 'wait') next.push(to)
      }
    }
    places = next
  }
  known.set(id, found)
  return found
}

/** Something that reached a person, or waits to: an ask (a call a person answers) or work handed over. */
interface PersonVisit {
  /** The person; or the waiting place, when nobody stands behind it. */
  person: StationId
  /** The waiting place it came through. */
  through: StationId | null
  /** The shape that asked; null for work that was handed over. */
  asker: StationId | null
  ask: boolean
  kind: WorkKindId
  item: number
  case: number
  asked: Seconds
  /** When the person was done with it: Infinity while they are not. */
  answered: Seconds
  worked: Seconds
  outcome: string
  /** It left the waiting place without an answer: timed out, turned away. */
  gone: boolean
}

interface PeopleRead {
  visits: PersonVisit[]
  posts: Array<{ time: Seconds; by: StationId | null; to: StationId }>
  /** Everything else that happened: the visits that were not a person's. */
  steps: number
  stations: Set<StationId>
  links: Set<LinkId>
}

/** What reached people up to a moment, in one pass over the visits in hand. */
function peopleOf(record: RunRecord, graph: FactoryGraph, visits: readonly RecordVisit[], until: Seconds): PeopleRead {
  const out: PeopleRead = { visits: [], posts: [], steps: 0, stations: new Set(), links: new Set() }
  for (const visit of visits) {
    if (visit.start > until) continue
    const caller = visit.caller >= 0 ? record.visits[visit.caller].station : null
    const light = (): void => {
      out.stations.add(visit.station)
      if (!visit.call) return
      if (caller !== null) out.stations.add(caller)
      if (visit.left) for (const link of visit.left) out.links.add(link)
    }
    // A message is seen, not answered, whoever it goes to.
    if (visit.call && visit.kind === POST_KIND) {
      out.posts.push({ time: visit.start, by: caller, to: visit.station })
      light()
      continue
    }
    if (atPerson(graph, visit)) {
      // A person who starts work is lit; the work did not reach them, it came from them.
      if (graph.stations.get(visit.station)?.role === 'source') {
        out.stations.add(visit.station)
        continue
      }
      const before = visit.before >= 0 ? record.visits[visit.before] : undefined
      const waitedAt = before !== undefined && graph.stations.get(before.station)?.role === 'wait' ? before : undefined
      if (waitedAt) out.stations.add(waitedAt.station)
      out.visits.push({
        person: visit.station,
        through: waitedAt ? waitedAt.station : null,
        asker: visit.call ? caller : null,
        ask: visit.call,
        kind: visit.kind,
        item: visit.item,
        case: visit.case,
        asked: waitedAt ? waitedAt.start : visit.start,
        answered: visit.end <= until ? visit.end : Infinity,
        worked: visit.worked,
        outcome: visit.outcome,
        gone: false,
      })
      light()
      continue
    }
    if (graph.stations.get(visit.station)?.role === 'wait') {
      const person = personBehind(graph, visit.station)
      if (person !== null || (visit.call && isPeopleKind(visit.kind))) {
        light()
        if (person !== null) out.stations.add(person)
        // Once the work is with the person, their own visit says the rest.
        const next = visit.next >= 0 ? record.visits[visit.next] : undefined
        if (next !== undefined && next.start <= until && atPerson(graph, next)) continue
        const left = visit.end <= until
        if (left && !isBadOutcome(visit.outcome)) continue
        out.visits.push({
          person: person ?? visit.station,
          through: person === null ? null : visit.station,
          asker: visit.call ? caller : null,
          ask: visit.call,
          kind: visit.kind,
          item: visit.item,
          case: visit.case,
          asked: visit.start,
          answered: Infinity,
          worked: 0,
          outcome: visit.outcome,
          gone: left,
        })
        continue
      }
    }
    // An ask that something other than a person answered is lit, and is a step like any other.
    if (visit.call && ASK_KINDS.has(visit.kind)) light()
    out.steps++
  }
  return out
}

/** What one person, or one inbox, was asked and handed. */
interface PersonCount {
  person: StationId
  asks: number
  answered: number
  askWaits: number[]
  /** Visits of work handed to them, and those of them that are done. */
  handed: number
  done: number
  handWaits: number[]
  /** The pieces of work those visits were of: work that comes back, or reaches them in parts, is one piece of work. */
  work: Set<number>
  /** Still with them, or in front of them, at the moment. */
  waiting: number
  outcomes: Map<string, number>
}

function countPeople(read: PeopleRead): PersonCount[] {
  const people = new Map<StationId, PersonCount>()
  for (const visit of read.visits) {
    let count = people.get(visit.person)
    if (!count) people.set(visit.person, (count = { person: visit.person, asks: 0, answered: 0, askWaits: [], handed: 0, done: 0, handWaits: [], work: new Set(), waiting: 0, outcomes: new Map() }))
    const over = visit.answered !== Infinity
    if (visit.ask) {
      count.asks++
      if (over) {
        count.answered++
        count.askWaits.push(visit.answered - visit.asked)
      }
    } else {
      count.handed++
      count.work.add(visit.case)
      if (over) {
        count.done++
        count.handWaits.push(visit.answered - visit.asked)
      }
    }
    if (over || visit.gone) count.outcomes.set(visit.outcome, (count.outcomes.get(visit.outcome) ?? 0) + 1)
    else count.waiting++
  }
  // The worst first: whoever has the most waiting for them, then whoever was asked most.
  return [...people.values()].sort((a, b) => b.waiting - a.waiting || b.asks + b.handed - (a.asks + a.handed))
}

/**
 * Work handed to people, in the core's words: a piece of work is one piece of work from entering to its end,
 * however often it comes; each time it comes is a visit. "3 pieces of work", "1 piece of work in 3 visits".
 */
function handedWords(work: number, visits: number): string {
  const pieces = countOf(work, 'piece of work', 'pieces of work')
  return visits === work ? pieces : `${pieces} in ${countOf(visits, 'visit', 'visits')}`
}

function personLines(count: PersonCount): string[] {
  const lines: string[] = []
  if (count.asks > 0) {
    const asks = countOf(count.asks, 'ask', 'asks')
    lines.push(
      count.answered === 0
        ? `${asks}, not answered yet`
        : `${asks}, ${count.answered === count.asks ? '' : `${countWords(count.answered)} `}answered in ${formatSpan(typicalOf([...count.askWaits]))}`,
    )
  }
  if (count.handed > 0) {
    const handed = handedWords(count.work.size, count.handed)
    lines.push(
      count.done === 0
        ? `${handed}, none done yet`
        : `${handed}, ${count.done === count.handed ? '' : `${countWords(count.done)} ${count.work.size === count.handed ? '' : 'of them '}`}done in ${formatSpan(typicalOf([...count.handWaits]))}`,
    )
  }
  return lines
}

/**
 * When a shape that is closed at a moment next opens, in seconds of the run: the engine's own reading
 * (`opensAt`: the office's hours, the shape's own and the scenario's changes in force, also past the end of the
 * run), which the hover on the stage names too (ai-factory-toc.md, T9.5), so that this look and the hover say
 * one time. Null when it is open at that moment, when no hour says when it opens, and for a shape the drawing
 * has lost.
 */
function nextOpening(run: FactoryRun, graph: FactoryGraph, id: StationId, time: Seconds): Seconds | null {
  const station = graph.stations.get(id)
  return station ? opensAt(station, run, graph, time) : null
}

/** A piece of work's name as it reads inside a sentence: "pull request 27"; a label stays as it was written. */
function workInWords(ctx: LookContext, caseId: number): string {
  const name = saidName(ctx, caseId)
  if (name === undefined) return 'a piece of work'
  const said = listedCase(ctx, caseId)
  const row = said ? undefined : ctx.work.find((work) => work.case === caseId)
  const kind = kindName(ctx.doc, said ? said.endedAs : (row?.kind ?? 'task'))
  const number = said ? said.number : (row?.number ?? 0)
  const usual = `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${number}`
  return name === usual ? `${kind} ${number}` : name
}

function peopleTable(ctx: LookContext): LookTable | null {
  const { graph, run, doc } = ctx
  // Nothing in this run is about people at all: nothing to say.
  if (!workInHand(ctx).some((work) => work.has.person)) return null
  const record = recordOf(run, graph)
  const now = Math.min(ctx.until, record.end)
  const read = peopleOf(record, graph, visitsInHand(ctx, record), ctx.until)
  if (read.visits.length === 0 && read.posts.length === 0) return { title: 'People', say: 'Nothing has reached people so far.', count: 'nothing so far', facts: [], columns: [], rows: [], lists: [] }

  // What reached people against what the agents did.
  const asks = read.visits.filter((visit) => visit.ask)
  const handed = read.visits.filter((visit) => !visit.ask)
  const answered = asks.filter((visit) => visit.answered !== Infinity).length
  const done = handed.filter((visit) => visit.answered !== Infinity).length
  const did: string[] = []
  const counted: string[] = []
  if (read.posts.length > 0) {
    did.push(`saw ${countOf(read.posts.length, 'post', 'posts')}`)
    counted.push(countOf(read.posts.length, 'post', 'posts'))
  }
  if (asks.length > 0) {
    counted.push(`${countOf(asks.length, 'ask', 'asks')}, ${countWords(answered)} answered`)
    did.push(
      answered === asks.length
        ? `answered ${countOf(answered, 'ask', 'asks')}`
        : answered === 0
          ? `have ${countOf(asks.length, 'ask', 'asks')} to answer`
          : `answered ${countWords(answered)} of ${countOf(asks.length, 'ask', 'asks')}`,
    )
  }
  if (handed.length > 0) {
    // Pieces of work, not arrivals: work that came back three times is one piece of work in three visits.
    const work = new Set(handed.map((visit) => visit.case))
    const worked = new Set(handed.filter((visit) => visit.answered !== Infinity).map((visit) => visit.case))
    counted.push(`${countOf(work.size, 'piece of work', 'pieces of work')}, ${countWords(worked.size)} done`)
    did.push(
      done === handed.length
        ? `worked on ${handedWords(work.size, handed.length)}`
        : done === 0
          ? `have ${countOf(work.size, 'piece of work', 'pieces of work')} to do`
          : worked.size === work.size
            ? `worked on ${countOf(work.size, 'piece of work', 'pieces of work')} in ${countWords(done)} of ${countOf(handed.length, 'visit', 'visits')}`
            : `worked on ${countWords(worked.size)} of ${countOf(work.size, 'piece of work', 'pieces of work')}`,
    )
  }
  const say = `People ${listWords(did)}. Behind them the agents took ${countOf(read.steps, 'step', 'steps')}.`

  // Who waits on whom at this moment.
  const groups = new Map<string, PersonVisit[]>()
  for (const visit of read.visits) {
    if (visit.answered !== Infinity || visit.gone) continue
    const key = `${visit.person}|${visit.through ?? ''}|${visit.ask ? 'ask' : 'work'}`
    const group = groups.get(key)
    if (group) group.push(visit)
    else groups.set(key, [visit])
  }
  const waiting: string[] = []
  const closedSaid = new Set<StationId>()
  for (const group of groups.values()) {
    const oldest = group.reduce((first, visit) => (visit.asked < first.asked ? visit : first), group[0])
    const person = labelOf(graph, oldest.person)
    const through = oldest.through === null ? '' : `, through ${labelOf(graph, oldest.through)}`
    const since = `since ${formatClock(run, oldest.asked)}: ${formatSpan(now - oldest.asked)}`
    let line: string
    if (oldest.ask) {
      line =
        group.length === 1
          ? `${oldest.asker === null ? 'An ask' : placeWords(graph, oldest.asker)} waits on ${person}${through}, ${since}.`
          : `${countWords(group.length)} asks wait on ${person}${through}, the oldest ${since}.`
    } else {
      line =
        group.length === 1
          ? `${saidName(ctx, oldest.case) ?? 'A piece of work'} waits for ${person}${through}, ${since}.`
          : `${countWords(group.length)} pieces of work wait for ${person}${through}, the oldest ${since}.`
    }
    if (!closedSaid.has(oldest.person)) {
      const opens = nextOpening(run, graph, oldest.person, now)
      if (opens !== null) {
        line += ` ${person} is closed until ${formatClock(run, opens)}.`
        closedSaid.add(oldest.person)
      }
    }
    waiting.push(line)
  }

  // A line for each person or inbox.
  const rows: TableRow[] = countPeople(read).map((count) => {
    const waits = [...count.askWaits, ...count.handWaits]
    const row: TableRow = {
      station: count.person,
      name: placeWords(graph, count.person),
      cells: [countWords(count.asks + count.handed), countWords(count.answered + count.done), waits.length === 0 ? '–' : formatSpan(typicalOf(waits))],
    }
    const outcomes = [...count.outcomes].sort((a, b) => b[1] - a[1])
    if (outcomes.length > 0) row.note = outcomes.map(([name, many]) => `${outcomeWords(name)} ${countWords(many)}`).join(', ')
    return row
  })

  // What reached people, in order.
  const events: Array<{ time: Seconds; say: string }> = []
  for (const visit of read.visits) {
    const person = labelOf(graph, visit.person)
    if (visit.ask) {
      const item = run.items[visit.item]?.id === visit.item ? run.items[visit.item] : undefined
      const kind = kindName(doc, visit.kind)
      const what = item?.label ?? `${article(kind)} ${kind}`
      events.push({ time: visit.asked, say: `${visit.asker === null ? 'Someone' : placeWords(graph, visit.asker)} asked ${person}${visit.kind === 'approval' ? ' to approve' : ''}: ${what}` })
      if (visit.answered !== Infinity) events.push({ time: visit.answered, say: `${person} ${visit.outcome === 'done' ? 'answered' : outcomeWords(visit.outcome)} after ${formatSpan(visit.worked)}` })
    } else {
      events.push({ time: visit.asked, say: `${saidName(ctx, visit.case) ?? 'A piece of work'} reached ${person}` })
      if (visit.answered !== Infinity) {
        events.push({ time: visit.answered, say: `${person} ${visit.outcome === 'done' ? 'finished' : outcomeWords(visit.outcome)} ${workInWords(ctx, visit.case)} after ${formatSpan(visit.worked)}` })
      }
    }
  }
  for (const post of read.posts) events.push({ time: post.time, say: `${post.by === null ? 'Someone' : placeWords(graph, post.by)} posted to ${labelOf(graph, post.to)}` })
  events.sort((a, b) => a.time - b.time)
  const shown = events.slice(-PEOPLE_EVENTS).map((event) => `${formatClock(run, event.time)} ${event.say}`)
  if (events.length > PEOPLE_EVENTS) shown.unshift(`${countWords(events.length - PEOPLE_EVENTS)} more before these.`)

  const lists: Array<{ title: string; lines: readonly string[]; lead?: boolean }> = []
  if (waiting.length > 0) lists.push({ title: `Waiting on people now, ${formatClock(run, now)}`, lines: waiting, lead: true })
  if (shown.length > 0) lists.push({ title: 'What reached people', lines: shown })
  return { title: 'People', say, count: counted.join(', '), facts: [], columns: rows.length > 0 ? ['Asked', 'Answered', 'Typical wait'] : [], rows, lists }
}

/* ------------------------------------------------------- what leaves a record */

const keepersKnown = new WeakMap<FactoryGraph, boolean>()

/** True when the factory has a record: a shape for traces, an audit log, monitoring, a session, an agent console or a budget. */
export function hasRecordKeeper(graph: FactoryGraph): boolean {
  let known = keepersKnown.get(graph)
  if (known === undefined) {
    known = false
    for (const station of graph.stations.values()) {
      if (!recordByRule(station)) continue
      known = true
      break
    }
    keepersKnown.set(graph, known)
  }
  return known
}

/**
 * True for a shape whose work the factory's own record has, as the lens "What leaves a record" rings it (2.7):
 * a shape that takes part in a run and that has, or whose zone has, a connector of any kind to a record (a
 * relation counts whichever way it was drawn; a shape inside another leaves one when the shape it is inside of
 * does); and a record itself, which is the record. A call that carries a trace to a shape that is no record
 * leaves none. The rule is the lens's (src/factory/lenses/rules.ts); the name and the arguments are this file's.
 */
export function leavesRecord(graph: FactoryGraph, station: StationId): boolean {
  const shape = graph.stations.get(station)
  if (!shape) return false
  return recordByRule(shape) || leavesByRule(shape, graph)
}

/**
 * The shapes of the drawing each look is about, by the lens of its name (2.7), in the order of the drawing:
 * the stores of Memory and context, the people of People, and of What leaves a record the records and the
 * shapes that leave one (a record is among the records only). Every diagram of the document: the lens rings
 * those of the diagram on the stage and counts them all.
 */
export function lookShapes(graph: FactoryGraph): { stores: StationId[]; people: StationId[]; records: StationId[]; leaveRecord: StationId[] } {
  const out = { stores: [] as StationId[], people: [] as StationId[], records: [] as StationId[], leaveRecord: [] as StationId[] }
  for (const [id, station] of graph.stations) {
    if (isStore(station)) out.stores.push(id)
    if (isPerson(station)) out.people.push(id)
    if (isRecord(station)) out.records.push(id)
    else if (leavesRecord(graph, id)) out.leaveRecord.push(id)
  }
  return out
}

/** A shape work passed that leaves no record; the copies of a shape of a shared diagram are one. */
export interface BlindSpot {
  key: string
  /** The shapes counted together, each with its visits. */
  at: Map<StationId, number>
  /** The visits nothing recorded: every visit to a shape that leaves no record. */
  visits: number
}

/**
 * The shapes work passed up to a moment: how many there are, how many of them leave a record, and those that
 * leave none, the most visited first. Which is which is the drawing's to say, by the lens's rule, so `recorded`
 * are shapes of the lens's group "Leaves a record", the spots are shapes the lens gives no ring, and `passed`
 * is the two together. A record that work came to is none of them: it is the record (the lens lists it under
 * "Records" and nowhere else), so it is counted neither among the shapes that leave one nor among the shapes
 * work passed. One pass over the visits it is given.
 */
export function blindSpotsOf(graph: FactoryGraph, visits: readonly RecordVisit[], until: Seconds = Infinity): { passed: number; recorded: number; spots: BlindSpot[] } {
  const shapes = new Map<string, { leaves: boolean; spot: BlindSpot }>()
  for (const visit of visits) {
    if (visit.start > until) continue
    const station = graph.stations.get(visit.station)
    if (!station || station.role === 'none' || recordByRule(station)) continue
    const key = sharedKey(graph, visit.station)
    let shape = shapes.get(key)
    if (!shape) shapes.set(key, (shape = { leaves: leavesRecord(graph, visit.station), spot: { key, at: new Map(), visits: 0 } }))
    if (shape.leaves) continue
    shape.spot.visits++
    shape.spot.at.set(visit.station, (shape.spot.at.get(visit.station) ?? 0) + 1)
  }
  const spots: BlindSpot[] = []
  let recorded = 0
  for (const shape of shapes.values()) {
    if (shape.leaves) recorded++
    else spots.push(shape.spot)
  }
  return { passed: shapes.size, recorded, spots: spots.sort((a, b) => b.visits - a.visits) }
}

/** The name of the look and of its lens (2.7). */
const RECORD_LOOK = 'What leaves a record'

function blindTable(ctx: LookContext): LookTable | null {
  const { graph } = ctx
  // The tab is the one place that can say so when all work is in hand: the list of work keeps every piece.
  if (!hasRecordKeeper(graph)) return { title: RECORD_LOOK, say: LOOKS.blind.empty.title, count: 'nowhere to record', facts: [], columns: [], rows: [], lists: [] }
  const record = recordOf(ctx.run, graph)
  const { passed, recorded, spots } = blindSpotsOf(graph, visitsInHand(ctx, record), ctx.until)
  if (passed === 0) return null
  const where = caseInHand(ctx) === null ? 'that work passed' : 'on this path'
  // "1 of 19 shapes … leaves a record", "2 of 19 … leave a record": the verb goes with how many do.
  const verb = recorded === 1 || passed === 1 ? 'leaves' : 'leave'
  const leave = passed === 1 ? `The one shape ${where} ${recorded === 1 ? 'leaves a record' : 'leaves no record'}.` : `${countWords(recorded)} of ${countWords(passed)} shapes ${where} ${verb} a record.`
  return {
    title: RECORD_LOOK,
    say: leave,
    count: `${countWords(recorded)} of ${countOf(passed, 'shape', 'shapes')} ${verb} a record`,
    facts: [],
    columns: spots.length > 0 ? ['Visits nothing recorded'] : [],
    rows: spots.map((spot) => ({ station: spot.at.keys().next().value ?? null, name: sharedWords(graph, spot.at), cells: [countWords(spot.visits)] })),
    lists: [],
  }
}

/* --------------------------------------------------------------- the entries */

const NOTHING: { stations: readonly StationId[]; links: readonly LinkId[] } = { stations: [], links: [] }

export const LOOKS: Readonly<Record<Look, LookInfo>> = {
  all: {
    id: 'all',
    name: 'Everything',
    overlay: 'time',
    empty: { title: 'No work entered the factory in this run.', hint: 'Nothing starts work in this scenario.' },
    keepsRow: () => true,
    keepsWork: () => true,
    lights: () => null,
    callouts: () => [],
    table: summaryTable,
  },

  memory: {
    id: 'memory',
    name: 'Memory and context',
    overlay: 'memory',
    empty: {
      title: 'No memory or context was read or written.',
      hint: 'Every visit to a store shows here (a shape of the Context family, a session, secrets or a checkpoint), and so does a call that carries a context read or a memory write.',
    },
    keepsRow(row, ctx) {
      if (row.type === 'work' || row.type === 'uses') return false
      if (MEMORY_KINDS.has(row.kind)) return true
      return row.station !== null && isStore(ctx.graph.stations.get(row.station))
    },
    keepsWork: (work) => work.has.memory,
    // The stores the work came to, who read and wrote them, and the connectors between: what the lens lights, for
    // the work in hand. Where the work came to no store there is nothing of the look's to light, and nothing steps
    // back for it (as for a lens that finds nothing in the drawing): the path of the work in hand stays lit.
    lights(ctx) {
      const record = recordOf(ctx.run, ctx.graph)
      const stations = new Set<StationId>()
      const links = new Set<LinkId>()
      for (const visit of visitsInHand(ctx, record)) {
        if (!atStore(ctx.graph, visit)) continue
        stations.add(visit.station)
        if (!visit.call) continue
        if (visit.caller >= 0) stations.add(record.visits[visit.caller].station)
        if (visit.left) for (const link of visit.left) links.add(link)
      }
      return stations.size === 0 ? null : { stations: [...stations], links: [...links] }
    },
    callouts(ctx) {
      const record = recordOf(ctx.run, ctx.graph)
      return [...storesOf(ctx.graph, visitsInHand(ctx, record), ctx.until, false).values()]
        .sort((a, b) => b.reads + b.writes - (a.reads + a.writes) || b.passed - a.passed)
        .filter((store) => onStage(ctx, store.stations[0]))
        .slice(0, LOOK_CALLOUTS)
        .map((store) => ({ station: store.stations[0], title: labelOf(ctx.graph, store.stations[0]), lines: [storeLine(store)], tone: 'plain' as const }))
    },
    table: memoryTable,
  },

  people: {
    id: 'people',
    name: 'People',
    overlay: 'people',
    empty: {
      title: 'No one was asked and no person did any of the work.',
      hint: 'A call that carries an approval request, a question or a message shows here, and so does every visit a person works.',
    },
    keepsRow(row, ctx) {
      if (row.type === 'work' || row.type === 'uses') return false
      if (row.by === 'person' || isPeopleKind(row.kind)) return true
      if (row.station === null) return false
      // The waits in front of them: at their own door, or at the waiting place that keeps work for them.
      const station = ctx.graph.stations.get(row.station)
      if (!station) return false
      return station.by === 'person' ? station.role === 'work' : station.role === 'wait' && personBehind(ctx.graph, row.station) !== null
    },
    keepsWork: (work) => work.has.person,
    lights(ctx) {
      const record = recordOf(ctx.run, ctx.graph)
      const read = peopleOf(record, ctx.graph, visitsInHand(ctx, record), Infinity)
      return { stations: [...read.stations], links: [...read.links] }
    },
    callouts(ctx) {
      const record = recordOf(ctx.run, ctx.graph)
      return countPeople(peopleOf(record, ctx.graph, visitsInHand(ctx, record), ctx.until))
        .filter((count) => onStage(ctx, count.person))
        .slice(0, LOOK_CALLOUTS)
        .map((count) => ({ station: count.person, title: labelOf(ctx.graph, count.person), lines: personLines(count), tone: count.waiting > 0 ? ('warn' as const) : ('plain' as const) }))
    },
    table: peopleTable,
  },

  // The id is the first wave's: `?look=blind` and what a browser remembers go on working.
  blind: {
    id: 'blind',
    name: RECORD_LOOK,
    overlay: 'record',
    empty: {
      title: 'This factory has nowhere to record what it does: it has no shape for traces, an audit log, monitoring, a session, an agent console or a budget.',
      hint: 'Add Traces, an Audit log or Monitoring, and draw a connector to it from each shape whose work it records.',
    },
    // Every visit, whether its shape leaves a record or not; with nowhere to record anything there is nothing to compare.
    keepsRow: (_row, ctx) => hasRecordKeeper(ctx.graph),
    keepsWork: () => true,
    lights(ctx) {
      const { graph } = ctx
      if (!hasRecordKeeper(graph)) return NOTHING
      const stations: StationId[] = []
      // What the lens lights: the shapes that leave a record and the records themselves.
      if (caseInHand(ctx) === null) {
        for (const id of graph.stations.keys()) if (leavesRecord(graph, id)) stations.push(id)
      } else {
        const seen = new Set<StationId>()
        for (const visit of visitsInHand(ctx, recordOf(ctx.run, graph))) {
          if (seen.has(visit.station)) continue
          seen.add(visit.station)
          if (leavesRecord(graph, visit.station)) stations.push(visit.station)
        }
      }
      return { stations, links: NOTHING.links }
    },
    callouts(ctx) {
      const { graph } = ctx
      if (!hasRecordKeeper(graph)) return []
      const passed = new Map<StationId, number>()
      for (const visit of visitsInHand(ctx, recordOf(ctx.run, graph))) {
        if (visit.start > ctx.until) continue
        passed.set(visit.station, (passed.get(visit.station) ?? 0) + 1)
      }
      return [...passed]
        .filter(([id]) => graph.stations.get(id)?.role !== 'none' && graph.stations.has(id) && !leavesRecord(graph, id) && onStage(ctx, id))
        .sort((a, b) => b[1] - a[1])
        .slice(0, LOOK_CALLOUTS)
        .map(([id]) => ({ station: id, title: labelOf(graph, id), lines: ['Nothing records what happens here'], tone: 'warn' as const }))
    },
    table: blindTable,
  },

  // Hand-offs between teams: read from the run by the teams' own folder, which is handed what it needs of this file.
  between: { id: 'between', ...betweenLook({ inHand: caseInHand, onStage, nameOfWork: saidName, callouts: LOOK_CALLOUTS }) },
}

/** The order Shift+Y goes round, and the order the menus list them in. */
export const LOOK_ORDER: readonly Look[] = ['all', 'memory', 'people', 'blind', 'between']
