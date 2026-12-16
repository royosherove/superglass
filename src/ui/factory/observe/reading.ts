import { factoryGraph, runNamesGraph, runReader, useRun } from '../../../factory'
import { recordEnd } from '../../../factory/engine/measures'
import type { CaseSummary, FactoryGraph, RunReader } from '../../../factory/engine/types'
import { findingsOf } from '../../../factory/findings'
import type { RunFinding, RunFindingCode } from '../../../factory/findings'
import {
  findRow,
  listRows,
  LOOKS,
  opensAtFirst,
  ownFindingsOf,
  placeOf,
  problemsOfRun as problemsOfRecord,
  rowAtPlace,
  traceOf,
  workOf,
  workRowId,
} from '../../../factory/observe'
import type { FindingRule, FindingShow, LookContext, Problem, SayContext, Trace, TraceRow, WorkRow } from '../../../factory/observe'
import { teamsKey } from '../../../factory/teams/run/inRun'
import type { Constraint } from '../../../factory/waits'
import type { ArchDocument, FactoryRun, ID, Seconds } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { notThereNames } from '../traces/phaseLacks'
import { failuresWorthALook, worthALookOf } from '../traces/told'
import { useObserve } from './store'
import type { ObserveState, WorkOrder } from './store'

/**
 * What the Observe view reads of the run on the stage (docs/design/ai-factory-spec.md, 11.3 to 11.5; the view's
 * own design, 6.2), worked out once and remembered. The dock, the bars, the tab, the card and the stage link all
 * read through here, so a run is read once however many of them are on the screen.
 *
 * - `reading()` and what hangs off it (`traceInHand`, `listing`, `findings`, `problems`…) are remembered: asked
 *   again with nothing changed they answer with the same object. What "changed" means: another run, a record
 *   that has grown, another basis or other names in the graph, other kinds of work, and for a run of the open
 *   diagram alone another diagram on the stage. Moving a shape is none of these, and neither is a layer that
 *   is renamed or hidden, or another diagram of the document on the stage: none of them reads anything again.
 * - `startReading()` keeps the view's store in step with all of it while the view is open, and `revision` goes
 *   up when any of these answers may have changed: a component selects `revision` and asks again.
 *
 * The list of all work is the engine's (`reader.cases()`): which pieces of work there are, their names, how they
 * ended and what they took and cost are read there and measured nowhere else. `work` is the same pieces of work
 * as the view's looks ask of them and as the list's strips are drawn: nothing the list says comes from it.
 */

export interface Reading {
  /**
   * The document as it was when the run was last read: its names and its kinds of work. For what is on the
   * stage this instant (where shapes stand, their layers, which diagram is open, what show only shows), read
   * `useDoc` and `useUI`.
   */
  doc: ArchDocument
  run: FactoryRun
  /** The graph the run was worked out on. */
  graph: FactoryGraph
  reader: RunReader
  /** Every piece of work of the run, in the order they entered: `reader.cases()`. What the list says. */
  cases: readonly CaseSummary[]
  /** The same pieces of work, in the order they entered, as the looks ask of them and as their strips are drawn. */
  work: readonly WorkRow[]
  say: SayContext
  /**
   * What the card and "Worth a look" call each shape of a recorded run that the phase in hand lacks though the
   * drawing has it, by the shape's id: the one answer that the panel's sentence counts. Empty for every other run,
   * and absent in a reading that was not made here.
   */
  notThere?: ReadonlyMap<string, string>
}

export interface Listing {
  /** The list of all work, or the trace of the piece of work in hand. */
  scope: 'all' | 'one'
  /** For all work: the pieces of work the look and the narrowing keep, in the list's order. Empty for one piece of work. */
  cases: readonly CaseSummary[]
  /** For all work: the strip of each listed piece of work, in the same order: `work[i]` is the row of `cases[i]`. Empty for one piece of work. */
  work: readonly WorkRow[]
  /** For one piece of work: the rows of its trace to list. Empty for all work. */
  rows: readonly TraceRow[]
  /** How many rows of the trace are left out because the bars show cost and they cost nothing, with all under them (3.4 f). */
  left: number
  /** What to say when the look in use keeps nothing. */
  empty: { title: string; hint: string } | null
}

/**
 * A row of "Worth a look" (11.4): a finding about the run as the shared module says it (10.5), or one of the
 * view's own, whose `code` is its rule and whose "Show" is carried out field by field.
 */
export type WorthALook = Omit<RunFinding, 'code'> & { code: RunFindingCode | FindingRule; show?: FindingShow }

/** Where a row is, for finding it again in a run worked out anew (V9). */
export interface RowPlace {
  /** The number of its piece of work in the order of entering. */
  number: number
  /** Its place in that trace (`placeOf`); null when the trace has no such row. */
  place: string | null
}

/** While a run is being worked out its record is read again no more often than this, in milliseconds. */
const READ_AGAIN = 1000
/** Traces kept for one reading: stepping through a long list does not hold every trace of it. */
const TRACES_KEPT = 200

const NO_CASES: readonly CaseSummary[] = Object.freeze([])
const NO_WORK: readonly WorkRow[] = Object.freeze([])
const NO_ROWS: readonly TraceRow[] = Object.freeze([])
const NO_FINDINGS: readonly WorthALook[] = Object.freeze([])
const NO_PROBLEMS: readonly Problem[] = Object.freeze([])

/* ----------------------------------------------------------- the order of the list */

/** Failures first: failed, then still open, then done, then dropped (11.3). */
const FATE_RANK: Record<CaseSummary['fate'], number> = { failed: 0, open: 1, done: 2, dropped: 3 }

/**
 * The list of all work in one of its three orders (docs/design/ai-factory-spec.md, 11.3). Failures first:
 * failed, then still open, then done, then dropped, and within each the longest first. Slowest first: by how
 * long each was in the factory, from entering to its end, or to `end` (the end of the record) while it is
 * open. Costliest first: by what it cost. Pieces of work that are equal keep the order of entering. Never
 * changes the list it is given.
 */
export function orderCases(cases: readonly CaseSummary[], order: WorkOrder, end: Seconds): CaseSummary[] {
  const took = (one: CaseSummary): number => Math.max(0, (one.ended ?? end) - one.born)
  const list = cases.slice()
  if (order === 'slowest') return list.sort((a, b) => took(b) - took(a) || a.number - b.number)
  if (order === 'costliest') return list.sort((a, b) => b.cost - a.cost || a.number - b.number)
  return list.sort((a, b) => FATE_RANK[a.fate] - FATE_RANK[b.fate] || took(b) - took(a) || a.number - b.number)
}

/* ------------------------------------------------------------ what is remembered */

/** What a reading was made from: while all of it is the same, nothing is read again. */
interface Basis {
  run: FactoryRun
  basis: string
  names: string
  /** The team of every shape: one fact of a shape, in neither the basis nor the names, that the look "Hand-offs between teams" and the list of work read. */
  teams: string
  factory: ArchDocument['factory']
  /**
   * The inner diagram a run of the open diagram alone was worked out on (the core's I7). Null for a run of the
   * whole document: that one is read the same whichever of its diagrams is on the stage (the core's 4.3).
   */
  root: ID | null
  /** The names of `Reading.notThere`, one after another: they change with the phase in hand and with the whole drawing. */
  notThere: string
}

/** How far a record has come, by signs that are cheap to look at. */
interface Size {
  spans: number
  items: number
  marks: number
  ended: number
  stopped: FactoryRun['stopped']
}

interface ListedKey {
  look: ObserveState['look']
  order: ObserveState['order']
  narrowed: ObserveState['narrowed']
}

interface ListingKey {
  scope: 'all' | 'one'
  caseId: number | null
  look: ObserveState['look']
  bars: ObserveState['bars']
  fold: boolean
  open: ObserveState['open']
  listed: readonly CaseSummary[]
}

/** The list of all work: what the look keeps, and of that what the narrowing keeps, in the list's order. */
interface Listed {
  key: ListedKey
  /** How many pieces of work the look keeps, before the narrowing. */
  kept: number
  cases: readonly CaseSummary[]
  /** The strip of each: `work[i]` is the row of `cases[i]`. */
  work: readonly WorkRow[]
}

interface Memo {
  made: Basis
  size: Size
  /** The run was still being worked out when this was read: it is read once more when it is done. */
  growing: boolean
  /** When it was read, in milliseconds. */
  at: number
  reading: Reading
  /** The pieces of work as the engine lists them, by their id and by their number in the order of entering. */
  byCase: ReadonlyMap<number, CaseSummary>
  byNumber: ReadonlyMap<number, CaseSummary>
  /** What the looks ask of each and how its strip is drawn, by its id. */
  rowOf: ReadonlyMap<number, WorkRow>
  traces: Map<string, Trace>
  /** "Worth a look" by the piece of work it is about (null: the whole run), each with the bottleneck it was put together with. */
  findings: Map<number | null, { constraint: Constraint | null; list: readonly WorthALook[] }>
  problems: Map<number | null, readonly Problem[]>
  listed: Listed | null
  listing: { key: ListingKey; value: Listing } | null
  context: { trace: Trace | null; until: number; value: LookContext } | null
  open: { trace: Trace; by: ObserveState['open']; test: (row: TraceRow) => boolean } | null
}

let memo: Memo | null = null

/** The names a graph gives its shapes and connectors, and what each shape is, as one text: made once for a graph. */
const namesOfGraph = new WeakMap<FactoryGraph, string>()

function namesOf(graph: FactoryGraph): string {
  let names = namesOfGraph.get(graph)
  if (names === undefined) {
    const parts: string[] = []
    for (const station of graph.stations.values()) parts.push(station.id, station.label, station.family ?? '', station.concept ?? '')
    for (const link of graph.links.values()) parts.push(link.id, link.label)
    names = parts.join('\u0001')
    namesOfGraph.set(graph, names)
  }
  return names
}

function sizeOf(run: FactoryRun): Size {
  return { spans: run.spans.length, items: run.items.length, marks: run.marks.length, ended: run.ended, stopped: run.stopped }
}

function sameSize(a: Size, b: Size): boolean {
  return a.spans === b.spans && a.items === b.items && a.marks === b.marks && a.ended === b.ended && a.stopped === b.stopped
}

function sameBasis(a: Basis, b: Basis): boolean {
  return a.run === b.run && a.basis === b.basis && a.names === b.names && a.teams === b.teams && a.factory === b.factory && a.root === b.root && a.notThere === b.notThere
}

const NONE_LACKED: ReadonlyMap<string, string> = new Map()

/** The last answer of `notThereNames` with what it was asked of: the reading is asked for many times a frame. */
let lacked: { run: FactoryRun; doc: ArchDocument; phase: ID; whole: FactoryGraph; inHand: FactoryGraph; names: ReadonlyMap<string, string> } | null = null

/** What a recorded run on the stage calls the shapes that the phase in hand lacks (`notThereNames`); none for every other run. */
function notThereNow(run: FactoryRun, doc: ArchDocument, inHand: FactoryGraph): ReadonlyMap<string, string> {
  const phase = useUI.getState().phaseHolds?.phase ?? null
  if (run.source !== 'recorded' || phase === null) return NONE_LACKED
  const whole = factoryGraph()
  if (!lacked || lacked.run !== run || lacked.doc !== doc || lacked.phase !== phase || lacked.whole !== whole || lacked.inHand !== inHand) {
    lacked = { run, doc, phase, whole, inHand, names: notThereNames(run, doc, phase, { whole, inHand }) }
  }
  return lacked.names
}

/** The remembered reading, read again when what it was made from has changed. */
function current(): Memo | null {
  const { run, status, alone } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) {
    memo = null
    return null
  }
  const { doc } = useDoc.getState()
  const graph = runNamesGraph()
  // Nothing that is read here looks at the layers, or at which diagram is open unless the run is of that diagram alone.
  const notThere = notThereNow(run, doc, graph)
  const made: Basis = {
    run,
    basis: graph.basis,
    names: namesOf(graph),
    teams: teamsKey(graph),
    factory: doc.factory,
    root: alone ? (doc.openDiagramId ?? null) : null,
    notThere: [...notThere].join('\n'),
  }
  const growing = status === 'working'
  const size = sizeOf(run)
  if (memo && sameBasis(memo.made, made)) {
    if (growing) {
      // The record grows and the object stays: once a second is often enough to read it again.
      if (sameSize(memo.size, size) || Date.now() - memo.at < READ_AGAIN - 50) return memo
    } else if (!memo.growing && sameSize(memo.size, size)) {
      return memo
    }
  }
  // The list is the engine's: which pieces of work there are, and what each is called (11.3, 11.5).
  const cases = reader.cases()
  const byCase = new Map<number, CaseSummary>()
  const byNumber = new Map<number, CaseSummary>()
  for (const one of cases) {
    byCase.set(one.case, one)
    byNumber.set(one.number, one)
  }
  const work = workOf(run, graph, doc)
  const rowOf = new Map<number, WorkRow>()
  for (const row of work) rowOf.set(row.case, row)
  const say: SayContext = { doc, run, graph, workName: (caseId) => byCase.get(caseId)?.name ?? 'A piece of work' }
  memo = {
    made,
    size,
    growing,
    at: Date.now(),
    reading: { doc, run, graph, reader, cases, work, say, notThere },
    byCase,
    byNumber,
    rowOf,
    traces: new Map(),
    findings: new Map(),
    problems: new Map(),
    listed: null,
    listing: null,
    context: null,
    open: null,
  }
  return memo
}

/* ------------------------------------------------------------------ what is read */

/** The run on the stage as the view reads it; null when there is none. */
export function reading(): Reading | null {
  return current()?.reading ?? null
}

/** The piece of work in hand in a reading: the one that is followed, or the only one when the run has one. */
function inHand(read: Memo): number | null {
  const { followCase } = useRun.getState()
  if (followCase !== null && read.byCase.has(followCase)) return followCase
  return read.reading.cases.length === 1 ? read.reading.cases[0].case : null
}

/** The piece of work in hand: the one that is followed, or the only one when the run has one piece of work. */
export function caseInHand(): number | null {
  const read = current()
  return read ? inHand(read) : null
}

function traceIn(read: Memo, caseId: number): Trace | null {
  if (!read.byCase.has(caseId)) return null
  const { fold } = useObserve.getState()
  const key = `${caseId}:${fold ? 'folded' : 'whole'}`
  let trace = read.traces.get(key)
  if (!trace) {
    const { run, graph, reader } = read.reading
    trace = traceOf(run, graph, reader, caseId, { fold })
    if (read.traces.size >= TRACES_KEPT) {
      const oldest = read.traces.keys().next()
      if (!oldest.done) read.traces.delete(oldest.value)
    }
    read.traces.set(key, trace)
  }
  return trace
}

/** The trace of one piece of work, folded as the store says. Null when the run has no such piece of work. */
export function traceOfCase(caseId: number): Trace | null {
  const read = current()
  return read ? traceIn(read, caseId) : null
}

/** The trace of the piece of work in hand. */
export function traceInHand(): Trace | null {
  const read = current()
  if (!read) return null
  const caseId = inHand(read)
  return caseId === null ? null : traceIn(read, caseId)
}

/** The row that is picked, in the trace of its piece of work; null when nothing is picked or it is no longer there. */
export function pickedRow(): TraceRow | null {
  const read = current()
  const { picked } = useObserve.getState()
  if (!read || !picked) return null
  const trace = traceIn(read, picked.case)
  return trace ? findRow(trace, picked.row) : null
}

/** What a look is asked with: the run, the piece of work in hand, and the playhead as last published. */
export function lookContext(): LookContext | null {
  const read = current()
  if (!read) return null
  const caseId = inHand(read)
  const trace = caseId === null ? null : traceIn(read, caseId)
  const until = useRun.getState().time
  const known = read.context
  if (known && known.trace === trace && known.until === until) return known.value
  const { doc, run, graph, reader, work } = read.reading
  const value: LookContext = { doc, run, graph, reader, work, trace, until }
  read.context = { trace, until, value }
  return value
}

/**
 * Worth a look (10.5, 11.4): about the piece of work in hand while its trace is open, else about the whole run.
 *
 * The shared findings first, as `src/factory/findings` says them: Simulate says the same facts in the same
 * words, and one that names a finding about the drawing brings its fix. Then the view's own, each with what its
 * "Show" does, but for one whose fact the shared list already says: a rule of the same name as a code in that
 * list, and the longest line when the list says where work waits most. No fact is said twice.
 *
 * The bottleneck the runtime holds (`useRun.constraint`, ai-factory-toc.md, T6.2 and T9.4) is handed to that one
 * call, which then makes the five findings about it: they stand among the shared findings, after the eight and
 * before the view's own, and nothing is joined here. It is the bottleneck of the scenario's load, so it is
 * handed in with a record of the load and never with the lead's, where one piece of work shows what holds it
 * and not what holds the factory back. The list is put together again when the bottleneck comes or changes.
 */
export function findings(): readonly WorthALook[] {
  const read = current()
  if (!read) return NO_FINDINGS
  const caseId = scopeIn(read) === 'one' ? inHand(read) : null
  const constraint = constraintOfRun(read.reading.run)
  let found = read.findings.get(caseId)
  if (found && found.constraint !== constraint) found = undefined
  if (!found) {
    const { doc, run, graph, reader, work, notThere } = read.reading
    // The one call (T6.2): with no bottleneck to hand in it is asked exactly as it always was.
    const asked = { ...(caseId === null ? {} : { caseId }), ...(constraint ? { constraint } : {}) }
    const shared: readonly RunFinding[] = caseId === null && !constraint ? findingsOf(run, graph, reader) : findingsOf(run, graph, reader, asked)
    const said = new Set<string>(shared.map((finding) => finding.code))
    const trace = caseId === null ? null : traceIn(read, caseId)
    const own =
      caseId === null || trace === null ? ownFindingsOf(run, graph, reader, { doc, work, notThere }) : ownFindingsOf(run, graph, reader, { doc, caseId, work, trace, notThere })
    const list: WorthALook[] = [...shared]
    // A row is known by its id (the tab keys its rows by it): one of the view's own never takes a shared one's.
    const ids = new Set(shared.map((finding) => finding.id))
    for (const finding of own) {
      if (said.has(finding.rule) || (finding.rule === 'longestLine' && said.has('waitsMost'))) continue
      const id = ids.has(finding.id) ? `own:${finding.id}` : finding.id
      ids.add(id)
      list.push({ id, code: finding.rule, level: finding.level, say: finding.say, ...(finding.show ? { show: finding.show } : {}) })
    }
    // Of a recorded run only what is true of a trace is kept, with no fix (the owner's feature "traces"): for every run the engine worked out, the list as it is.
    // What failed in a recorded run comes first, in the trace's own words.
    found = { constraint, list: [...failuresWorthALook(run, graph, caseId), ...worthALookOf(run, list)] }
    read.findings.set(caseId, found)
  }
  return found.list
}

/** The bottleneck the runtime holds, when the record that is read is the load's: what `findingsOf` is handed with it (T6.2). */
function constraintOfRun(run: FactoryRun): Constraint | null {
  return run.part === 'load' ? (useRun.getState().constraint ?? null) : null
}

function problemsIn(read: Memo, caseId: number | null): readonly Problem[] {
  let found = read.problems.get(caseId)
  if (!found) {
    const { run, graph } = read.reading
    found = caseId === null ? problemsOfRecord(run, graph) : problemsOfRecord(run, graph, caseId)
    read.problems.set(caseId, found)
  }
  return found
}

/** What went wrong, in order of time: for the piece of work in hand when there is one, else for all work. */
export function problems(): readonly Problem[] {
  const read = current()
  return read ? problemsIn(read, inHand(read)) : NO_PROBLEMS
}

/** What went wrong in the whole run, in order of time, whatever is in hand. */
export function problemsOfRun(): readonly Problem[] {
  const read = current()
  return read ? problemsIn(read, null) : NO_PROBLEMS
}

/* ------------------------------------------------------------------- the listing */

/** What is listed: the trace when one is open and a piece of work is in hand, and always when the run has one piece of work. */
function scopeIn(read: Memo): 'all' | 'one' {
  if (read.reading.cases.length === 1) return 'one'
  return useObserve.getState().scope === 'one' && inHand(read) !== null ? 'one' : 'all'
}

function placeIn(read: Memo, trace: Trace, row: string): string | null {
  const place = placeOf(trace, row)
  const root = trace.rows.get(trace.root)
  const number = root ? read.byCase.get(root.case)?.number : undefined
  return place === null || number === undefined ? null : `${number}/${place}`
}

/** Whether a row of a trace is open: as it was opened or closed by hand, by its place, and else as the rule of 6.4 says. */
function openIn(read: Memo, trace: Trace): (row: TraceRow) => boolean {
  const by = useObserve.getState().open
  const known = read.open
  if (known && known.trace === trace && known.by === by) return known.test
  const atFirst = opensAtFirst(trace)
  // Nothing opened or closed by hand is the usual case: then no row's place has to be worked out.
  const test =
    Object.keys(by).length === 0
      ? atFirst
      : (row: TraceRow): boolean => {
          const place = placeIn(read, trace, row.id)
          return (place === null ? undefined : by[place]) ?? atFirst(row)
        }
  read.open = { trace, by, test }
  return test
}

/** True when a row of the trace in hand is open: the rows under it are listed. */
export function rowIsOpen(row: TraceRow): boolean {
  const read = current()
  if (!read) return false
  const trace = traceIn(read, row.case)
  return trace ? openIn(read, trace)(row) : false
}

/**
 * The key the store's `open` keeps a row under (V9): the number of its piece of work in the order of entering,
 * and its place in that trace. Null when the trace of that piece of work has no such row.
 */
export function openKeyOf(caseId: number, row: string): string | null {
  const read = current()
  const trace = read ? traceIn(read, caseId) : null
  return read && trace ? placeIn(read, trace, row) : null
}

/** Where a row is, to find it again when the run is worked out anew. Null when the run has no such piece of work. */
export function placeOfPick(target: { case: number; row: string }): RowPlace | null {
  const read = current()
  const number = read?.byCase.get(target.case)?.number
  if (!read || number === undefined) return null
  const trace = traceIn(read, target.case)
  return { number, place: trace ? placeOf(trace, target.row) : null }
}

/** The row at a place in the run as it is now, or null when it is not there any more. */
export function pickAtPlace(at: RowPlace): { case: number; row: string } | null {
  const read = current()
  const work = read?.byNumber.get(at.number)
  if (!read || !work || at.place === null) return null
  const trace = traceIn(read, work.case)
  const row = trace ? rowAtPlace(trace, at.place) : null
  return row ? { case: work.case, row: row.id } : null
}

function listedIn(read: Memo): Listed {
  const { look, order, narrowed } = useObserve.getState()
  const known = read.listed
  if (known && known.key.look === look && known.key.order === order && known.key.narrowed === narrowed) return known
  const info = LOOKS[look]
  const { cases, run } = read.reading
  // A look is asked of the pure half's row of a piece of work; the list itself is the engine's. The two read
  // the same record, so each piece of work has its row; one that had none could be neither asked nor drawn.
  const kept = cases.filter((one) => {
    const row = read.rowOf.get(one.case)
    return row !== undefined && info.keepsWork(row)
  })
  const only = narrowed ? new Set(narrowed.cases) : null
  const listed = orderCases(only ? kept.filter((one) => only.has(one.case)) : kept, order, recordEnd(run))
  const work: WorkRow[] = []
  for (const one of listed) {
    const row = read.rowOf.get(one.case)
    if (row) work.push(row)
  }
  read.listed = { key: { look, order, narrowed }, kept: kept.length, cases: listed, work }
  return read.listed
}

/**
 * The list of all work as the dock has it, whatever is listed now: what the look in use and the narrowing keep,
 * in the list's order. Previous and next piece of work go through it, also while a trace is open.
 */
export function listedWork(): readonly CaseSummary[] {
  const read = current()
  return read ? listedIn(read).cases : NO_CASES
}

function sameListing(a: ListingKey, b: ListingKey): boolean {
  return (
    a.scope === b.scope && a.caseId === b.caseId && a.look === b.look && a.bars === b.bars && a.fold === b.fold && a.open === b.open && a.listed === b.listed
  )
}

/** What the dock lists now. Null when there is no run. */
export function listing(): Listing | null {
  const read = current()
  if (!read) return null
  const { look, bars, fold, open } = useObserve.getState()
  const scope = scopeIn(read)
  const caseId = scope === 'one' ? inHand(read) : null
  const listed = listedIn(read)
  const key: ListingKey = { scope, caseId, look, bars, fold, open, listed: listed.cases }
  if (read.listing && sameListing(read.listing.key, key)) return read.listing.value

  const info = LOOKS[look]
  const { doc, run, graph, reader, cases, work } = read.reading
  let value: Listing
  const trace = caseId === null ? null : traceIn(read, caseId)
  if (trace) {
    // What a look keeps is asked of the whole record, not up to the playhead: a row that has not happened yet is listed too.
    const context: LookContext = { doc, run, graph, reader, work, trace, until: run.ended }
    const rows = listRows(trace, openIn(read, trace), (row) => info.keepsRow(row, context))
    // Bars by cost: a row that cost nothing, with all under it, has no bar, and is counted instead of listed (3.4 f).
    const shown = bars === 'cost' ? rows.filter((row) => row.costAll > 0) : rows
    value = {
      scope: 'one',
      cases: NO_CASES,
      work: NO_WORK,
      rows: shown,
      left: rows.length - shown.length,
      empty: rows.length === 0 && trace.rows.size > 0 ? info.empty : null,
    }
  } else {
    value = { scope: 'all', cases: listed.cases, work: listed.work, rows: NO_ROWS, left: 0, empty: listed.kept === 0 && cases.length > 0 ? info.empty : null }
  }
  read.listing = { key, value }
  return value
}

/* ---------------------------------------------------------- keeping the store in step */

/** True while the view itself follows or lets go of a piece of work: that is not the stage asking for a trace. */
let ours = false

/**
 * Runs what the view itself does to what is followed. `startReading` answers a piece of work followed from
 * elsewhere (a click on its tile, key 8) by opening its trace; what the view does itself it leaves as it was set.
 */
export function asOurs<T>(act: () => T): T {
  const before = ours
  ours = true
  try {
    return act()
  } finally {
    ours = before
  }
}

/**
 * The one call of `useRun.follow` in this view: `followWork` and every other action follow through here, and so
 * does `startReading` when it finds the piece of work in hand again in a run that was worked out anew. The
 * camera is not asked to stay on the work (3.8: nothing the view does moves it); `camera` is for the one case
 * where it is held there already and the same piece of work only has another name in the new run. What the
 * view follows itself is not answered as a piece of work followed from the stage.
 */
export function followInRun(caseId: number | null, camera = false): void {
  const run = useRun.getState()
  if (run.followCase === caseId) return
  asOurs(() => run.follow(caseId, { camera: camera && caseId !== null }))
}

/** What was in hand in a run, said so that it can be found again when the run is worked out anew (V9). */
interface Held {
  docId: ID
  run: FactoryRun
  /** The piece of work that is followed, as the run names it, and its number in the order of entering. */
  followedCase: number | null
  followed: number | null
  picked: RowPlace | null
}

let started = 0
let stopAll: (() => void) | null = null
/** The reading the store was last brought in step with, and what was in hand in it. Kept while the view is closed. */
let seen: Reading | null = null
let held: Held | null = null

/** A listener of a store never throws into whoever changed that store: what goes wrong here is reported on its own. */
function guarded(act: () => void): void {
  try {
    act()
  } catch (error) {
    queueMicrotask(() => {
      throw error
    })
  }
}

function patchStore(patch: Partial<ObserveState>): void {
  useObserve.setState((state) => ({ ...patch, revision: state.revision + 1 }))
}

function followedNumber(read: Memo): number | null {
  const { followCase } = useRun.getState()
  return followCase === null ? null : (read.byCase.get(followCase)?.number ?? null)
}

/** Notes what is in hand in the run as it is read now, for when it is worked out again. */
function note(): void {
  const read = current()
  if (!read) {
    held = null
    return
  }
  const { picked } = useObserve.getState()
  held = {
    docId: useDoc.getState().doc.id,
    run: read.reading.run,
    followedCase: useRun.getState().followCase,
    followed: followedNumber(read),
    picked: picked ? placeOfPick(picked) : null,
  }
}

/** The scope a run starts with (7.7): all work when it has more than one piece of work and none is followed; else the one. */
function scopeAtFirst(read: Memo): 'all' | 'one' {
  return read.reading.cases.length > 0 && inHand(read) !== null ? 'one' : 'all'
}

/** The scope and the pick as a reading allows them: a trace needs a piece of work in hand, the list picks whole pieces of work. */
function settled(read: Memo, wanted: 'all' | 'one', picked: ObserveState['picked']): Pick<ObserveState, 'scope' | 'picked'> {
  const caseId = inHand(read)
  const scope = read.reading.cases.length === 1 || (wanted === 'one' && caseId !== null) ? 'one' : 'all'
  let kept = picked && read.byCase.has(picked.case) ? picked : null
  if (kept && scope === 'all' && kept.row !== workRowId(kept.case)) kept = { case: kept.case, row: workRowId(kept.case) }
  if (kept && scope === 'one') {
    const trace = traceIn(read, kept.case)
    if (kept.case !== caseId || !trace || !findRow(trace, kept.row)) kept = null
  }
  const state = useObserve.getState()
  const same = state.picked !== null && kept !== null && state.picked.case === kept.case && state.picked.row === kept.row
  return { scope, picked: same ? state.picked : kept }
}

/**
 * Looks at the run again. When what is read of it has changed, the store follows: the scope, what is in hand and
 * what is picked are found again in a run that was worked out anew, and `revision` goes up.
 */
function sync(): void {
  const read = current()
  const next = read?.reading ?? null
  if (next === seen) return
  const before = seen
  const was = held
  seen = next
  const state = useObserve.getState()
  if (!read) {
    held = null
    patchStore({ scope: 'all', picked: null, narrowed: null, open: {}, zoom: 1, offset: 0 })
    return
  }
  const run = read.reading.run
  if (before && before.run === run) {
    // The same run, read again (it has grown, or something was renamed): what is in hand is still there by its id.
    patchStore(settled(read, state.scope, state.picked))
    return
  }
  const { followCase } = useRun.getState()
  const again =
    before !== null && was !== null && was.run === before.run && was.docId === useDoc.getState().doc.id && before.run.scenario.id === run.scenario.id
  if (!again) {
    // A run arrives: the first there is, or of another scenario. Nothing of an earlier run is in hand.
    if (followCase !== null && !read.byCase.has(followCase)) followInRun(null)
    const first = before === null
    patchStore({
      ...settled(read, scopeAtFirst(read), first ? state.picked : null),
      narrowed: first ? state.narrowed : null,
      open: first ? state.open : {},
      zoom: first ? state.zoom : 1,
      offset: first ? state.offset : 0,
    })
    return
  }
  // The run was worked out again: the piece of work in hand is found by its number, the picked row by its place.
  if (followCase !== null) {
    // Something else was followed since this was last looked at (the view was closed): that one, when the new run has it.
    const elsewhere = followCase !== was.followedCase
    const found = elsewhere ? read.byCase.get(followCase) : was.followed === null ? undefined : read.byNumber.get(was.followed)
    // The same piece of work under the name the new run gives it: the camera stays held on it, or let go, as it was.
    followInRun(found ? found.case : null, useRun.getState().cameraHeld)
  }
  // What a finding narrowed the list to was said of the run before: it is let go with that run.
  patchStore({ ...settled(read, state.scope, was.picked ? pickAtPlace(was.picked) : null), narrowed: null })
}

/** Someone else follows a piece of work (a click on its tile, key 8): its trace opens. Following stops: all work. */
function answerFollow(): void {
  const read = current()
  if (!read) return
  const state = useObserve.getState()
  const followed = useRun.getState().followCase !== null && inHand(read) !== null
  const next = settled(read, followed ? 'one' : 'all', state.picked)
  // Another thing is listed now: its bars start fitted.
  patchStore(next.scope !== state.scope || followed ? { ...next, zoom: 1, offset: 0 } : next)
}

/** True once the shapes have been given what the remembered look and bars set: the first time the view opens after the page is loaded. */
let shapesGiven = false

/**
 * What the shapes show goes with "Highlight" and "Bars show" (3.8; 7.1, the column "Shapes show"), and of the
 * three this browser remembers only those two (4.9). So when the view first opens after the page is loaded,
 * the shapes are given what the remembered look sets, else cost when the bars show cost.
 *
 * Once: after that the look and the bars set it as they change (actions.ts), and what the person chooses with
 * 9 in between stays, also when the view is left and come back to. And only over the view's own start (7.7,
 * `time`): what the address asked the shapes to show for this load (`?lens=`) stays as well.
 */
function giveShapesWhatIsRemembered(): void {
  const ui = useUI.getState()
  // What the shapes show is set for the view that is open: nothing is given while that is another one.
  if (shapesGiven || ui.factoryView !== 'observe') return
  shapesGiven = true
  const { look, bars } = useObserve.getState()
  const overlay = look !== 'all' ? LOOKS[look].overlay : bars === 'cost' ? 'cost' : null
  if (overlay !== null && ui.lens.observe === 'time') ui.setLens(overlay)
}

/**
 * Keeps the store in step with the run, the selection and what is followed, until the function it returns is
 * called. The view's `enter` calls it and `leave` stops it; called again while it runs, it is the same one.
 */
export function startReading(): () => void {
  started++
  if (started === 1) stopAll = begin()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    started--
    if (started === 0) {
      stopAll?.()
      stopAll = null
    }
  }
}

function begin(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null
  const look = (): void =>
    guarded(() => {
      sync()
      note()
    })
  /** While a run is being worked out nothing says that its record has grown: it is looked at once a second. */
  const watch = (): void => {
    const working = useRun.getState().status === 'working'
    if (working && timer === null) {
      timer = setInterval(look, READ_AGAIN)
    } else if (!working && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  guarded(giveShapesWhatIsRemembered)
  guarded(() => {
    // The run may have been worked out again while the view was closed: what was in hand is found again first.
    sync()
    const read = current()
    if (read) {
      // The view opens (7.7): on the trace of a piece of work that is followed, as when another view hands one over; else on all work.
      const state = useObserve.getState()
      const next = settled(read, scopeAtFirst(read), state.picked)
      if (next.scope !== state.scope) patchStore({ ...next, zoom: 1, offset: 0 })
      else if (next.picked !== state.picked) patchStore(next)
    }
    note()
  })
  watch()

  const stopRun = useRun.subscribe((state, prev) => {
    const followed = state.followCase !== prev.followCase
    // A piece of work that is in hand already (picked in the list, where the view follows it) and is followed
    // from the stage: the runtime has no other piece of work to say, and what tells is the camera, held on it now.
    const asked = !followed && !ours && state.followCase !== null && state.cameraHeld && !prev.cameraHeld
    // The bottleneck comes after the run, in idle time (T9.4): "Worth a look" is put together again with it.
    const named = state.constraint !== prev.constraint
    if (state.run === prev.run && state.status === prev.status && !followed && !asked && !named) return
    guarded(() => {
      const before = useObserve.getState().revision
      sync()
      // An open trace stays as it is when the camera is held on its piece of work: only the list gives way to it.
      if (followed ? !ours : asked && useObserve.getState().scope === 'all') answerFollow()
      // What is in hand has changed, whoever did it: what is read of it has too. So has what is worth a look, with another bottleneck.
      else if ((followed || named) && useObserve.getState().revision === before) patchStore({})
      note()
    })
    watch()
  })

  const stopDoc = useDoc.subscribe((state, prev) => {
    if (state.doc !== prev.doc) look()
  })

  const stopUI = useUI.subscribe((state, prev) => {
    // The phase in hand moved: the run is said on the drawing as of another phase, as after an edit.
    if (state.phaseHolds?.phase !== prev.phaseHolds?.phase) look()
    if (state.selection === prev.selection) return
    if (state.selection.nodeIds.length + state.selection.edgeIds.length === 0) return
    // Of a picked row and a selection, the tab shows the one touched last.
    if (useObserve.getState().detail !== 'selection') useObserve.setState({ detail: 'selection' })
  })

  const stopOwn = useObserve.subscribe((state, prev) => {
    if (state.picked !== prev.picked) guarded(note)
    if (state.revision !== prev.revision) return
    if (
      state.scope === prev.scope &&
      state.bars === prev.bars &&
      state.look === prev.look &&
      state.order === prev.order &&
      state.fold === prev.fold &&
      state.open === prev.open &&
      state.narrowed === prev.narrowed &&
      state.picked === prev.picked
    ) {
      return
    }
    // Set from outside the actions (a URL option, a script): what is listed has changed all the same.
    patchStore({})
  })

  return () => {
    stopRun()
    stopDoc()
    stopUI()
    stopOwn()
    if (timer !== null) clearInterval(timer)
    timer = null
  }
}
