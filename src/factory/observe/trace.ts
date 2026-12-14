import type { Doer, FactoryRun, ID, LinkId, RunItem, RunSpan, Seconds, StationId, WorkKindId } from '../../model/types'
import { recordEnd } from '../engine/measures'
import { spanName } from '../engine/names'
import { saysNo } from '../engine/problems'
import type { CaseSummary, FactoryGraph, RunReader } from '../engine/types'

/**
 * The rows of one piece of work (docs/design/ai-factory-observe.md, 6.4 "The rows of one piece of work"): the
 * spans a piece of work left behind, turned into the rows a person reads in the Trace dock. Pure: no React, no
 * stores, no DOM.
 *
 * What the rules V1 to V9 come to on the record the engine writes, where 6.4 leaves it open:
 * - A shape with a diagram inside leaves one work span at itself for each stay: that span, with the wait and
 *   the hold before it, is the row of the stay (`type: 'inside'`, an id that begins with 'd').
 * - A shape the work moved to and left again without a span there (a waiting place that passed it on at once)
 *   is a visit of no time, ended `done`.
 * - A visit that only waited and is over says how it ended all the same (as the
 *   specification's 11.2 draws it): an ask that stood at a waiting place as the answer it got, a timer or any
 *   other wait as `done`; a visit at which its work became part of other work has no outcome and is `joined`.
 *   Only a visit that is under way where the record ends has neither.
 * - Work that enters at a source leaves a work span that says nothing of how it ended: its row reads `entered`.
 * - A call that carries a trace is no row: its spans, cost and tokens are its caller's, which is `recorded`.
 * - Calls fold by the shape and the kind of work they carry, so a memory write stays apart from the reads.
 * - The piece of work's own row has no spans; its `segments` are the main line of the item that entered. Where
 *   that item became part of another (a batch, a join), the row goes on with that one's main line from then on
 *   and ends where it ended: the rows under it are still only the piece of work's own.
 * - A copy made at a split goes on with the laps of the work it is a copy of (core 11, row 14), also at a
 *   shape it came to and left no span at.
 * - The piece of work's own row is titled as the engine's list of all work names it (`reader.cases()`, the
 *   specification's 4.2), so the list, the trace and a sentence call a piece of work one thing.
 * - A row whose shape the drawing has lost since the run was made is titled by what the shape was called then
 *   (`run.names`, 3.1), and by `GONE_TITLE` when the run does not say.
 *
 * Rows are for reading: nothing here expects them to be changed, and every row with nothing under it shares one
 * empty list of children that cannot be.
 */

export interface TraceRow {
  /** 'c12' the piece of work; 'v40:n7:2' a visit (item, shape, lap); 'd40:n7:1' a stay inside a shape; 'u311' a unit in use; 'f…' a fold; 'x57' a step that is not on the drawing. */
  id: string
  type: 'work' | 'visit' | 'inside' | 'uses' | 'fold' | 'offDrawing'
  parent: string | null
  children: string[]
  depth: number
  case: number
  item: number
  /** Null for the piece of work and for a step that is not on the drawing. */
  station: StationId | null
  /** The connector it came by. For a unit in use: the `uses` connector it is held through. */
  cameBy: LinkId | null
  lap: number
  part?: [number, number]
  call: boolean
  kind: WorkKindId
  by?: Doer
  /** The shape's label; for the piece of work, its name. */
  title: string
  /** spanName(), or a recorded step's own name. */
  name: string
  start: Seconds
  end: Seconds
  segments: Array<{ kind: 'wait' | 'hold' | 'work' | 'out'; start: Seconds; end: Seconds; reason?: RunSpan['reason'] }>
  waited: Seconds
  held: Seconds
  /** The time of its work spans: `work` and `out` segments together. */
  worked: Seconds
  /**
   * How it ended; absent for a fold. A visit that is over always says how: by its outcome, or by `joined`. Only a
   * visit that is under way where the record ends has neither. For the piece of work: its fate, absent while it
   * is open.
   */
  outcome?: string
  /**
   * True for the visit at which its work became part of other work (a batch, the other parts of a split). Such a
   * visit has no outcome of its own: it is said as "joined the others" (`JOINED` of say.ts).
   */
  joined?: true
  /** On a fold: how many calls it stands for. */
  count?: number
  /** On a fold: how many of them ended in each way. Calls that did not end are in none. */
  outcomes?: Record<string, number>
  cost: number
  tokens: number
  costAll: number
  tokensAll: number
  step?: ID
  recorded: boolean
  spans: number[]
}

export interface Trace {
  root: string
  rows: ReadonlyMap<string, TraceRow>
}

/** What a row is called when its shape is not in the drawing any more, and the run does not say what it was called. */
export const GONE_TITLE = 'A shape that is no longer in the drawing'

/** What a shape the graph has lost is called: its name when the run was made (`run.names`), else `GONE_TITLE`. */
function goneTitle(run: FactoryRun, station: StationId): string {
  const names: Record<string, string> | undefined = run.names
  const was = names ? names[station] : undefined
  return (typeof was === 'string' && was.trim()) || GONE_TITLE
}

/** The pieces of work of a reader's list by their id: made once for a list, which the reader keeps while its record stands. */
const casesById = new WeakMap<readonly CaseSummary[], Map<number, CaseSummary>>()

/** One piece of work as the engine's list of all work has it (4.2); undefined for a reader without the list, or without that piece of work. */
function caseOfReader(reader: RunReader, caseId: number): CaseSummary | undefined {
  if (typeof reader.cases !== 'function') return undefined
  const list = reader.cases()
  let byId = casesById.get(list)
  if (!byId) {
    byId = new Map()
    for (const one of list) byId.set(one.case, one)
    casesById.set(list, byId)
  }
  return byId.get(caseId)
}

/** The kind of work a call carries when it writes to the factory's own traces (V6). */
const TRACE_KIND: WorkKindId = 'trace'
/** So many calls to one shape under one row are one row (V6). */
const FOLD_FROM = 3
/** A visit with calls is open to begin with when the whole trace has no more rows than this. */
const OPEN_UP_TO = 40
const EPSILON = 1e-9

type Segment = TraceRow['segments'][number]

/** What a trace knows beside its rows: what was folded away and what stands for it, and answers it remembers. */
interface Hidden {
  /** The id of a row that is not listed, to the id of the row that stands for it: a folded call to its fold, a call that carries a trace to the visit that made it. */
  alias: Map<string, string>
  /** The folded rows, as they were before they were folded. */
  members: Map<string, TraceRow>
  /** The rows each fold stands for, in order. */
  folds: Map<string, string[]>
  /** A row that hangs under a fold: the folded row it was under. */
  under: Map<string, string>
  /** For each row asked about: which of the rows under it at one shape on one lap each is (V9), for those that are not the first. */
  ranks: Map<TraceRow, Map<TraceRow, number>>
  /** For each row asked about that has folds under it: the rows under it as they were before folding. */
  flat: Map<TraceRow, TraceRow[]>
  /** The row of the piece of work, and the rows under each row that has any, as rows: so that listing a trace never looks a row up by its id. */
  root: TraceRow | null
  kids: Map<TraceRow, TraceRow[]>
  /** For each row asked about: the latest end among the rows under it, up to each. */
  ends: Map<TraceRow, Float64Array>
  /** The rows that are still under way where the record ends: the row each item that has not ended is in, and the stays that row is part of. */
  open: Set<TraceRow>
  /** The asks at a waiting place whose outcome is the answer they got: what went wrong, when it did, is the row of the visit that answered. */
  answered: Set<TraceRow>
}

const hiddenOf = new WeakMap<Trace, Hidden>()

function hidden(trace: Trace): Hidden {
  let known = hiddenOf.get(trace)
  if (!known) {
    known = { alias: new Map(), members: new Map(), folds: new Map(), under: new Map(), ranks: new Map(), flat: new Map(), root: null, kids: new Map(), ends: new Map(), open: new Set(), answered: new Set() }
    hiddenOf.set(trace, known)
  }
  return known
}

/** The rows under a row, in order. */
function rowsUnder(trace: Trace, known: Hidden, row: TraceRow): TraceRow[] {
  if (row.children.length === 0) return NO_KIDS
  let kids = known.kids.get(row)
  if (!kids) {
    // A trace that was not made here: by the ids.
    kids = []
    for (const id of row.children) {
      const kid = trace.rows.get(id)
      if (kid) kids.push(kid)
    }
    known.kids.set(row, kids)
  }
  return kids
}

const NO_KIDS: TraceRow[] = []

/** A trace of more rows than this has no index of its ids until the map is read through: a million ids take longer to index than their rows took to make. */
const INDEX_AT_ONCE = 50_000

/**
 * The rows of a trace by id, in the order they are listed when all are open. A map like any other; for a very
 * long trace (a piece of work that went round a loop a hundred thousand times) the ids are not indexed while the
 * trace is made. A row is then found from what its id says (`find`), and the index is made only when the map is
 * read through or changed.
 */
class RowMap extends Map<string, TraceRow> {
  private waiting: TraceRow[] | null
  private readonly find: ((id: string) => TraceRow | undefined) | null

  constructor(rows: TraceRow[], find?: (id: string) => TraceRow | undefined) {
    super()
    this.waiting = rows.length > INDEX_AT_ONCE ? rows : null
    this.find = find ?? null
    if (this.waiting === null) for (const row of rows) super.set(row.id, row)
  }

  private index(): void {
    const rows = this.waiting
    if (rows === null) return
    this.waiting = null
    for (const row of rows) super.set(row.id, row)
  }

  /** How many rows there are, known without the index. */
  count(): number {
    return this.waiting !== null ? this.waiting.length : super.size
  }

  override get(id: string): TraceRow | undefined {
    if (this.waiting !== null && this.find !== null) return this.find(id)
    this.index()
    return super.get(id)
  }

  override has(id: string): boolean {
    if (this.waiting !== null && this.find !== null) return this.find(id) !== undefined
    this.index()
    return super.has(id)
  }

  override set(id: string, row: TraceRow): this {
    this.index()
    return super.set(id, row)
  }

  override delete(id: string): boolean {
    this.index()
    return super.delete(id)
  }

  override clear(): void {
    this.waiting = null
    super.clear()
  }

  override forEach(each: (row: TraceRow, id: string, map: Map<string, TraceRow>) => void, self?: unknown): void {
    this.index()
    super.forEach(each, self)
  }

  override keys(): MapIterator<string> {
    this.index()
    return super.keys()
  }

  override values(): MapIterator<TraceRow> {
    this.index()
    return super.values()
  }

  override entries(): MapIterator<[string, TraceRow]> {
    this.index()
    return super.entries()
  }

  override [Symbol.iterator](): MapIterator<[string, TraceRow]> {
    this.index()
    return super[Symbol.iterator]()
  }
}

// `size` is an accessor of Map itself: it answers from the list while the index is not made.
Object.defineProperty(RowMap.prototype, 'size', {
  configurable: true,
  get(this: RowMap): number {
    return this.count()
  },
})

/* ------------------------------------------------------------------ ids */

/** The id of the row of a piece of work: 'c12'. */
export function workRowId(caseId: number): string {
  return `c${caseId}`
}

/**
 * The id of the row a span belongs to before folding: 'v40:n7:2' a visit; 'd40:n7:1' a stay inside a shape (the
 * stay's number is the lap of the doorway's span); 'u311' a unit in use; null for a move. `findRow` takes it
 * to the row, or to the row that stands for it.
 */
export function rowIdOf(span: RunSpan, graph: FactoryGraph): string | null {
  if (span.kind === 'move') return null
  if (span.via !== undefined) return `u${span.id}`
  return `${graph.stations.get(span.at)?.inner !== undefined ? 'd' : 'v'}${span.item}:${span.at}:${span.lap ?? 1}`
}

/* ------------------------------------------------- the number of a piece of work */

interface Entered {
  read: number
  count: number
  numbers: Map<number, number>
}

const enteredOf = new WeakMap<FactoryRun, Entered>()

/** The number of a piece of work in the order of entering: 1 the first; 0 when the record has no such piece of work. */
function numberOf(run: FactoryRun, caseId: number): number {
  let entered = enteredOf.get(run)
  if (!entered || entered.read > run.items.length) {
    entered = { read: 0, count: 0, numbers: new Map() }
    enteredOf.set(run, entered)
  }
  const items = run.items
  for (; entered.read < items.length; entered.read++) {
    const item = items[entered.read]
    if (item.parent === null) entered.numbers.set(item.id, ++entered.count)
  }
  return entered.numbers.get(caseId) ?? 0
}

/* ------------------------------------------------------------- the rows */

/** What is known of one item at one shape while its spans are read. */
interface Spot {
  /** Its latest row there: -1 before the first. */
  row: number
  /** The highest lap any of its rows there has: 0 before the first. */
  top: number
  /** Its rows there by lap, kept from the first time a lap comes that is not after all the others: null in a record whose laps are in order. */
  laps: Map<number, number> | null
  /** What the ids of its rows there begin with: 'v40:n7:', or 'd40:n7:' at a shape with a diagram inside. */
  prefix: string
  title: string
  /** The shape this shape is inside: null in the main diagram. */
  outer: StationId | null
  by: Doer | undefined
  source: boolean
}

/** What is known of one item while its spans are read. */
interface ItemState {
  item: RunItem | undefined
  call: boolean
  /** Its rows, in the order they were made. */
  rows: number[]
  /** The row its last span at a shape went to: -1 before the first. */
  row: number
  /** What is known of it at each shape it has been at. */
  at: Map<StationId, Spot>
  /** The last move that brought it to a shape and that no visit has taken yet (V1): forward, or against the arrow for work that is no call. */
  cameBy: LinkId | null
  /** Such a move whose shape it has left no span at yet: where it led, when, and where the move is in the record. Null when there is none. */
  arrivedAt: StationId | null
  arrivedTime: Seconds
  arrivedOrder: number
  /** Units it took that belong to its next row (V2). */
  waiting: number[] | null
  /** Its rows at shapes inside a shape that were written before the stay they are part of (V4), by that shape: null when there are none. */
  early: Map<StationId, number[]> | null
  /** Where its first span is among the spans of the piece of work. */
  first: number
  /** For a call: the row its caller's item was at when it set out; -1 none. */
  hint: number
  /** The row its caller's visit is, once worked out: -2 before. */
  caller: number
  /** For a call that carries a trace, and what it called in turn: the row that takes its spans; -1 for any other. */
  owner: number
}

interface Unit {
  span: RunSpan
  order: number
  /** The row its item was at before the unit was taken, and the first row its item made after: -1 none. */
  before: number
  after: number
}

/** Where the parts of a split became one again: at which shape (null when the part that was taken in left no row) and when. */
interface Join {
  station: StationId | null
  time: Seconds
}

/** One split's mark on one item: the part it is, from which of the item's rows, and until which join (null: to its last row). */
interface Marking {
  part: [number, number]
  from: number
  join: Join | null
}

/** The rows under a row that has none. Shared by every such row, so it cannot be changed. */
const NO_ROWS: string[] = Object.freeze([]) as unknown as string[]

/** What `spanName` reads of a span at a shape, beside the shape: its kind and why it was held, who did it, whether its item is a call. */
const REASON_CODES: Record<string, number> = { answer: 1, machine: 2, hours: 3, parts: 4, batch: 5, budget: 6, crash: 7, timer: 8 }
const DOER_CODES: Record<string, number> = { agent: 1, code: 2, person: 3, system: 4 }

/** A row has had a work span; a row is at a shape where work starts. */
const WORKED = 1
const AT_SOURCE = 2

/** The rows of one piece of work. `fold` (on unless it is false): three or more calls to one shape are one row (V6). */
export function traceOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number, opts?: { fold?: boolean }): Trace {
  const record = reader.caseOf(caseId)
  const spans = record.spans
  const itemOf = new Map<number, RunItem>()
  for (const item of record.items) itemOf.set(item.id, item)
  const lead = itemOf.get(caseId)

  /*
   * The rows while they are made, by number, in the order they came to be. Row 0 is the piece of work. What the
   * passes below ask of every row is kept beside the rows, in lists of its own, so that a pass over a long trace
   * does not have to open every row.
   */
  const rows: TraceRow[] = []
  const ids: string[] = []
  const begins: number[] = []
  /** Where each row's first span is among the spans of the piece of work: the order of rows that begin together. */
  const order: number[] = []
  /** The row each row is under before folding: -1 until it is known. */
  const under: number[] = []
  /** For a row at a shape inside a shape: the stay it is part of; -1 none. */
  const stay: number[] = []
  const flags: number[] = []

  const place = (row: TraceRow, at: number, beneath: number, inside: number, flag: number): number => {
    rows.push(row)
    ids.push(row.id)
    begins.push(row.start)
    order.push(at)
    under.push(beneath)
    stay.push(inside)
    flags.push(flag)
    return rows.length - 1
  }

  const kindAt = (item: RunItem | undefined, time: Seconds): WorkKindId => {
    if (!item || item.kinds.length === 0) return 'task'
    const kinds = item.kinds
    let kind = kinds[0][1]
    for (let k = 1; k < kinds.length && kinds[k][0] <= time; k++) kind = kinds[k][1]
    return kind
  }

  /** `spanName` of a span at a shape, remembered by everything it depends on. */
  const names = new Map<StationId, Array<string | undefined>>()
  const nameOf = (span: RunSpan, call: boolean): string => {
    const what = span.kind === 'work' ? 0 : span.kind === 'wait' ? 1 : 2 + (span.reason === undefined ? 0 : (REASON_CODES[span.reason] ?? 0))
    const code = (what * 5 + (span.by === undefined ? 0 : (DOER_CODES[span.by] ?? 0))) * 2 + (call ? 1 : 0)
    let list = names.get(span.at)
    if (!list) {
      list = []
      names.set(span.at, list)
    }
    let name = list[code]
    if (name === undefined) {
      name = spanName(span, run, graph)
      list[code] = name
    }
    return name
  }

  const start = lead ? lead.born : 0
  place(
    {
      id: workRowId(caseId),
      type: 'work',
      parent: null,
      children: NO_ROWS,
      depth: 0,
      case: caseId,
      item: caseId,
      station: null,
      cameBy: null,
      lap: 1,
      call: false,
      kind: 'task',
      title: '',
      name: '',
      start,
      end: start,
      segments: [],
      waited: 0,
      held: 0,
      worked: 0,
      cost: 0,
      tokens: 0,
      costAll: 0,
      tokensAll: 0,
      recorded: false,
      spans: [],
    },
    -1,
    -1,
    -1,
    0,
  )

  /* ---- V1, V3: the visits and the stays, from the spans in the order of the record ---- */

  const states = new Map<number, ItemState>()
  const units: Unit[] = []
  /**
   * Ids that are no row's own, each with the row that answers to it: what the spans of a call that carries a
   * trace would have had, and a visit that left no span under the lap its item's own visits alone would give it.
   */
  const taken: Array<[string, number]> = []
  let callRows = 0

  const begin = (id: number, at: number): ItemState => {
    const item = itemOf.get(id)
    const state: ItemState = { item, call: item?.call === true, rows: [], row: -1, at: new Map(), cameBy: null, arrivedAt: null, arrivedTime: 0, arrivedOrder: 0, waiting: null, early: null, first: at, hint: -1, caller: -2, owner: -1 }
    const parent = item && item.parent !== null ? states.get(item.parent) : undefined
    if (item && parent) {
      if (parent.owner >= 0) state.owner = parent.owner
      else if (item.call) {
        state.hint = parent.row
        if (parent.row >= 0 && item.kinds.length > 0 && item.kinds[0][1] === TRACE_KIND) state.owner = parent.row
      }
    }
    states.set(id, state)
    return state
  }

  const spotOf = (state: ItemState, itemId: number, station: StationId): Spot => {
    let spot = state.at.get(station)
    if (!spot) {
      const known = graph.stations.get(station)
      const slash = station.lastIndexOf('/')
      spot = {
        row: -1,
        top: 0,
        laps: null,
        prefix: `${known?.inner !== undefined ? 'd' : 'v'}${itemId}:${station}:`,
        title: known ? known.label.trim() || known.concept || known.nodeId : goneTitle(run, station),
        outer: slash < 0 ? null : station.slice(0, slash),
        by: known?.by,
        source: known?.role === 'source',
      }
      state.at.set(station, spot)
    }
    return spot
  }

  /** The stay an item is in when it is at a shape inside `outer`: its own, or that of the item it was copied from. */
  const stayOf = (state: ItemState, outer: StationId): number => {
    let one: ItemState | undefined = state
    for (let hops = 0; one && hops < 64; hops++) {
      const spot = one.at.get(outer)
      if (spot && spot.row >= 0) return spot.row
      one = one.item && one.item.parent !== null ? states.get(one.item.parent) : undefined
    }
    return -1
  }

  /** What a span adds to its row. `fresh`: the row was made with it, and has it in its lists already. */
  const add = (at: number, span: RunSpan, fresh: boolean): void => {
    const row = rows[at]
    if (!fresh) {
      const kind = span.kind === 'work' ? 'work' : span.kind === 'hold' ? 'hold' : 'wait'
      row.spans.push(span.id)
      row.segments.push(span.reason === undefined ? { kind, start: span.start, end: span.end } : { kind, start: span.start, end: span.end, reason: span.reason })
      if (span.start < row.start) {
        row.start = span.start
        begins[at] = span.start
      }
    }
    if (span.end > row.end) row.end = span.end
    if (span.cost) row.cost += span.cost
    if (span.tokens) row.tokens += span.tokens
    if (row.step === undefined && span.step !== undefined) row.step = span.step
    const flag = flags[at]
    if (span.kind === 'work') {
      if (span.by !== undefined) row.by = span.by
      // V1: it ended as its last work span did. Work that only entered at a source has no outcome in the record.
      if (span.outcome !== undefined) row.outcome = span.outcome
      else if ((flag & AT_SOURCE) !== 0 && span.end === span.start) row.outcome = 'entered'
      else if (row.outcome !== undefined) delete row.outcome
      if ((flag & WORKED) === 0) {
        flags[at] = flag | WORKED
        if (!fresh) row.name = nameOf(span, row.call)
      }
    } else if (span.outcome !== undefined && (flag & WORKED) === 0) {
      // V1: or as its wait did, when no work began.
      row.outcome = span.outcome
    }
  }

  /**
   * A new row for an item at a shape. `span`: the span it is made with; null for a visit that left none.
   * `entering`: the item has just moved to the shape this one is inside and has left no span there yet, so the
   * move is the stay's and not this visit's.
   */
  const visit = (state: ItemState, itemId: number, spot: Spot, station: StationId, lap: number, time: Seconds, at: number, span: RunSpan | null, entering: boolean): number => {
    const inside = spot.outer === null || entering ? -1 : stayOf(state, spot.outer)
    const kind = span === null || span.kind === 'wait' ? 'wait' : span.kind === 'work' ? 'work' : 'hold'
    const segment: Segment = span !== null && span.reason !== undefined ? { kind, start: time, end: span.end, reason: span.reason } : { kind, start: time, end: span === null ? time : span.end }
    const id = spot.prefix + lap
    const row: TraceRow = {
      id,
      type: id.charCodeAt(0) === 100 ? 'inside' : 'visit',
      parent: null,
      children: NO_ROWS,
      depth: 0,
      case: caseId,
      item: itemId,
      station,
      cameBy: entering ? null : state.cameBy,
      lap,
      call: state.call,
      kind: kindAt(state.item, time),
      title: spot.title,
      name: '',
      start: time,
      end: time,
      segments: [segment],
      waited: 0,
      held: 0,
      worked: 0,
      cost: 0,
      tokens: 0,
      costAll: 0,
      tokensAll: 0,
      recorded: false,
      spans: span === null ? [] : [span.id],
    }
    if (spot.by !== undefined) row.by = spot.by
    // V4: a call's rows are placed when its caller's visit is known whole; anything else is under the stay it is in, or the piece of work.
    const made = place(row, at, state.call ? -1 : inside >= 0 ? inside : 0, inside, spot.source ? AT_SOURCE : 0)
    if (state.call) callRows++
    if (!entering) state.cameBy = null
    state.rows.push(made)
    spot.row = made
    if (lap > spot.top) spot.top = lap
    if (spot.laps !== null) spot.laps.set(lap, made)
    if (spot.outer !== null && inside < 0) {
      // V4: written before the stay it is part of. It waits for the stay's own row.
      if (state.early === null) state.early = new Map()
      const waiting = state.early.get(spot.outer)
      if (waiting) waiting.push(made)
      else state.early.set(spot.outer, [made])
    }
    if (state.early !== null) settle(state, station, made)
    if (state.waiting !== null) {
      for (const unit of state.waiting) units[unit].after = made
      state.waiting = null
    }
    return made
  }

  /** The work moved to a shape and left no span there: a visit of no time. `left`: it has gone on, or ended there. */
  const passed = (state: ItemState, itemId: number, left: boolean): void => {
    const to = state.arrivedAt
    if (to === null) return
    state.arrivedAt = null
    const time = state.arrivedTime
    const spot = spotOf(state, itemId, to)
    // R12: each arrival is a lap. A copy's first here goes on from the laps of the work it is a copy of.
    const own = spot.top
    const lap = (own > 0 ? own : lapsBefore(state, to)) + 1
    const made = visit(state, itemId, spot, to, lap, time, state.arrivedOrder + 0.5, null, false)
    rows[made].name = nameOf({ id: -1, item: itemId, case: caseId, kind: 'wait', at: to, start: time, end: time, lap }, state.call)
    if (left) rows[made].outcome = 'done'
    state.row = made
    // Whoever counts the lap from the item's own visits alone still finds this row by the id that gives.
    if (lap !== own + 1) taken.push([spot.prefix + (own + 1), made])
  }

  /** An earlier row of the item at that shape on that lap, when its laps there do not come in order: -1 when it has none. */
  const earlier = (state: ItemState, spot: Spot, station: StationId, lap: number): number => {
    let laps = spot.laps
    if (laps === null) {
      laps = new Map()
      for (const at of state.rows) if (rows[at].station === station && !laps.has(rows[at].lap)) laps.set(rows[at].lap, at)
      spot.laps = laps
    }
    return laps.get(lap) ?? -1
  }

  /**
   * Core 11, row 14: a copy made at a split goes on with the laps of the work it is a copy of. The highest
   * lap that work had at a shape when the copy was made: 0 when it had not been there, and for work that is no
   * copy. The engine counts so in the spans it writes; a visit that left no span has only this to go by.
   */
  const lapsBefore = (state: ItemState, station: StationId): number => {
    let one = state
    for (let hops = 0; hops < 64; hops++) {
      const item = one.item
      if (!item || item.call || item.parent === null) return 0
      const from = states.get(item.parent)
      if (!from) return 0
      const spot = from.at.get(station)
      if (spot !== undefined && spot.top > 0) {
        // Its rows there are in the order of its laps: the last of them that was in the record before the copy was.
        let low = 1
        let high = spot.top
        let found = 0
        while (low <= high) {
          const middle = (low + high) >> 1
          const at = spot.row >= 0 && rows[spot.row].lap === middle ? spot.row : earlier(from, spot, station, middle)
          if (at >= 0 && order[at] < one.first) {
            found = middle
            low = middle + 1
          } else high = middle - 1
        }
        if (found > 0) return found
      }
      one = from
    }
    return 0
  }

  /** V4: the rows of an item that were written before their stay at `station`, now that the stay's row is made. */
  const settle = (state: ItemState, station: StationId, made: number): void => {
    const waiting = state.early?.get(station)
    if (!waiting) return
    let left = 0
    for (const at of waiting) {
      if (rows[at].start >= rows[made].start - EPSILON) {
        stay[at] = made
        if (!state.call) under[at] = made
      } else waiting[left++] = at
    }
    if (left === 0) state.early?.delete(station)
    else waiting.length = left
  }

  let state: ItemState | null = null
  let stateOf = -1
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    if (state === null || span.item !== stateOf) {
      state = states.get(span.item) ?? begin(span.item, i)
      stateOf = span.item
    }
    if (state.owner >= 0) {
      // V6: a call that carries a trace is no row. What it left is the visit's that made it.
      if (span.kind === 'move') continue
      const owner = rows[state.owner]
      owner.spans.push(span.id)
      owner.recorded = true
      if (span.cost) owner.cost += span.cost
      if (span.tokens) owner.tokens += span.tokens
      taken.push([rowIdOf(span, graph) as string, state.owner])
      continue
    }
    if (span.kind === 'move') {
      if (state.arrivedAt !== null) passed(state, span.item, true)
      // V1: a call's moves back are its answer's. Work that is no call and moves against the arrow (a told hop
      // with `back`) is handed on like any other: it arrives where the connector starts.
      if (!span.back || !state.call) {
        state.cameBy = span.at
        const link = graph.links.get(span.at)
        if (link) {
          state.arrivedAt = span.back ? link.from : link.to
          state.arrivedTime = span.start
          state.arrivedOrder = i
        }
      }
      continue
    }
    if (span.via !== undefined) {
      units.push({ span, order: i, before: state.row, after: -1 })
      if (state.waiting === null) state.waiting = [units.length - 1]
      else state.waiting.push(units.length - 1)
      continue
    }
    const arrived = state.arrivedAt
    state.arrivedAt = null
    const lap = span.lap ?? 1
    let at = state.row
    if (at >= 0 && rows[at].station === span.at && rows[at].lap === lap) {
      add(at, span, false)
      continue
    }
    const spot = spotOf(state, span.item, span.at)
    const latest = spot.row
    if (latest >= 0 && rows[latest].lap === lap) at = latest
    // A lap that is not after every lap there so far: the row it has already, so that no two rows share an id.
    else at = lap <= spot.top ? earlier(state, spot, span.at, lap) : -1
    state.row = at
    if (at >= 0) {
      add(at, span, false)
      continue
    }
    at = visit(state, span.item, spot, span.at, lap, span.start, i, span, arrived !== null && arrived === spot.outer)
    state.row = at
    rows[at].name = nameOf(span, state.call)
    add(at, span, true)
  }
  // What moved to a shape and was not seen again: it ended there, or it is there now.
  for (const [id, one] of states) if (one.arrivedAt !== null) passed(one, id, one.item ? one.item.ended !== null : true)
  // V4: what was written before its stay and is not its own item's: the stay of the item it was copied from that holds its start.
  for (const one of states.values()) {
    if (one.early === null) continue
    for (const [outer, waiting] of one.early) {
      const found = stayOf(one, outer)
      if (found < 0) continue
      for (const at of waiting) {
        if (rows[found].start > rows[at].start + EPSILON || rows[at].start > rows[found].end + EPSILON) continue
        stay[at] = found
        if (!one.call) under[at] = found
      }
    }
    one.early = null
  }

  /*
   * ---- V1, as the lead ruled it (11.2 draws it): how a visit ended that only waited ----
   * A visit that is over says how it ended. One that left no outcome in the record only stood in line or was
   * held, or came and went in one moment. Where its work became part of other work there (a batch, the other
   * parts of a split) it has no outcome of its own and is `joined`. An ask that stood at a waiting place ended as
   * the answer it got. A timer or any other wait that is over is `done`. Only the visit an item is in where the
   * record ends is left with neither.
   */
  /** The asks whose outcome is the answer they got, by number. */
  const answered: number[] = []
  for (const one of states.values()) {
    const item = one.item
    const over = item === undefined || item.ended !== null
    for (const at of one.rows) {
      const row = rows[at]
      if (row.type !== 'visit' || (!over && at === one.row)) continue
      // What a span of its own says stands. A visit that left no span was `done` when it was made.
      if (row.outcome !== undefined && row.spans.length > 0) continue
      if (!one.call && item !== undefined && item.fate === 'merged' && item.ended !== null && at === one.row && row.end >= item.ended - EPSILON) {
        delete row.outcome
        row.joined = true
      } else if (one.call && item !== undefined && item.ended !== null && item.outcome && graph.stations.get(row.station as StationId)?.role === 'wait') {
        row.outcome = item.outcome
        answered.push(at)
      } else if (row.outcome === undefined) row.outcome = 'done'
    }
  }

  /* ---- V2: a unit in use is under the visit that held it ---- */

  for (const unit of units) {
    const span = unit.span
    const user = span.via === undefined ? undefined : (graph.links.get(span.via)?.fromInside ?? graph.links.get(span.via)?.from) // I19: the shape inside the connector comes out of, where it says one
    /** The visit at the shape that uses it which was open when the unit was taken; `whole`: and still open when it was given back. */
    const fits = (at: number, whole: boolean): boolean => {
      if (at < 0) return false
      const row = rows[at]
      if (user !== undefined && row.station !== user) return false
      if (row.start > span.start + EPSILON) return false
      return (whole ? span.end : span.start) <= row.end + EPSILON
    }
    const { before, after } = unit
    let beneath = 0
    if (fits(before, true) && span.start < rows[before].end - EPSILON) beneath = before
    else if (fits(after, true)) beneath = after
    else if (fits(before, true)) beneath = before
    else if (fits(after, false)) beneath = after
    else if (fits(before, false)) beneath = before
    const lender = graph.stations.get(span.at)
    const row: TraceRow = {
      id: rowIdOf(span, graph) as string,
      type: 'uses',
      parent: null,
      children: NO_ROWS,
      depth: 0,
      case: caseId,
      item: span.item,
      station: span.at,
      cameBy: span.via ?? null,
      lap: 1,
      call: false,
      kind: kindAt(states.get(span.item)?.item, span.start),
      title: lender ? lender.label.trim() || lender.concept || lender.nodeId : goneTitle(run, span.at),
      name: spanName(span, run, graph),
      start: span.start,
      end: span.end,
      segments: [{ kind: 'work', start: span.start, end: span.end }],
      waited: 0,
      held: 0,
      worked: 0,
      cost: span.cost ?? 0,
      tokens: span.tokens ?? 0,
      costAll: 0,
      tokensAll: 0,
      recorded: false,
      spans: [span.id],
    }
    if (lender?.by !== undefined) row.by = lender.by
    if (span.step !== undefined) row.step = span.step
    place(row, unit.order, beneath, -1, 0)
  }

  /* ---- V4: under what ---- */

  /** The visit that made a call: the row of the caller's item that was open when the call set out. */
  const callerOf = (one: ItemState): number => {
    if (one.caller !== -2) return one.caller
    const item = one.item
    let found = -1
    if (item && item.call && item.parent !== null) {
      const born = item.born
      const holds = (at: number): boolean => at >= 0 && rows[at].start <= born + EPSILON && born <= rows[at].end + EPSILON
      if (holds(one.hint)) found = one.hint
      else {
        // The record does not say it in its order: the last row of the caller's item to begin that held that moment.
        const theirs = states.get(item.parent)?.rows ?? []
        let low = 0
        let high = theirs.length - 1
        let last = -1
        while (low <= high) {
          const middle = (low + high) >> 1
          if (rows[theirs[middle]].start <= born + EPSILON) {
            last = middle
            low = middle + 1
          } else high = middle - 1
        }
        for (let k = last; k >= 0 && k > last - 8 && found < 0; k--) if (holds(theirs[k])) found = theirs[k]
        if (found < 0) found = one.hint
      }
    }
    one.caller = found
    return found
  }
  /** When each call of a row went out and came back, in pairs (V7). */
  const outs: Array<number[] | undefined> = []
  const runEnd = run.ended

  for (const one of states.values()) {
    const item = one.item
    if (!item || !item.call) continue
    // A call that carries a trace was out too; what it called in turn was out within it.
    const parent = item.parent === null ? undefined : states.get(item.parent)
    const caller = one.owner >= 0 ? (parent && parent.owner >= 0 ? -1 : one.owner) : callerOf(one)
    if (caller < 0) continue
    const list = outs[caller] ?? (outs[caller] = [])
    list.push(item.born, item.ended ?? Math.max(runEnd, item.born))
  }

  if (callRows > 0) {
    for (let at = 1; at < rows.length; at++) {
      if (under[at] >= 0) continue
      const row = rows[at]
      const one = states.get(row.item)
      const caller = one ? callerOf(one) : -1
      const outer = row.station === null ? null : (one?.at.get(row.station)?.outer ?? null)
      if (caller >= 0 && (outer === null || isInside(rows[caller].station, outer))) under[at] = caller
      else if (outer !== null && stay[at] >= 0) under[at] = stay[at]
      else under[at] = caller >= 0 ? caller : 0
    }
  }

  /* ---- V5: the parts of a split ---- */

  let splits: Map<string, RunItem[]> | null = null
  for (const item of record.items) {
    if (item.call || item.parent === null) continue
    if (splits === null) splits = new Map()
    const key = `${item.parent}:${item.born}`
    const copies = splits.get(key)
    if (copies) copies.push(item)
    else splits.set(key, [item])
  }
  if (splits !== null) {
    /** The rows of each item that was split, or is a copy, with what marks them: in the order the marks were asked for. */
    const marked = new Map<number[], Marking[]>()
    /**
     * Marks an item's visits as one part, from where the split is in the record until the parts are joined at
     * `join`. `split`: where the split is in the record; the parts that begin together are listed in their order.
     * The rows are marked once every split is known (`markParts`), so that a piece of work that splits on every
     * round of a loop does not have its rows read again for every split.
     */
    const mark = (id: number, part: [number, number], from: number, split: number, join: Join | null): void => {
      const one = states.get(id)
      if (!one || one.owner >= 0) return
      // An item's rows are in the order of the record: the first of them after the split.
      const list = one.rows
      let low = 0
      let high = list.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (order[list[middle]] <= from) low = middle + 1
        else high = middle
      }
      if (low >= list.length) return
      const at = list[low]
      if (join !== null && join.station === null && rows[at].start >= join.time - EPSILON) return
      if (split >= 0) order[at] = split + part[0] / (part[1] + 1)
      const marks = marked.get(list)
      if (marks) marks.push({ part, from: low, join })
      else marked.set(list, [{ part, from: low, join }])
    }
    for (const copies of splits.values()) {
      const original = copies[0].parent as number
      const members = new Set<number>([original])
      for (const copy of copies) members.add(copy.id)
      const parts = copies.length + 1
      // Where the parts became one again, and which of them went on from there.
      let joined: { into: number; station: StationId | null; time: Seconds } | null = null
      let from = Infinity
      for (const copy of copies) {
        const one = states.get(copy.id)
        if (one && one.first < from) from = one.first
        if (joined === null && copy.fate === 'merged' && copy.into !== null && members.has(copy.into)) {
          const last = one && one.rows.length > 0 ? rows[one.rows[one.rows.length - 1]].station : null
          joined = { into: copy.into, station: last, time: copy.ended ?? copy.born }
        }
      }
      const split = from === Infinity ? -1 : from
      mark(original, [1, parts], split, split, joined !== null && joined.into === original ? joined : null)
      copies.forEach((copy, k) => mark(copy.id, [k + 2, parts], -1, split, joined !== null && joined.into === copy.id ? joined : null))
    }
    for (const [list, marks] of marked) markParts(rows, list, marks)
  }

  /* ---- V7: the part of a visit's work during which one of its calls was out ---- */

  for (let at = 1; at < outs.length; at++) {
    const list = outs[at]
    if (list !== undefined) rows[at].segments = withOuts(rows[at].segments, list)
  }

  /* ---- the rows under each row, in order of start ---- */

  const kids: Array<number[] | undefined> = []
  /** The rows that have rows under them. */
  const parents: number[] = []
  for (let at = 1; at < under.length; at++) {
    if (under[at] < 0) under[at] = 0
    const beneath = under[at]
    const list = kids[beneath]
    if (list) list.push(at)
    else {
      kids[beneath] = [at]
      parents.push(beneath)
    }
  }
  const inOrder = (a: number, b: number): number => begins[a] - begins[b] || order[a] - order[b]
  const sortKids = (list: number[]): void => {
    for (let k = 1; k < list.length; k++) {
      if (inOrder(list[k - 1], list[k]) > 0) {
        list.sort(inOrder)
        return
      }
    }
  }
  for (const at of parents) sortKids(kids[at] as number[])

  /* ---- V6: three or more calls to one shape are one row ---- */

  /** The fold each folded row went into, and the folded row each row was under: by number. */
  const foldOf = new Map<number, number>()
  const wasUnder = new Map<number, number>()
  const membersOf = new Map<number, number[]>()
  if (opts?.fold !== false && callRows >= FOLD_FROM) {
    const todo: number[] = [0]
    while (todo.length > 0) {
      const at = todo.pop() as number
      const list = kids[at]
      if (!list) continue
      if (list.length >= FOLD_FROM) {
        let groups: Map<string, number[]> | null = null
        for (const kid of list) {
          const row = rows[kid]
          if (row.type !== 'visit' || !row.call) continue
          if (groups === null) groups = new Map()
          const key = `${row.station}\n${row.kind}`
          const group = groups.get(key)
          if (group) group.push(kid)
          else groups.set(key, [kid])
        }
        if (groups !== null) {
          let folded = false
          for (const group of groups.values()) {
            if (group.length < FOLD_FROM) continue
            folded = true
            const first = rows[group[0]]
            const fold: TraceRow = {
              id: `f${first.id}`,
              type: 'fold',
              parent: null,
              children: NO_ROWS,
              depth: 0,
              case: caseId,
              item: first.item,
              station: first.station,
              cameBy: first.cameBy,
              lap: 1,
              call: true,
              kind: first.kind,
              title: first.title,
              name: first.name,
              start: first.start,
              end: first.end,
              segments: [],
              waited: 0,
              held: 0,
              worked: 0,
              count: group.length,
              outcomes: {},
              cost: 0,
              tokens: 0,
              costAll: 0,
              tokensAll: 0,
              recorded: false,
              spans: [],
            }
            if (first.by !== undefined) fold.by = first.by
            if (first.step !== undefined) fold.step = first.step
            const outcomes = fold.outcomes as Record<string, number>
            const beneath: number[] = []
            const made = place(fold, order[group[0]], at, -1, 0)
            for (const kid of group) {
              const row = rows[kid]
              if (row.end > fold.end) fold.end = row.end
              for (const segment of row.segments) fold.segments.push(segment)
              for (const id of row.spans) fold.spans.push(id)
              fold.cost += row.cost
              fold.tokens += row.tokens
              if (row.recorded) fold.recorded = true
              if (row.outcome !== undefined) outcomes[row.outcome] = (outcomes[row.outcome] ?? 0) + 1
              foldOf.set(kid, made)
              for (const theirs of kids[kid] ?? []) {
                beneath.push(theirs)
                wasUnder.set(theirs, kid)
              }
            }
            membersOf.set(made, group)
            if (beneath.length > 0) {
              sortKids(beneath)
              kids[made] = beneath
              parents.push(made)
            }
          }
          if (folded) {
            // The fold stands where the first of its calls stood.
            const next: number[] = []
            for (const kid of list) {
              const fold = foldOf.get(kid)
              if (fold === undefined) next.push(kid)
              else if (membersOf.get(fold)?.[0] === kid) next.push(fold)
            }
            kids[at] = next
          }
        }
      }
      for (const kid of kids[at] as number[]) if (kids[kid]) todo.push(kid)
    }
  }

  /* ---- the tree, V8: ids, depths, numbers, and the rows in the order they are listed when all are open ---- */

  const root = rows[0]
  const listing: TraceRow[] = []
  const sequence: number[] = []
  /** The row each listed row hangs under in the tree as it is listed, by number; -2 for a row the walk has been at. */
  const over = new Int32Array(rows.length).fill(-1)
  const seen = new Uint8Array(rows.length)
  const allCost = new Float64Array(rows.length)
  const allTokens = new Float64Array(rows.length)
  const walk = (from: number): void => {
    const stack: number[] = [from]
    while (stack.length > 0) {
      const at = stack.pop() as number
      if (seen[at]) continue
      seen[at] = 1
      const row = rows[at]
      const above = over[at]
      if (above >= 0) {
        row.parent = ids[above]
        row.depth = rows[above].depth + 1
      }
      let waited = 0
      let held = 0
      let worked = 0
      for (const segment of row.segments) {
        const took = segment.end - segment.start
        if (segment.kind === 'wait') waited += took
        else if (segment.kind === 'hold') held += took
        else worked += took
      }
      row.waited = waited
      row.held = held
      row.worked = worked
      row.costAll = row.cost
      row.tokensAll = row.tokens
      allCost[at] = row.cost
      allTokens[at] = row.tokens
      sequence.push(at)
      listing.push(row)
      const list = kids[at]
      if (row.item === caseId && (row.type === 'visit' || row.type === 'inside')) {
        // The piece of work's main line: where the item that entered was, stretch by stretch. A stay is told by what happened inside it.
        const told = row.type === 'inside' && list !== undefined && list.some((kid) => rows[kid].item === caseId && rows[kid].type !== 'uses')
        for (const segment of row.segments) if (!told || segment.kind === 'wait' || segment.kind === 'hold') root.segments.push(segment)
      }
      if (!list) continue
      const children: string[] = []
      for (const kid of list) {
        if (seen[kid] || over[kid] >= 0) continue
        over[kid] = at
        children.push(ids[kid])
      }
      row.children = children
      for (let k = list.length - 1; k >= 0; k--) if (over[list[k]] === at) stack.push(list[k])
    }
  }
  walk(0)
  // A record whose items name each other in a circle: what the walk did not reach hangs under the piece of work.
  if (sequence.length + foldOf.size < rows.length) {
    for (let at = 1; at < rows.length; at++) {
      if (seen[at] || foldOf.has(at)) continue
      over[at] = 0
      if (kids[0]) kids[0].push(at)
      else {
        kids[0] = [at]
        parents.push(0)
      }
      walk(at)
    }
    // In order of start among the rows already there, and the rows listed again as they now stand.
    const top = kids[0] as number[]
    sortKids(top)
    root.children = []
    for (const kid of top) if (over[kid] === 0) root.children.push(ids[kid])
    listing.length = 0
    const stack: number[] = [0]
    while (stack.length > 0) {
      const at = stack.pop() as number
      listing.push(rows[at])
      const list = kids[at]
      if (list) for (let k = list.length - 1; k >= 0; k--) if (over[list[k]] === at) stack.push(list[k])
    }
  }
  for (let k = sequence.length - 1; k > 0; k--) {
    const at = sequence[k]
    const above = over[at]
    if (above < 0) continue
    allCost[above] += allCost[at]
    allTokens[above] += allTokens[at]
  }
  for (const at of parents) {
    if (!seen[at]) continue
    rows[at].costAll = allCost[at]
    rows[at].tokensAll = allTokens[at]
  }

  /* ---- the piece of work's own row ---- */

  let ended: RunItem | undefined = lead
  /** What it became part of, one after another (a batch, a join), each with the moment it did. */
  let carriers: Array<[RunItem, Seconds]> | null = null
  for (let hops = 0; ended && ended.fate === 'merged' && ended.into !== null && hops < 64; hops++) {
    const into: RunItem | undefined = run.items[ended.into]?.id === ended.into ? run.items[ended.into] : itemOf.get(ended.into)
    if (!into || into === ended) break
    if (carriers === null) carriers = []
    carriers.push([into, ended.ended ?? into.born])
    ended = into
  }
  if (ended && ended.fate !== 'open' && ended.fate !== 'merged') root.outcome = ended.fate
  let first = Infinity
  for (const kid of kids[0] ?? []) {
    if (over[kid] !== 0) continue
    const row = rows[kid]
    if (row.end > root.end) root.end = row.end
    if (row.start < first) first = row.start
  }
  if (carriers !== null && ended) {
    // 6.4: it ended as the item it became part of ended. Its own row goes on with where that item was from the
    // moment it joined it, and ends where that item did, or where the record does while that one is open.
    for (const [item, since] of carriers) {
      for (const segment of lineOf(item.case === caseId ? record : reader.caseOf(item.case), graph, item.id, runEnd)) {
        if (segment.end > since) root.segments.push(segment.start >= since ? segment : { ...segment, start: since })
      }
    }
    const until = ended.ended ?? recordEnd(run)
    if (until > root.end) root.end = until
  }
  if (!lead && first !== Infinity) root.start = first
  root.kind = lead && lead.kinds.length > 0 ? lead.kinds[lead.kinds.length - 1][1] : 'task'
  const kindName = (graph.kinds.get(root.kind) ?? graph.kinds.get('task'))?.name.trim() || 'task'
  // Its name is the one the list of all work gives it (4.2). A reader that has no such list, or not this piece of work: by the same rule, from the record.
  root.title = caseOfReader(reader, caseId)?.name.trim() || lead?.label?.trim() || `${kindName.charAt(0).toUpperCase()}${kindName.slice(1)} ${numberOf(run, caseId)}`
  root.name = root.title
  for (let k = 1; k < root.segments.length; k++) {
    if (root.segments[k - 1].start > root.segments[k].start) {
      root.segments.sort((a, b) => a.start - b.start)
      break
    }
  }
  for (const segment of root.segments) {
    const took = segment.end - segment.start
    if (segment.kind === 'wait') root.waited += took
    else if (segment.kind === 'hold') root.held += took
    else root.worked += took
  }

  /*
   * A very long trace finds a row by its id from what the id says (the item, the shape and the lap), so that the
   * first question about a row does not wait for an index of several hundred thousand ids.
   */
  let others: Map<string, TraceRow> | null = null
  const lookup = (id: string): TraceRow | undefined => {
    const first = id.charCodeAt(0)
    if (first === 118 || first === 100) {
      // 'v40:n7:2' and 'd40:n7:1'. A folded row is not in the list.
      const colon = id.indexOf(':')
      const last = id.lastIndexOf(':')
      if (last <= colon) return undefined
      const station = id.slice(colon + 1, last)
      const one = states.get(Number(id.slice(1, colon)))
      const spot = one?.at.get(station)
      if (!one || !spot) return undefined
      const at = earlier(one, spot, station, Number(id.slice(last + 1)))
      return at >= 0 && ids[at] === id && !foldOf.has(at) ? rows[at] : undefined
    }
    if (id === root.id) return root
    // Units in use and folds: by a list of their own, made at the first question about one.
    if (others === null) {
      others = new Map()
      for (const row of listing) if (row.type === 'uses' || row.type === 'fold') others.set(row.id, row)
    }
    return others.get(id)
  }
  const trace: Trace = { root: root.id, rows: new RowMap(listing, listing.length > INDEX_AT_ONCE ? lookup : undefined) }
  const known = hidden(trace)
  known.root = root
  for (const at of answered) known.answered.add(rows[at])
  for (const at of parents) {
    if (!seen[at]) continue
    const beneath: TraceRow[] = []
    for (const kid of kids[at] as number[]) if (over[kid] === at) beneath.push(rows[kid])
    known.kids.set(rows[at], beneath)
  }
  // What is under way where the record ends: where each item that has not ended is, with the stays it is in.
  for (const one of states.values()) {
    if (one.row <= 0 || !one.item || one.item.ended !== null) continue
    for (let at = one.row, hops = 0; at > 0 && hops < 64; at = stay[at], hops++) known.open.add(rows[foldOf.get(at) ?? at])
  }
  if (taken.length > 0 || foldOf.size > 0) {
    for (const [kid, fold] of foldOf) {
      // A folded row is kept as it was before folding: under what it was under, with what was under it.
      const member = rows[kid]
      member.parent = ids[under[kid]]
      member.children = (kids[kid] ?? []).map((theirs) => ids[theirs])
      member.depth = rows[fold].depth
      known.alias.set(member.id, ids[fold])
      known.members.set(member.id, member)
    }
    for (const [fold, group] of membersOf) known.folds.set(ids[fold], group.map((kid) => ids[kid]))
    for (const [kid, member] of wasUnder) known.under.set(ids[kid], ids[member])
    for (const [id, owner] of taken) known.alias.set(id, ids[owner])
  }
  return trace
}

/** True when a shape is somewhere inside another: 'a/b' and 'a/b/c' are inside 'a'. */
function isInside(station: StationId | null, outer: StationId): boolean {
  return station !== null && station.length > outer.length && station.charCodeAt(outer.length) === 47 && station.startsWith(outer)
}

/**
 * V5: marks the rows of one item (`list`, by number, in the order of the record) with the parts it was. Each mark
 * holds from its first row until its join; where two hold a row the one asked for later wins, as if each had been
 * painted over the last in turn. One pass over the rows whatever the number of splits.
 */
export function markParts(rows: TraceRow[], list: number[], marks: Marking[]): void {
  /** True when a mark is over before a row; `after`: once the row has been marked. */
  const over = (mark: Marking, row: TraceRow, after: boolean): boolean => {
    const join = mark.join
    if (join === null) return false
    if (join.station === null) return !after && row.start >= join.time - EPSILON
    return after && row.station === join.station && row.end >= join.time - EPSILON
  }
  let ordered = true
  for (let k = 1; k < marks.length && ordered; k++) ordered = marks[k - 1].from <= marks[k].from
  if (!ordered) {
    // A record whose splits are not in the order of time: each mark painted in turn.
    for (const mark of marks) {
      for (let k = mark.from; k < list.length; k++) {
        const row = rows[list[k]]
        if (over(mark, row, false)) break
        row.part = mark.part
        if (over(mark, row, true)) break
      }
    }
    return
  }
  /** The marks that hold the row in hand, in the order they were asked for: the last is the one that shows. */
  const open: Marking[] = []
  let next = 0
  for (let k = marks[0].from; k < list.length; k++) {
    for (; next < marks.length && marks[next].from <= k; next++) {
      // A mark with no join holds every row from here on: nothing asked for before it shows again.
      if (marks[next].join === null) open.length = 0
      open.push(marks[next])
    }
    if (open.length === 0) {
      if (next >= marks.length) return
      k = marks[next].from - 1
      continue
    }
    const row = rows[list[k]]
    for (let j = open.length - 1; j >= 0; j--) if (over(open[j], row, false)) open.splice(j, 1)
    if (open.length === 0) continue
    row.part = open[open.length - 1].part
    for (let j = open.length - 1; j >= 0; j--) if (over(open[j], row, true)) open.splice(j, 1)
  }
}

/**
 * Where one item was, stretch by stretch, as the own row of a piece of work tells its main line: what it left at
 * each shape, a stay inside a shape told by what happened inside it, and the part of its work during which one of
 * its calls was out set apart (V7). For the item a piece of work became part of, whose rows are another trace's.
 */
function lineOf(record: { items: readonly RunItem[]; spans: readonly RunSpan[] }, graph: FactoryGraph, id: number, runEnd: Seconds): Segment[] {
  const line: Segment[] = []
  /** Where the stretch of a shape with a diagram inside is in the list, until the item's next span says whether it went in; -1 none. */
  let door = -1
  let doorAt: StationId = ''
  for (const span of record.spans) {
    if (span.item !== id || span.via !== undefined) continue
    if (span.kind === 'move') {
      door = -1
      continue
    }
    if (door >= 0) {
      if (isInside(span.at, doorAt)) line.length = door
      door = -1
    }
    const kind = span.kind === 'work' ? 'work' : span.kind === 'hold' ? 'hold' : 'wait'
    if (kind === 'work' && graph.stations.get(span.at)?.inner !== undefined) {
      door = line.length
      doorAt = span.at
    }
    line.push(span.reason === undefined ? { kind, start: span.start, end: span.end } : { kind, start: span.start, end: span.end, reason: span.reason })
  }
  let outs: number[] | null = null
  for (const item of record.items) {
    if (!item.call || item.parent !== id) continue
    if (outs === null) outs = []
    outs.push(item.born, item.ended ?? Math.max(runEnd, item.born))
  }
  return outs === null ? line : withOuts(line, outs)
}

/** V7: the segments of a visit with the part of its work during which a call was out set apart. `outs`: when each call went out and came back, in pairs. */
function withOuts(segments: Segment[], outs: number[]): Segment[] {
  // In order, and one stretch where two calls were out together.
  const pairs: Array<[number, number]> = []
  for (let k = 0; k + 1 < outs.length; k += 2) if (outs[k + 1] > outs[k]) pairs.push([outs[k], outs[k + 1]])
  if (pairs.length === 0) return segments
  pairs.sort((a, b) => a[0] - b[0])
  const away: Array<[number, number]> = [pairs[0]]
  for (let k = 1; k < pairs.length; k++) {
    const last = away[away.length - 1]
    if (pairs[k][0] <= last[1]) last[1] = Math.max(last[1], pairs[k][1])
    else away.push(pairs[k])
  }
  const out: Segment[] = []
  let at = 0
  for (const segment of segments) {
    if (segment.kind !== 'work' || segment.end <= segment.start) {
      out.push(segment)
      continue
    }
    while (at < away.length && away[at][1] <= segment.start) at++
    let time = segment.start
    for (let k = at; k < away.length && away[k][0] < segment.end; k++) {
      const from = Math.max(away[k][0], time)
      const to = Math.min(away[k][1], segment.end)
      if (to <= from) continue
      if (from > time) out.push({ kind: 'work', start: time, end: from })
      out.push({ kind: 'out', start: from, end: to })
      time = to
    }
    if (time === segment.start) out.push(segment)
    else if (segment.end > time) out.push({ kind: 'work', start: time, end: segment.end })
  }
  return out
}

/* -------------------------------------------------------- reading a trace */

/**
 * The rows to list: those that are open, and of them those a look keeps, with the rows they are under. `open` is
 * asked only of rows that have rows under them. With `keeps`, a row is listed when it is kept or when a row
 * under it is, open or not: so a closed shape that holds what the look is about is still in the list.
 */
export function listRows(trace: Trace, open: (row: TraceRow) => boolean, keeps?: (row: TraceRow) => boolean): TraceRow[] {
  const known = hidden(trace)
  const root = rootOf(trace, known)
  if (!root) return []
  let brought: Set<TraceRow> | null = null
  if (keeps) {
    // Every row in listing order has its parent before it: from the last to the first, a kept row brings what it is under.
    brought = new Set()
    const all = inListingOrder(trace, known, root)
    const above = new Map<TraceRow, TraceRow>()
    for (const row of all) for (const kid of rowsUnder(trace, known, row)) above.set(kid, row)
    for (let k = all.length - 1; k >= 0; k--) {
      const row = all[k]
      if (!brought.has(row) && !keeps(row)) continue
      brought.add(row)
      const over = above.get(row)
      if (over) brought.add(over)
    }
    if (!brought.has(root)) return []
  }
  const out: TraceRow[] = []
  const stack: TraceRow[] = [root]
  while (stack.length > 0) {
    const row = stack.pop() as TraceRow
    out.push(row)
    if (row.children.length === 0 || !open(row)) continue
    const kids = rowsUnder(trace, known, row)
    for (let k = kids.length - 1; k >= 0; k--) if (brought === null || brought.has(kids[k])) stack.push(kids[k])
  }
  return out
}

/** The row of the piece of work itself. */
function rootOf(trace: Trace, known: Hidden): TraceRow | undefined {
  return known.root ?? trace.rows.get(trace.root)
}

/** Every row from the piece of work down, each after the row it is under. */
function inListingOrder(trace: Trace, known: Hidden, root: TraceRow): TraceRow[] {
  const most = trace.rows.size
  const out: TraceRow[] = []
  const stack: TraceRow[] = [root]
  while (stack.length > 0 && out.length <= most) {
    const row = stack.pop() as TraceRow
    out.push(row)
    const kids = rowsUnder(trace, known, row)
    for (let k = kids.length - 1; k >= 0; k--) stack.push(kids[k])
  }
  return out
}

/** True when a row holds a moment: for a fold, when one of the calls it stands for does. `still`: the moment is before the end of what holds it. */
function holdsMoment(row: TraceRow, time: Seconds): { still: boolean } | null {
  if (row.start > time || row.end < time) return null
  if (row.type !== 'fold') return { still: time < row.end }
  const segments = row.segments
  let low = 0
  let high = segments.length - 1
  let last = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (segments[middle].start <= time) {
      last = middle
      low = middle + 1
    } else high = middle - 1
  }
  let found: { still: boolean } | null = null
  for (let k = last; k >= 0 && k > last - 4; k--) {
    if (segments[k].end < time) continue
    if (time < segments[k].end) return { still: true }
    found = { still: false }
  }
  return found
}

/**
 * The deepest row that holds a moment: the visit the piece of work was in then, or the call that was out. Where
 * one row ends as another begins, the one that goes on; a call that has just come back is over, and the answer
 * is the visit that made it. A unit in use is never the answer: it is not where the work is. At the moment the
 * piece of work entered, and from the moment it ended, nothing is under way: the answer is its own row. A piece
 * of work that has not ended is still somewhere at the last moment of its record: the answer is then the row it
 * is in, though that row's time ends there too. Null before it entered.
 *
 * `itself`: where the piece of work is split, the row the piece itself is in (the item that entered the
 * factory, and a call made from the row it is in) comes before the row of a copy that began later, so that
 * whoever names where the piece itself stands says what is done to that same part. A copy's row is the answer
 * only where the piece itself is in none.
 */
export function rowAt(trace: Trace, time: Seconds, opts: { itself?: boolean } = {}): TraceRow | null {
  const known = hidden(trace)
  const root = rootOf(trace, known)
  if (!root || !(time >= root.start)) return null
  if (time <= root.start) return root
  /** The last moment of a piece of work that is still open: the rows that are under way there hold it. */
  let last = false
  if (time >= root.end) {
    if (root.outcome !== undefined) return root
    time = root.end
    last = true
  }
  const most = trace.rows.size
  let row = root
  for (let depth = 0; depth <= most; depth++) {
    const kids = rowsUnder(trace, known, row)
    if (kids.length === 0) break
    // The last row under it that had begun by then.
    let low = 0
    let high = kids.length - 1
    let begun = -1
    while (low <= high) {
      const middle = (low + high) >> 1
      if (kids[middle].start <= time) {
        begun = middle
        low = middle + 1
      } else high = middle - 1
    }
    if (begun < 0) break
    let ends = known.ends.get(row)
    if (!ends || ends.length !== kids.length) {
      ends = new Float64Array(kids.length)
      let latest = -Infinity
      for (let k = 0; k < kids.length; k++) {
        if (kids[k].end > latest) latest = kids[k].end
        ends[k] = latest
      }
      known.ends.set(row, ends)
    }
    // The last to begin that goes on past that moment; else one that began and ended at it. A row that only ends there is over.
    let going: TraceRow | null = null
    /** With `itself` asked: the last row of a copy that goes on past that moment, for where the piece itself is in none. */
    let ofACopy: TraceRow | null = null
    let instant: TraceRow | null = null
    for (let k = begun; k >= 0 && ends[k] >= time && going === null; k--) {
      const kid = kids[k]
      if (kid.type === 'uses') continue
      const holds = holdsMoment(kid, time)
      if (holds === null) continue
      if (holds.still || (last && known.open.has(kid))) {
        if (!opts.itself || kid.call || kid.item === kid.case) going = kid
        else ofACopy = ofACopy ?? kid
      } else if (kid.start === kid.end) instant = instant ?? kid
    }
    const next = going ?? ofACopy ?? instant
    if (next === null) break
    row = next
  }
  return row
}

/** The row with that id, or the row that stands for it: the fold a call was folded into, the visit that made a call that carries a trace. */
export function findRow(trace: Trace, id: string): TraceRow | null {
  const rows = trace.rows
  const row = rows.get(id)
  if (row) return row
  const alias = hiddenOf.get(trace)?.alias
  if (!alias) return null
  let other = alias.get(id)
  for (let hops = 0; other !== undefined && hops < 8; hops++) {
    const found = rows.get(other)
    if (found) return found
    other = alias.get(other)
  }
  return null
}

/**
 * Which rows are open to begin with (6.4): the piece of work; no shape with a diagram inside; a row with calls
 * under it only when the whole trace has 40 rows or fewer. A row with nothing under it is not open.
 */
export function opensAtFirst(trace: Trace): (row: TraceRow) => boolean {
  const small = trace.rows.size <= OPEN_UP_TO
  return (row) => row.type === 'work' || (small && row.type !== 'inside' && row.children.length > 0)
}

/* ------------------------------------------------------ what went wrong */

/** True for a row that ended with an outcome that says no: bad news or a warning. A row with no outcome did not. */
function wentWrong(outcome: string | undefined): boolean {
  return outcome !== undefined && saysNo(outcome)
}

/**
 * The rows of a trace where something went wrong, in order of `start` (11.5): for "Next problem" and the red
 * marks on the ruler. A row whose outcome is bad news or a warning; a fold when one of the calls it stands for
 * ended so; and the deepest row a crash or a problem the engine marked (`run.marks`) fell in: the row of the
 * item the mark names that holds its moment, at the shape it names. Never the piece of work's own row: how it
 * ended is said by the row it ended in. A stay inside a shape that ended badly is a row beside the visit inside
 * that ended it: closed, the stay is the row a person sees. (The list for all work, problems.ts, counts the two
 * as one thing that went wrong.) An ask that stood at a waiting place and says the answer it got
 * ("Inbox, sent back with changes") is not a second thing that went wrong: the row beside it, of the
 * visit that answered, is the one. A mark that names no item is about no row.
 */
export function problemsOf(trace: Trace, run: FactoryRun): TraceRow[] {
  const known = hidden(trace)
  const root = rootOf(trace, known)
  if (!root) return []
  const all = inListingOrder(trace, known, root)
  const wrong = new Set<TraceRow>()
  /** A visit or a call that ended badly itself: an ask that only says the answer it got is told by the row of the visit that answered. */
  const itself = (row: TraceRow): boolean => wentWrong(row.outcome) && !known.answered.has(row)
  for (const row of all) {
    if (row === root) continue
    if (row.type !== 'fold') {
      if (itself(row)) wrong.add(row)
      continue
    }
    const members = known.folds.get(row.id)
    if (members) {
      // A fold made here: by the calls it stands for.
      if (members.some((id) => itself(known.members.get(id) ?? row))) wrong.add(row)
      continue
    }
    const outcomes = row.outcomes
    if (!outcomes) continue
    for (const outcome in outcomes) {
      if (outcomes[outcome] > 0 && wentWrong(outcome)) {
        wrong.add(row)
        break
      }
    }
  }
  /** The rows of each item, those folded away with them: made when the first mark asks. */
  let byItem: Map<number, TraceRow[]> | null = null
  for (const mark of run.marks ?? []) {
    if ((mark.kind !== 'crash' && mark.kind !== 'problem') || mark.item === undefined) continue
    if (byItem === null) {
      byItem = new Map()
      const add = (row: TraceRow): void => {
        if (row === root || row.type === 'uses' || row.type === 'fold') return
        const list = byItem?.get(row.item)
        if (list) list.push(row)
        else byItem?.set(row.item, [row])
      }
      for (const row of all) add(row)
      for (const row of known.members.values()) add(row)
    }
    const rows = byItem.get(mark.item)
    if (!rows) continue
    let found: TraceRow | null = null
    // At the shape the mark names when the item has a row there then; else wherever the item was.
    for (const there of [true, false]) {
      for (const row of rows) {
        if (there && row.station !== mark.at) continue
        if (row.start > mark.time + EPSILON || row.end < mark.time - EPSILON) continue
        if (found === null || row.depth > found.depth || (row.depth === found.depth && row.start >= found.start)) found = row
      }
      if (found !== null) break
    }
    if (found === null) continue
    // A call that was folded away is shown by its fold.
    const shown = findRow(trace, found.id)
    if (shown !== null && shown !== root) wrong.add(shown)
  }
  if (wrong.size === 0) return []
  const out: TraceRow[] = []
  for (const row of all) if (wrong.has(row)) out.push(row)
  // In order of start; rows that begin together stay as they are listed (the sort is stable).
  return out.sort((a, b) => a.start - b.start)
}

/* ------------------------------------------------------------ V9: places */

/** A row as it was before folding, by its id: listed, or folded away. */
function unfolded(trace: Trace, known: Hidden, id: string): TraceRow | undefined {
  return trace.rows.get(id) ?? known.members.get(id)
}

/** The rows under a row as they were before folding. */
function unfoldedUnder(trace: Trace, known: Hidden, row: TraceRow): TraceRow[] {
  if (known.members.get(row.id) === row) {
    // A folded row: what was under it then.
    const out: TraceRow[] = []
    for (const id of row.children) {
      const kid = unfolded(trace, known, id)
      if (kid) out.push(kid)
    }
    return out
  }
  const kids = rowsUnder(trace, known, row)
  if (known.folds.size === 0) return kids
  let flat = known.flat.get(row)
  if (!flat) {
    flat = kids
    if (kids.some((kid) => kid.type === 'fold')) {
      flat = []
      for (const kid of kids) {
        const members = kid.type === 'fold' ? known.folds.get(kid.id) : undefined
        if (!members) flat.push(kid)
        else for (const id of members) flat.push(known.members.get(id) ?? kid)
      }
    }
    known.flat.set(row, flat)
  }
  return flat
}

const NO_RANKS = new Map<TraceRow, number>()

/**
 * The rows under one row at one shape on one lap, in the order their positions count them (V9): as they are
 * listed, but the parts of a split by their part number. Which part reaches a join first changes with the numbers
 * of a run; which part it is does not.
 */
function inPlaceOrder(rows: TraceRow[]): TraceRow[] {
  for (const row of rows) {
    if (row.part === undefined) continue
    // Stable: rows that are no part stay first and in order, and so do rows of one part.
    return rows.sort((a, b) => (a.part === undefined ? 0 : a.part[0]) - (b.part === undefined ? 0 : b.part[0]))
  }
  return rows
}

/** Which of the rows under `parent` at its shape on its lap a row is: 0 the first. Units in use are counted apart. */
function rankUnder(trace: Trace, known: Hidden, parent: TraceRow, row: TraceRow): number {
  let ranks = known.ranks.get(parent)
  if (!ranks) {
    const kids = unfoldedUnder(trace, known, parent)
    // The visits of one item, one after another, are never twice at one shape on one lap: nothing to count.
    let plain = true
    for (let k = 0; k < kids.length && plain; k++) plain = kids[k].item === kids[0].item && kids[k].type !== 'uses'
    ranks = NO_RANKS
    if (!plain) {
      /** The row at each shape and lap, or the rows once there are two. */
      const there = new Map<string, TraceRow | TraceRow[]>()
      let shared = false
      for (const kid of kids) {
        const where = `${kid.type === 'uses' ? 'u' : ''}${kid.lap}@${kid.station ?? ''}`
        const first = there.get(where)
        if (first === undefined) there.set(where, kid)
        else if (Array.isArray(first)) first.push(kid)
        else {
          there.set(where, [first, kid])
          shared = true
        }
      }
      if (shared) {
        ranks = new Map()
        for (const group of there.values()) {
          if (!Array.isArray(group)) continue
          inPlaceOrder(group)
          for (let nth = 1; nth < group.length; nth++) ranks.set(group[nth], nth)
        }
      }
    }
    known.ranks.set(parent, ranks)
  }
  return ranks.get(row) ?? 0
}

/**
 * V9: where a row is, as the shapes, laps and positions from the piece of work down to it: what `rowAtPlace`
 * finds it again by in the trace of a run worked out anew. One step for each row on the way: the lap, which of
 * the rows there on that lap it is, and the shape ("2.0@n7"; 'u' before a unit in use). Rows that share a shape
 * and a lap under one row are counted in the order they began, the parts of a split by their part number. The
 * same whether the trace is folded or not: a fold is where the first of its calls is. Null when the trace has no
 * such row.
 */
export function placeOf(trace: Trace, id: string): string | null {
  const known = hidden(trace)
  let row = unfolded(trace, known, id) ?? findRow(trace, id) ?? undefined
  if (!row) return null
  if (row.type === 'fold') {
    const first = known.folds.get(row.id)?.[0]
    row = (first === undefined ? undefined : known.members.get(first)) ?? row
  }
  const steps: string[] = []
  const most = trace.rows.size + known.members.size
  for (let hops = 0; row.id !== trace.root; hops++) {
    const parentId: string | null = known.under.get(row.id) ?? row.parent
    const parent: TraceRow | undefined = parentId === null ? undefined : unfolded(trace, known, parentId)
    if (!parent || hops > most) return null
    steps.push(`${row.type === 'uses' ? 'u' : ''}${row.lap}.${rankUnder(trace, known, parent, row)}@${row.station ?? ''}`)
    row = parent
  }
  return JSON.stringify(steps.reverse())
}

const STEP = /^(u?)(\d+)\.(\d+)@([\s\S]*)$/

/** V9: the row at a place (`placeOf`) in this trace, or the fold that stands for it. Null when nothing is there. */
export function rowAtPlace(trace: Trace, place: string): TraceRow | null {
  let steps: unknown
  try {
    steps = JSON.parse(place)
  } catch {
    return null
  }
  if (!Array.isArray(steps)) return null
  const known = hidden(trace)
  const root = rootOf(trace, known)
  if (!root) return null
  let row: TraceRow = root
  for (const step of steps as unknown[]) {
    const read = typeof step === 'string' ? STEP.exec(step) : null
    if (read === null) return null
    const unit = read[1] === 'u'
    const lap = Number(read[2])
    const rank = Number(read[3])
    const station = read[4]
    // The rows there on that lap. Rows that are no part of a split come first, so with enough of them the answer is known without the rest.
    const there: TraceRow[] = []
    let whole = 0
    for (const kid of unfoldedUnder(trace, known, row)) {
      if (kid.lap !== lap || (kid.type === 'uses') !== unit || (kid.station ?? '') !== station) continue
      there.push(kid)
      if (kid.part === undefined && ++whole > rank) break
    }
    const next: TraceRow | undefined = whole > rank ? there.filter((kid) => kid.part === undefined)[rank] : inPlaceOrder(there)[rank]
    if (next === undefined) return null
    row = next
  }
  return known.members.get(row.id) === row ? findRow(trace, row.id) : row
}
