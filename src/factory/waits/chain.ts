import { isBadOutcome } from '../../model/factory'
import type { FactoryRun, LinkId, RunItem, RunSpan, Seconds, StationId } from '../../model/types'
import { budgetAt, comesFrom, gathersAt, goesTo, hoursAt, lenderOf, officeOpenAt, opensAt, shiftsOf, workersAt } from '../engine'
import type { FactoryGraph, RunReader, Shift, Station } from '../engine'
import { outOf } from '../engine/graph'
import { hopTarget, itemIndexer, recordEnd } from '../engine/measures'
import { grown, ListsById, PlaceLists } from '../engine/placeLists'
import { budgetWatches } from '../engine/problems'
import { servedBy, THRESHOLDS } from '../findings'
import type { Stop, Wait, WaitCause, WaitEnd, Waiting } from './types'

/*
 * The reader of what work waits for (ai-factory-toc.md, T2.1, T2.3 and T9.1). The record never names what work
 * waits for: it says where an item stands, since when, until when, and one word. Everything else is worked out
 * here, from the record and the drawing, and nowhere else: every piece of work that stands still at a moment is
 * followed to the end of its chain, by the rows of T2.3.
 *
 * HOW A CHAIN IS FOLLOWED. Each stretch of time in which an item stands still is a span of the record (a wait, or
 * a hold with its reason). Link by link, eight at the most:
 * - in line at a shape: the shape itself, `closed` when its hours say so at that moment (a change included), else
 *   `full`; a full shape is the end while any of its places is at work, and when every place is kept by work
 *   that itself waits, the chain goes on to what that work waits for;
 * - in a waiting place: whoever serves it, by the work's next hop in the record, else `servedBy`; then as above;
 * - held for a machine: the lender is the engine's own reading (`lenderOf`); every unit is out when the holds
 *   for it are more than the units in force less those in use (H > L - V), and the L - V holds that end first
 *   are the ones whose unit only starts: nothing is in their way but time;
 * - an ask: a caller that lets go is held for an answer, one that keeps its place is recorded as working and is
 *   read from its call; either way the chain goes to where the call stands now, and on from there: where the
 *   ask stands still, or, while it is being answered, where somebody is at work on it (inside a closed shape it
 *   went into, the shape there that has it, not the doorway);
 * - held for the other parts: the part that reaches the join last, where it stands, with its own cause, by its
 *   hand-offs: those the record has, and where the record does not bring it to the join, those the drawing has
 *   that the shapes on the way can take;
 * - a batch, a timer, a crash: the shape itself;
 * - the budget: nothing is held; the shapes that are stopped wait for the shape that holds the budget.
 *
 * ONE STOP A SHAPE (T2.2). A shape that holds work up is one stop, whatever chains end there, and so is the
 * doorway of a closed shape for everything inside it: the cause most of the work has. A budget turns work away
 * and holds none, so it is the stop of its shape (or of the doorway it is spent inside) only while no work
 * stands still for that shape.
 *
 * THE INDEX. One a record, kept here in a WeakMap keyed by the record object (the record gains no field): the
 * spans of each item in order, its units, its calls, and the spans that are not hops with a mark at every so many
 * of them. It is keyed by the place of a span in the record, which does not change once the span is written, and
 * it never keeps the end of a span: a span still open is read anew at every moment asked. So a record that grows
 * is indexed from where the index stopped, never again from its start. A moment then costs the spans under way
 * at it, not the record.
 *
 * WHICH SPANS LIVE ACROSS A MARK. Each span that is not a hop is written down once, however many marks it lives
 * across, so the index takes steps in line with the record also where most of its work waits at once. While its
 * end may still lie past the last mark it stands in one list, in the record's order. Once it has ended before
 * the last mark it is filed under the marks it lived across: in a tree over the marks, in the fewest lists that
 * cover them (two a level at the most). A moment reads the first list up to its mark and the lists that cover
 * its mark, one a level.
 */

/** A chain is this many links at the most (T2.1). */
const LINKS = 8
/** How many asks deep a chain is followed before it is given up: far past the eight links that are told. */
const DEEPEST = 32
/** Every so many spans that are not hops, the index sets a mark: a moment reads on from the mark before it. */
const EVERY = 256
/** How a visit leaves a shape whose zone is over budget: the engine's own outcome (R15). */
const OVER_BUDGET = 'overBudget'
/** The third mark of a budget says it is spent whole (the engine leaves three: 50, 80, 100%). */
const SPENT_MARK = 3
/** How many pieces of work the front of a wait names (`Wait.first`): a card names three (T6.3). */
const FRONT = 3

/** One link of a chain: the connector travelled, null where no connector ties the two, and the shape it leads to. */
interface Step {
  link: LinkId | null
  to: StationId
}

/** What one item that stands still waits for, as it is followed. */
interface Chain {
  /** Why it stands still where it stands. */
  cause: WaitCause
  line: boolean
  keeps: StationId[]
  steps: readonly Step[]
  /** The cause at the end of the chain; null: nothing is in the way but time, and the last step is where somebody is at work. */
  stop: WaitCause | null
  /** The span whose end says when the wait ends (its place among the spans). */
  last: number
  guess: boolean
  /** Since when, where that is not the start of the span that stands still (an asker: since its ask left). */
  since?: Seconds
  /** Where it stands: the size of the batch it is held for; at a join, the parts of the piece of work in all. */
  of?: number
  /** At a join: the parts of the piece of work that are still to come. */
  missing?: number
}

/** What a line at a shape waits for. */
interface Door {
  cause: 'full' | 'closed'
  steps: readonly Step[]
  stop: WaitCause | null
  guess: boolean
}

interface Index {
  graph: FactoryGraph
  /** How many items and spans of the record are in it. */
  items: number
  spans: number
  /** How many items at the head of the record have their place as their id (see `ListsById`). */
  idsAtPlaces: number
  /** By the place of an item: its own spans (not the units it holds), its units, its calls, each in the record's order. */
  own: PlaceLists
  units: PlaceLists
  calls: PlaceLists
  /** By the place of a span that is one of an item's own: the place of that item, plus one. */
  owner: Int32Array
  /** By piece of work: the places of its items, calls included. */
  cases: ListsById
  /** The spans that are not hops, in the record's order. */
  still: number[]
  /** When every `EVERY`th of them starts: the marks. */
  marks: Seconds[]
  /** The places in `still` of those whose end may lie past the last mark, in the record's order. */
  unfiled: number[]
  /** Those that ended before the last mark and lived across a mark. By level: a list for each stretch of two to the level marks that a span lived across whole. */
  across: Array<Map<number, number[]>>
  /** The visits that left as over budget: when, where, and whose. */
  refused: Array<{ time: Seconds; at: StationId; case: number }>
  /** The waits that were open when they were indexed: one of them may yet end as over budget (the one thing written to a span after its end). */
  pending: number[]
  /** The scenario's changes at a shape, read once. */
  shifts: Map<StationId, Shift[]>
  /** The engine's reading of who lends a machine, for the record as long as it was when it was asked. */
  lender: ((span: number) => StationId | undefined) | null
  lenderSpans: number
  /** The drawing's hand-offs from one shape to another, as they were asked for: the drawing of an index does not change. */
  drawn: Map<string, readonly Step[] | null>
}

const indexes = new WeakMap<FactoryRun, Index>()
/** How many indexes were made from nothing, in all: a test holds that a record that grows makes one. */
let made = 0

/** How many times an index was made from nothing since the module loaded: for the test of the row of 5.5. */
export function indexesMade(): number {
  return made
}

function newIndex(graph: FactoryGraph): Index {
  made++
  return { graph, items: 0, spans: 0, idsAtPlaces: 0, own: new PlaceLists(true), units: new PlaceLists(), calls: new PlaceLists(), owner: new Int32Array(0), cases: new ListsById(), still: [], marks: [], unfiled: [], across: [], refused: [], pending: [], shifts: new Map(), lender: null, lenderSpans: -1, drawn: new Map() }
}

/** The index of a record, extended by what the record has gained since it was last asked. */
function indexOf(run: FactoryRun, graph: FactoryGraph, place: (id: number) => number): Index {
  let ix = indexes.get(run)
  // Another drawing, or a record that has become shorter (it is not the record that was indexed): from nothing.
  if (!ix || ix.graph !== graph || run.spans.length < ix.spans || run.items.length < ix.items) {
    ix = newIndex(graph)
    indexes.set(run, ix)
  }
  const items = run.items
  const spans = run.spans
  for (let k = ix.items; k < items.length; k++) {
    const item = items[k]
    if (ix.idsAtPlaces === k && item.id === k) ix.idsAtPlaces = k + 1
    ix.cases.add(item.case, k, ix.idsAtPlaces)
    if (item.call && item.parent !== null) {
      const caller = place(item.parent)
      if (caller >= 0 && caller < k) ix.calls.add(caller, k)
    }
  }
  ix.items = items.length
  const edge = recordEnd(run)
  const growing = isGrowing(run)
  const marksBefore = ix.marks.length
  // The waits that were open the last time: how each ended is written when it ends (R15: the budget ran out while it waited).
  if (ix.pending.length > 0) {
    let kept = 0
    for (let p = 0; p < ix.pending.length; p++) {
      const i = ix.pending[p]
      const span = spans[i]
      if (span.outcome === OVER_BUDGET) ix.refused.push({ time: Math.max(span.start, span.end), at: span.at, case: span.case })
      else if (growing && span.end >= edge) ix.pending[kept++] = i
    }
    ix.pending.length = kept
  }
  ix.owner = grown(ix.owner, spans.length)
  for (let i = ix.spans; i < spans.length; i++) {
    const span = spans[i]
    const k = place(span.item)
    if (k < 0 || k >= ix.items) continue
    if (span.via !== undefined) ix.units.add(k, i)
    else {
      ix.own.add(k, i)
      ix.owner[i] = k + 1
    }
    if (span.kind === 'move') continue
    if (span.outcome === OVER_BUDGET) ix.refused.push({ time: Math.max(span.start, span.end), at: span.at, case: span.case })
    else if (growing && span.kind === 'wait' && span.end >= edge) ix.pending.push(i)
    if (ix.still.length % EVERY === 0) ix.marks.push(span.start)
    ix.unfiled.push(ix.still.length)
    ix.still.push(i)
  }
  ix.spans = spans.length
  if (ix.marks.length > marksBefore) fileEnded(ix, spans, edge)
  return ix
}

/**
 * Files the spans whose end is now known to lie before the last mark. A span that is open ends at the edge of
 * the record for now, which is not before any start in it: it stays in the list, and is read anew when it is
 * asked about. So does one that ended at or after the last mark: a mark that is still to come may start before
 * its end.
 */
function fileEnded(ix: Index, spans: readonly RunSpan[], edge: Seconds): void {
  const last = ix.marks[ix.marks.length - 1]
  let kept = 0
  for (let u = 0; u < ix.unfiled.length; u++) {
    const q = ix.unfiled[u]
    const end = spans[ix.still[q]].end
    if (end >= edge || end >= last) ix.unfiled[kept++] = q
    else fileAcross(ix, ix.still[q], Math.floor(q / EVERY) + 1, marksBy(ix.marks, end))
  }
  ix.unfiled.length = kept
}

/** How many marks start at or before a moment. */
function marksBy(marks: readonly Seconds[], time: Seconds): number {
  let low = 0
  let high = marks.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (marks[middle] <= time) low = middle + 1
    else high = middle
  }
  return low
}

/** Files a span under the marks from `from` up to, not with, `to`: the stretches of two to the level marks that lie whole among them, the widest that fit. */
function fileAcross(ix: Index, span: number, from: number, to: number): void {
  for (let level = 0, low = from, high = to; low < high; level++, low >>= 1, high >>= 1) {
    if (level === ix.across.length) ix.across.push(new Map())
    if (low & 1) add(ix.across[level], low++, span)
    if (high & 1) add(ix.across[level], --high, span)
  }
}

/** The spans before a mark that may be under way at it or after it, in the record's order. */
function livedAcross(ix: Index, mark: number): number[] {
  const found: number[] = []
  const first = mark * EVERY
  for (let u = 0; u < ix.unfiled.length && ix.unfiled[u] < first; u++) found.push(ix.still[ix.unfiled[u]])
  const unfiled = found.length
  for (let level = 0; level < ix.across.length; level++) {
    const filed = ix.across[level].get(mark >> level)
    if (filed) for (let f = 0; f < filed.length; f++) found.push(filed[f])
  }
  return found.length > unfiled ? found.sort((a, b) => a - b) : found
}

/** Everything a moment is read with. */
interface Moment {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  ix: Index
  place: (id: number) => number
  time: Seconds
  /** The moment the record reaches. */
  edge: Seconds
  /** The record is still being worked out: the engine makes its totals when the run is done. */
  growing: boolean
  /** By shape: the spans under way that have one of its places (at work; held for a machine or after a crash). */
  seats: Map<StationId, number[]>
  /** By the shape that lends: its units in use. */
  inUse: Map<StationId, number[]>
  /** The waits and holds under way. */
  stands: number[]
  /** The holds for a machine whose unit only starts; null until asked. */
  starting: Set<number> | null
  doors: Map<StationId, Door>
  closed: Map<StationId, boolean>
  /** The first link of a chain and what follows it, as one list, for the work that stands at one shape for one thing. */
  ways: Map<string, { more: readonly Step[]; steps: readonly Step[] }>
}

/** True while a record is still being worked out: it has work in it and no totals yet (the engine makes them when the run is done). */
function isGrowing(run: FactoryRun): boolean {
  return run.items.length > 0 && run.totals.started === 0
}

/** True for a span that is still under way where the record ends. */
function isOpen(m: Moment, i: number): boolean {
  const span = m.run.spans[i]
  if (span.end < m.edge) return false
  const k = m.place(span.item)
  if (k < 0 || m.run.items[k].ended !== null) return false
  if (span.via !== undefined) return true
  if (span.kind === 'move') return false
  if (m.ix.own.last(k) === i) return true
  return span.kind === 'work' && m.graph.stations.get(span.at)?.inner !== undefined
}

/** True when a span is under way at the moment asked about. */
function underWay(m: Moment, i: number): boolean {
  const span = m.run.spans[i]
  return span.start <= m.time && (m.time < span.end || isOpen(m, i))
}

/** How many of a list of spans, in the record's order, start at or before a moment. */
function startedBy(spans: readonly RunSpan[], list: readonly number[], time: Seconds): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (spans[list[middle]].start <= time) low = middle + 1
    else high = middle
  }
  return low
}

function add<K>(map: Map<K, number[]>, key: K, value: number): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function momentOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, time: Seconds): Moment {
  const place = itemIndexer(run)
  const ix = indexOf(run, graph, place)
  const edge = recordEnd(run)
  const m: Moment = {
    run,
    graph,
    reader,
    ix,
    place,
    time: Math.min(Math.max(Number.isFinite(time) ? time : 0, 0), edge),
    edge,
    growing: isGrowing(run),
    seats: new Map(),
    inUse: new Map(),
    stands: [],
    starting: null,
    doors: new Map(),
    closed: new Map(),
    ways: new Map(),
  }
  const spans = run.spans
  const count = startedBy(spans, ix.still, m.time)
  if (count === 0) return m
  const block = Math.floor((count - 1) / EVERY)
  const see = (i: number): void => {
    if (!underWay(m, i)) return
    const span = spans[i]
    if (span.via !== undefined) return add(m.inUse, span.at, i)
    if (span.kind === 'work') return add(m.seats, span.at, i)
    // Held for a machine or after a crash, the work has a place of its shape and keeps it.
    if (span.kind === 'hold' && (span.reason === 'machine' || span.reason === 'crash')) add(m.seats, span.at, i)
    m.stands.push(i)
  }
  for (const i of livedAcross(ix, block)) see(i)
  for (let q = block * EVERY; q < count; q++) see(ix.still[q])
  return m
}

function shiftsAt(m: Moment, station: Station): Shift[] {
  let shifts = m.ix.shifts.get(station.id)
  if (!shifts) m.ix.shifts.set(station.id, (shifts = shiftsOf(station, m.run)))
  return shifts
}

/** True when a shape is outside its hours, or closed by a change, at the moment asked about. */
function closedAt(m: Moment, id: StationId): boolean {
  let closed = m.closed.get(id)
  if (closed === undefined) {
    const station = m.graph.stations.get(id)
    if (!station) closed = false
    else {
      const hours = hoursAt(station, shiftsAt(m, station), m.time)
      closed = hours === 'closed' || (hours === 'office' && !officeOpenAt(m.run, m.graph.office, m.time))
    }
    m.closed.set(id, closed)
  }
  return closed
}

/** How many a shape handles at once at the moment asked about, the scenario's changes counted; 0: no limit. */
function limitAt(m: Moment, id: StationId): number {
  const station = m.graph.stations.get(id)
  return station ? workersAt(station, shiftsAt(m, station), m.time) : 0
}

/** The span after a span among an item's own spans: -1 after the last of them, and for a span that is not one of them. */
function ownAfter(m: Moment, k: number, i: number): number {
  return m.ix.owner[i] === k + 1 ? m.ix.own.next(i) : -1
}

/** The last of an item's own spans that starts at or before the moment asked about; -1 where none does. */
function startedLast(m: Moment, k: number): number {
  const spans = m.run.spans
  let i = m.ix.own.last(k)
  while (i >= 0 && spans[i].start > m.time) i = m.ix.own.previous(i)
  return i
}

/** The span of its own an item is in at the moment asked about; -1 when it is in none (on its way, not yet there, ended). */
function nowOf(m: Moment, k: number): number {
  const i = startedLast(m, k)
  return i >= 0 && underWay(m, i) ? i : -1
}

/** Where an item's next hop after one of its spans leads, as the record has it. */
function nextHop(m: Moment, k: number, i: number): Step | null {
  const after = ownAfter(m, k, i)
  const next = after >= 0 ? m.run.spans[after] : undefined
  if (!next || next.kind !== 'move') return null
  const to = hopTarget(next, m.run.items[k], m.graph)
  return to === undefined ? null : { link: next.at, to }
}

/** Where the work of a span is next, as the record has it: the shape its next hop leads to, or the shape of its next span. */
function nextPlace(m: Moment, i: number): StationId | null {
  const span = m.run.spans[i]
  const k = m.place(span.item)
  if (k < 0) return null
  const after = ownAfter(m, k, i)
  const next = after >= 0 ? m.run.spans[after] : undefined
  if (!next) return null
  if (next.kind !== 'move') return next.at
  return hopTarget(next, m.run.items[k], m.graph) ?? null
}

/**
 * The connector of a role that leads from one shape to another, as a run reads the drawing (the engine's `outOf`
 * and `goesTo`: a shape inside hands work on, or takes its unit, by a connector of the shape it is inside where
 * that connector says so, and a connector may say which shape inside its end it leads to); null when the drawing
 * has none.
 */
function linkBetween(m: Moment, from: StationId, to: StationId, role: 'flows' | 'uses'): LinkId | null {
  const station = m.graph.stations.get(from)
  if (!station) return null
  let door: LinkId | null = null
  for (const id of outOf(m.graph.links, station, role)) {
    const link = m.graph.links.get(id)
    if (!link) continue
    if (goesTo(link) === to) return id
    // It goes in at a shape inside the one asked for: it ties the two all the same.
    if (door === null && link.to === to) door = id
  }
  return door
}

/**
 * True for a hand-off its shape can take work on by, as far as the drawing says (the engine's R10 and R11): a
 * shape that lists outcomes leaves with one of them, by the hand-offs that ask for it and, where none asks for
 * it and it is not a bad one, by those that ask for none. A shape that lists none may leave with what its parts
 * agreed on or what its call answered: any of its hand-offs may be taken. `on`: the outcome the hand-off asks for.
 */
function mayTake(graph: FactoryGraph, owner: Station, on: string, flows: readonly LinkId[]): boolean {
  const gives = Object.keys(owner.outcomes).filter((name) => owner.outcomes[name] > 0)
  if (gives.length === 0) return true
  if (on !== '') return gives.includes(on)
  return gives.some((name) => !isBadOutcome(name) && !flows.some((id) => graph.links.get(id)?.on === name))
}

/**
 * The fewest hand-offs of the drawing that lead from one shape to another, as a run reads them (from a shape
 * inside that has no way on, work goes on by the hand-offs of the shape it is inside), however many they are: a
 * chain is cut to its eight links where it is told. `taken`: only by hand-offs their shape can take work on by.
 * The steps of a chain, from the far shape back, against the arrow; null where none lead there.
 */
function drawnWay(graph: FactoryGraph, from: StationId, to: StationId, taken: boolean): Step[] | null {
  const { stations, links } = graph
  /** By the shape reached: the hand-off that led there and the shape it was taken from. */
  const came = new Map<StationId, Step>()
  let edge: StationId[] = from === to || !stations.has(from) ? [] : [from]
  // Every shape is reached once, so the search ends by itself.
  while (edge.length > 0 && !came.has(to)) {
    const next: StationId[] = []
    for (const at of edge) {
      let owner = stations.get(at)
      while (owner) {
        const flows = outOf(links, owner, 'flows')
        for (const id of flows) {
          const link = links.get(id)
          if (!link || (taken && !mayTake(graph, owner, link.on, flows))) continue
          const reached = link.to === to ? to : goesTo(link)
          if (reached === from || came.has(reached)) continue
          came.set(reached, { link: id, to: at })
          next.push(reached)
        }
        if (flows.length > 0 || owner.parent === null) break
        owner = stations.get(owner.parent)
      }
    }
    edge = next
  }
  if (!came.has(to)) return null
  const way: Step[] = []
  for (let at = to; at !== from; at = way[way.length - 1].to) way.push(came.get(at) as Step)
  return way
}

/**
 * The hand-offs the drawing has from one shape to another, for a part the record does not bring there: the
 * fewest by which the shapes on the way can take work on (a hand-off that asks for an outcome its shape never
 * gives is no way of the part's, however short); only where no such way leads there, the fewest of any. Null
 * where none lead there.
 */
function handOffs(m: Moment, from: StationId, to: StationId): readonly Step[] | null {
  const key = `${from}>${to}`
  const known = m.ix.drawn.get(key)
  if (known !== undefined) return known
  const way = drawnWay(m.graph, from, to, true) ?? drawnWay(m.graph, from, to, false)
  m.ix.drawn.set(key, way)
  return way
}

const NO_STEPS: readonly Step[] = []

/** A first link and what follows it, as one list: the same list for all the work that stands at one shape for one thing at a moment. */
function wayTo(m: Moment, at: StationId, link: LinkId | null, to: StationId, more: readonly Step[]): readonly Step[] {
  const key = `${at}|${link ?? ''}|${to}`
  const known = m.ways.get(key)
  if (known && known.more === more) return known.steps
  const steps = [{ link, to }, ...more]
  if (!known) m.ways.set(key, { more, steps })
  return steps
}

/**
 * True for a wait that is no wait for anything: work that rests after its own visit while a story tells another
 * part first (T2.1: never told). The record has it as a wait at the shape whose work it has already had.
 */
function restsAfterVisit(m: Moment, k: number, i: number): boolean {
  const spans = m.run.spans
  for (let b = m.ix.owner[i] === k + 1 ? m.ix.own.previous(i) : -1; b >= 0; b = m.ix.own.previous(b)) {
    const before = spans[b]
    if (before.kind === 'move') return false
    if (before.kind === 'work' && before.at === spans[i].at) return true
  }
  return false
}

/**
 * What a piece of work keeps while it waits: its place, then the lenders of the units it has. `place`: it is
 * recorded as working there, so its place is kept whatever the shape; otherwise (held for a machine, after a
 * crash) the place counts where the shape has a limit: a place somebody else could want.
 */
function keepsOf(m: Moment, k: number, at: StationId, place = false): StationId[] {
  const keeps: StationId[] = place || limitAt(m, at) > 0 ? [at] : []
  for (let unit = m.ix.units.first(k); unit >= 0; unit = m.ix.units.next(unit)) {
    if (!underWay(m, unit)) continue
    const lender = m.run.spans[unit].at
    if (!keeps.includes(lender)) keeps.push(lender)
  }
  return keeps
}

/**
 * The machine's rule (T2.1). The engine takes a unit, lets it start, and only then writes the span that shows
 * it in use, and the hold of the visiting work covers both. So with L the units a lender has in force, V those
 * in use and H the holds for it, every unit is out when H > L - V, and the L - V holds that end first are the
 * ones whose unit only starts.
 */
function startingHolds(m: Moment): Set<number> {
  if (m.starting) return m.starting
  const starting = new Set<number>()
  m.starting = starting
  const spans = m.run.spans
  const lender = lenderAt(m)
  const held = new Map<StationId, number[]>()
  for (const i of m.stands) {
    if (spans[i].kind !== 'hold' || spans[i].reason !== 'machine') continue
    const from = lender(i)
    if (from === undefined) starting.add(i)
    else add(held, from, i)
  }
  for (const [from, holds] of held) {
    const limit = limitAt(m, from)
    const free = limit <= 0 ? holds.length : Math.max(0, limit - (m.inUse.get(from)?.length ?? 0))
    if (free === 0) continue
    const ends = (i: number): number => (isOpen(m, i) ? Infinity : spans[i].end)
    holds.sort((a, b) => ends(a) - ends(b) || spans[a].start - spans[b].start || a - b)
    for (let n = 0; n < free && n < holds.length; n++) starting.add(holds[n])
  }
  return starting
}

/** The engine's reading of which shape lends the machine a hold waits for: asked again when the record has grown. */
function lenderAt(m: Moment): (span: number) => StationId | undefined {
  const ix = m.ix
  if (ix.lender === null || ix.lenderSpans !== m.run.spans.length) {
    ix.lender = lenderOf(m.run, m.graph)
    ix.lenderSpans = m.run.spans.length
  }
  return ix.lender
}

/** What a line at a shape waits for: the shape, closed or full; or, when every place is kept by work that itself waits, what that work waits for. */
function doorOf(m: Moment, id: StationId, depth: number, trail: Set<StationId>): Door {
  const whole = trail.size === 0
  if (whole) {
    const known = m.doors.get(id)
    if (known) return known
  }
  const door = readDoor(m, id, depth, trail)
  if (whole) m.doors.set(id, door)
  return door
}

function readDoor(m: Moment, id: StationId, depth: number, trail: Set<StationId>): Door {
  if (closedAt(m, id)) return { cause: 'closed', steps: [], stop: 'closed', guess: false }
  const limit = limitAt(m, id)
  const seats = m.seats.get(id) ?? []
  // A place is free, or the shape has no limit: nothing is in the way but time.
  if (limit <= 0 || seats.length < limit) return { cause: 'full', steps: [], stop: null, guess: false }
  if (depth < LINKS && !trail.has(id)) {
    trail.add(id)
    const chains: Chain[] = []
    for (const seat of seats) {
      const chain = keeperOf(m, seat, id, depth + 1, trail)
      // One of its places is at work, or waits for nothing elsewhere: the shape is the end of the chain.
      if (chain === null || chain.stop === null || chain.steps.length === 0 || chain.steps[chain.steps.length - 1].to === id) {
        chains.length = 0
        break
      }
      chains.push(chain)
    }
    trail.delete(id)
    if (chains.length > 0) {
      // Where most of the work that has the places waits; the one that has waited longest among equals.
      const votes = new Map<StationId, number>()
      let best = chains[0]
      for (const chain of chains) {
        const end = chain.steps[chain.steps.length - 1].to
        const n = (votes.get(end) ?? 0) + 1
        votes.set(end, n)
        if (n > (votes.get(best.steps[best.steps.length - 1].to) ?? 0)) best = chain
      }
      return { cause: 'full', steps: best.steps, stop: best.stop, guess: best.guess }
    }
  }
  return { cause: 'full', steps: [], stop: 'full', guess: false }
}

/** What the work that has a place of a shape waits for; null when it is at work. `seat`: its span there. */
function keeperOf(m: Moment, seat: number, at: StationId, depth: number, trail: Set<StationId>): Chain | null {
  const spans = m.run.spans
  const span = spans[seat]
  if (span.kind === 'hold') return span.reason === 'machine' ? follow(m, seat, depth, trail) : null
  const k = m.place(span.item)
  if (k < 0) return null
  const now = nowOf(m, k)
  if (now < 0) return null
  const here = spans[now]
  if (here.kind === 'work') return asks(m, k, here.at, depth, trail)
  if (here.kind === 'move') return null
  const chain = follow(m, now, depth, trail)
  if (chain === null || here.at === at) return chain
  // It stands still in the diagram inside the shape: no connector ties the doorway to where it stands.
  return { ...chain, steps: [{ link: null, to: here.at }, ...chain.steps] }
}

/**
 * The hops an item has made up to one of its spans: the way an ask travelled to where it stands. A hop into a
 * closed shape leads to its doorway, and the ask is then in the diagram inside: the way ends at the shape there
 * that has it, with no connector between the doorway and that shape (as for work that has a place of a closed
 * shape and stands still inside it), so that a chain ends where the ask stands or is being answered (T2.3), and
 * never at a doorway on its way.
 */
function wayOf(m: Moment, k: number, upTo: number): Step[] {
  const spans = m.run.spans
  const way: Step[] = []
  for (let i = m.ix.own.first(k); i >= 0 && i < upTo; i = m.ix.own.next(i)) {
    const span = spans[i]
    if (span.kind !== 'move') continue
    const to = hopTarget(span, m.run.items[k], m.graph)
    if (to !== undefined) way.push({ link: span.at, to })
  }
  const here = spans[upTo]
  const door = way.length > 0 ? way[way.length - 1].to : null
  if (door !== null && here.kind !== 'move' && here.at.startsWith(`${door}/`)) way.push({ link: null, to: here.at })
  return way
}

/** A call of an item that is out at the moment asked about, with the span it is in: the first that `takes`. */
function callOut(m: Moment, k: number, takes: (call: number, span: number) => boolean): void {
  const items = m.run.items
  for (let call = m.ix.calls.first(k); call >= 0; call = m.ix.calls.next(call)) {
    const item = items[call]
    if (item.born > m.time) break
    if (item.ended !== null && item.ended <= m.time) continue
    if (takes(call, nowOf(m, call))) return
  }
}

/**
 * What work that is recorded as working waits for: an ask of its visit that is out and itself stands still, or
 * whose own ask does. Null when no ask of it stands still: it works, or somebody is at work on its ask.
 */
function asks(m: Moment, k: number, at: StationId, depth: number, trail: Set<StationId>): Chain | null {
  // A chain longer than eight links is cut where it is told; asks that lead round in a circle end here.
  if (depth > DEEPEST) return null
  const spans = m.run.spans
  let found: Chain | null = null
  callOut(m, k, (call, now) => {
    if (now < 0) return false
    const here = spans[now]
    const sub = here.kind === 'work' ? asks(m, call, here.at, depth + 1, trail) : here.kind === 'move' ? null : follow(m, now, depth + 1, trail)
    if (sub === null) return false
    found = { cause: 'answer', line: false, keeps: keepsOf(m, k, at, true), steps: [...wayOf(m, call, now), ...sub.steps], stop: sub.stop, last: sub.last, guess: sub.guess, since: m.run.items[call].born }
    return true
  })
  return found
}

/**
 * The way to where somebody is at work on an ask now (T2.1: the chain goes to where the call stands now, and on
 * from there): the calls it travelled, each call's way joined to the next, as `asks` joins them where the ask
 * stands still. A call that keeps its place while a call of its own is out is recorded as working, and the
 * answer is being worked on further on: the tool an ask goes through is on the way, not its end. Null: no call
 * of the item is out.
 */
function answering(m: Moment, k: number, depth: number): Step[] | null {
  const spans = m.run.spans
  let way: Step[] | null = null
  callOut(m, k, (call, now) => {
    const here: Step[] = now < 0 ? [] : wayOf(m, call, now)
    const more = now >= 0 && spans[now].kind === 'work' && depth < DEEPEST ? answering(m, call, depth + 1) : null
    way = more === null ? here : [...here, ...more]
    return true
  })
  return way
}

/** True where splits lie inside one another in a piece of work: a copy of a copy. Which part a join waits for is then a guess. */
function splitsNest(m: Moment, caseId: number): boolean {
  const items = m.run.items
  for (let k = m.ix.cases.first(caseId); k >= 0; k = m.ix.cases.next(k)) {
    const item = items[k]
    if (item.call || item.parent === null) continue
    const from = m.place(item.parent)
    if (from >= 0 && !items[from].call && items[from].parent !== null) return true
  }
  return false
}

/** Held for the other parts: the part that reaches the join last, where it stands, with its own cause (T2.3). */
function partsOf(m: Moment, k: number, i: number, depth: number, trail: Set<StationId>): Chain {
  const spans = m.run.spans
  const items = m.run.items
  const span = spans[i]
  const join = span.at
  const guess = splitsNest(m, span.case)
  /** The part that reaches the join last, as the record has it; and the first that never does, for when none does. */
  let slowest = -1
  let comes = -Infinity
  let never = -1
  /** The part's hops from where it is to the join, as the record has them. */
  let hops: number[] = []
  /** The parts held here, this one included; those the record brings here; those it never does: still in the factory where it ends, or ended elsewhere. */
  let held = 1
  let coming = 0
  let astray = 0
  let gone = 0
  for (let other = m.ix.cases.first(span.case); other >= 0; other = m.ix.cases.next(other)) {
    const item = items[other]
    if (other === k || item.call || item.born > m.time || (item.ended !== null && item.ended <= m.time)) continue
    const now = nowOf(m, other)
    // A part that is held at this join too has come.
    if (now >= 0 && spans[now].at === join && spans[now].kind === 'hold' && spans[now].reason === 'parts') {
      held++
      continue
    }
    let arrives = Infinity
    const way: number[] = []
    // From its first span that has not started.
    const started = now >= 0 ? now : startedLast(m, other)
    for (let ahead = started >= 0 ? m.ix.own.next(started) : m.ix.own.first(other); ahead >= 0; ahead = m.ix.own.next(ahead)) {
      const next = spans[ahead]
      if (next.kind !== 'move') continue
      way.push(ahead)
      if (hopTarget(next, item, m.graph) === join) {
        arrives = next.start
        break
      }
    }
    if (arrives === Infinity) {
      if (never < 0) never = other
      if (item.ended === null) astray++
      else gone++
      continue
    }
    coming++
    if (arrives > comes) {
      comes = arrives
      slowest = other
      hops = way
    }
  }
  // A part the record never brings here is the one only when none comes: it stands where it can go no further.
  if (slowest < 0) slowest = never
  // How many are still to come: the parts the record brings here, and while the hold is open where
  // the record ends, those still in the factory there; where it brings none, the parts it was held for meanwhile.
  const missing = coming + (isOpen(m, i) ? astray : 0) || astray + gone
  const none: Chain = { cause: 'parts', line: false, keeps: [], steps: [], stop: 'parts', last: i, guess, ...(missing > 0 ? { of: held + missing, missing } : {}) }
  // No part is still on its way: what it is held for never comes.
  if (slowest < 0) return none
  const now = nowOf(m, slowest)
  if (now < 0) return { ...none, stop: null }
  const here = spans[now]
  // From the join back to where that part is: its hand-offs, against the arrow, as the record has them.
  const hopped: Step[] = []
  for (let n = hops.length - 1; n >= 0; n--) {
    const link = m.graph.links.get(spans[hops[n]].at)
    if (link) hopped.push({ link: link.id, to: comesFrom(link) })
  }
  // Where the record does not bring the part here (it never comes; the record ends first, or is still being
  // worked out), the hand-offs the drawing has from where it stands, so that what is told half way is told
  // whole; an arc only where no connector ties the two (T2.2, T2.3).
  const tied = hopped.length > 0 && hopped[hopped.length - 1].to === here.at
  const back: readonly Step[] = tied ? hopped : ((here.kind === 'move' ? null : handOffs(m, here.at, join)) ?? [{ link: null, to: here.at }])
  if (here.kind === 'work' || here.kind === 'move') {
    // Somebody is at work on it, unless it keeps its place while an ask of its own stands still.
    const sub = here.kind === 'work' && depth < LINKS ? asks(m, slowest, here.at, depth + 1, trail) : null
    if (sub === null) return { ...none, steps: back, stop: null }
    return { ...none, steps: [...back, ...sub.steps], stop: sub.stop, last: sub.last, guess: guess || sub.guess }
  }
  const sub = depth < LINKS ? follow(m, now, depth + 1, trail) : null
  if (sub === null) return { ...none, steps: back, stop: null }
  return { ...none, steps: [...back, ...sub.steps], stop: sub.stop ?? null, last: sub.last, guess: guess || sub.guess }
}

/** Follows one item that stands still to the end of its chain. `i`: the wait or the hold it is in. Null: it waits for nothing (it rests). */
function follow(m: Moment, i: number, depth: number, trail: Set<StationId>): Chain | null {
  const span = m.run.spans[i]
  const at = span.at
  const k = m.place(span.item)
  if (k < 0) return null
  const self = (cause: WaitCause, keeps: StationId[] = []): Chain => ({ cause, line: false, keeps, steps: [], stop: cause, last: i, guess: false })
  /** In line for a place of this shape. */
  const inLine = (): Chain => {
    const door = doorOf(m, at, depth, trail)
    return { cause: door.cause, line: true, keeps: [], steps: door.steps, stop: door.stop ?? 'full', last: i, guess: door.guess }
  }
  if (span.kind === 'wait') {
    if (restsAfterVisit(m, k, i)) return null
    const station = m.graph.stations.get(at)
    if (station?.role !== 'wait') return inLine()
    // A waiting place: whoever serves it, by the work's next hop; for work still open the one reading of "for".
    const next = nextHop(m, k, i)
    const to = next?.to ?? servedBy(m.run, m.graph, at)
    if (to === null) return { cause: 'full', line: true, keeps: [], steps: [], stop: 'full', last: i, guess: false }
    const door = doorOf(m, to, depth + 1, trail)
    return { cause: door.cause, line: true, keeps: [], steps: wayTo(m, at, next?.link ?? linkBetween(m, at, to, 'flows'), to, door.steps), stop: door.stop, last: i, guess: door.guess }
  }
  switch (span.reason) {
    case 'machine': {
      const from = lenderAt(m)(i)
      const keeps = keepsOf(m, k, at)
      if (from === undefined) return { cause: 'machine', line: false, keeps, steps: [], stop: null, last: i, guess: false }
      const stop = startingHolds(m).has(i) ? null : closedAt(m, from) ? 'closed' : 'machine'
      return { cause: 'machine', line: false, keeps, steps: wayTo(m, at, linkBetween(m, at, from, 'uses'), from, NO_STEPS), stop, last: i, guess: false }
    }
    case 'answer': {
      // It let go of its place: it keeps nothing while its ask is out.
      const asked = asks(m, k, at, depth, trail)
      if (asked) return { ...asked, keeps: [], since: undefined }
      // Somebody is answering now: the way ends where they are at work on it, past a tool the ask went through
      // that keeps its place meanwhile. (Worked out without each call, the record does not say where the ask is.)
      const way = answering(m, k, 0) ?? (m.run.detail === 'light' ? [] : null)
      if (way !== null) return { cause: 'answer', line: false, keeps: [], steps: way, stop: null, last: i, guess: false }
      // The answer is in: it waits for a place of its own again.
      return inLine()
    }
    case 'parts':
      return partsOf(m, k, i, depth, trail)
    case 'batch': {
      // How many it gathers into one: "12 of 20".
      const station = m.graph.stations.get(at)
      const gathers = station ? gathersAt(station, shiftsAt(m, station), m.time) : 0
      return gathers > 1 ? { ...self('batch'), of: gathers } : self('batch')
    }
    case 'timer':
      return self('timer')
    case 'crash':
      return self('crash', keepsOf(m, k, at))
    case 'budget': {
      const holder = holderFor(m, at, spentHolders(m))
      return holder === null || holder === at ? self('budget') : { cause: 'budget', line: false, keeps: [], steps: [{ link: null, to: holder }], stop: 'budget', last: i, guess: false }
    }
    default:
      // Held for opening hours.
      return { cause: 'closed', line: true, keeps: [], steps: [], stop: 'closed', last: i, guess: false }
  }
}

/* ------------------------------------------------------------------- the budget */

/** The shapes whose budget the record shows spent by the moment asked about, each with when: the third mark of each. */
function spentHolders(m: Moment): Map<StationId, Seconds> {
  const said = new Map<StationId, number>()
  const spent = new Map<StationId, Seconds>()
  for (const mark of m.run.marks) {
    if (mark.time > m.time) break
    if (mark.kind !== 'budget' || mark.at === undefined) continue
    const n = (said.get(mark.at) ?? 0) + 1
    said.set(mark.at, n)
    if (n === SPENT_MARK) spent.set(mark.at, mark.time)
  }
  return spent
}

/** The shape that holds the budget a stopped shape waits for: one whose budget is spent and watches it (R15); else the one budget in force that watches it. */
function holderFor(m: Moment, id: StationId, spent: ReadonlyMap<StationId, Seconds>): StationId | null {
  for (const holder of spent.keys()) {
    const station = m.graph.stations.get(holder)
    if (station && budgetWatches(m.graph, station, id)) return holder
  }
  let only: StationId | null = null
  for (const [holder, station] of m.graph.stations) {
    if (budgetAt(station, shiftsAt(m, station), m.time) <= 0 || !budgetWatches(m.graph, station, id)) continue
    if (only !== null) return null
    only = holder
  }
  return only
}

/**
 * The budget's row of T2.3. Nothing is held (the work ends over budget): the shapes that are stopped, by the
 * reader's own reading of a shape's state, wait for the shape that holds the budget, which has turned so much
 * work away so far. A budget that is spent inside a closed shape of the diagram on the stage answers at that
 * doorway, as every other cause does (T9.1): the shapes it stops are inside the same shape, so the doorway holds
 * work up with nothing on the stage waiting for it, and `inner` says which shape inside holds the budget.
 */
function budgetAtMoment(m: Moment, scope: StationId | undefined, show: (id: StationId) => StationId, ends: WaitEnd): { waits: Wait[]; stops: Stop[] } {
  const waits: Wait[] = []
  const stops: Stop[] = []
  const spent = spentHolders(m)
  if (spent.size === 0) return { waits, stops }
  /** The shapes of a diagram that are stopped, each with the shape that holds the budget it waits for. */
  const stoppedIn = (diagram: StationId): Array<[StationId, StationId]> => {
    const found: Array<[StationId, StationId]> = []
    const frame = m.reader.frameAt({ at: 'time', time: m.time, glide: 0 }, { scope: diagram })
    for (const [node, now] of frame.stations) {
      if (now.state !== 'stopped') continue
      const id = diagram === '' ? node : `${diagram}/${node}`
      const holder = holderFor(m, id, spent)
      if (holder !== null && holder !== id) found.push([id, holder])
    }
    return found
  }
  const diagrams: StationId[] = scope !== undefined ? [scope] : ['']
  if (scope === undefined) for (const [id, station] of m.graph.stations) if (station.inner !== undefined) diagrams.push(id)
  const from = new Map<StationId, StationId[]>()
  for (const diagram of diagrams) {
    for (const [id, holder] of stoppedIn(diagram)) {
      const at = show(id)
      const end = show(holder)
      if (at === end) continue
      const list = from.get(holder)
      if (list) list.push(at)
      else from.set(holder, [at])
      waits.push({ at, cause: 'budget', line: false, cases: [], since: spent.get(holder) ?? m.time, keeps: [], end, via: [], through: [], ends, until: null, then: null, guess: false })
    }
  }
  // The budgets spent inside a closed shape of the stage's diagram: the diagram each stands in is read for whether it stops any shape there.
  if (scope !== undefined) {
    for (const holder of spent.keys()) {
      const parent = m.graph.stations.get(holder)?.parent
      if (parent === undefined || parent === null || show(holder) === holder || from.has(holder)) continue
      if (stoppedIn(parent).some(([, its]) => its === holder)) from.set(holder, [])
    }
  }
  /** One stop a shape (T2.2): two budgets that are spent inside one closed shape answer at its doorway as one. */
  const shown = new Map<StationId, { turned: Set<number>; from: Set<StationId>; whole: boolean; inner: StationId | undefined; most: number }>()
  for (const [holder, shapes] of from) {
    const station = m.graph.stations.get(holder)
    const turned = new Set<number>()
    if (station) for (const one of m.ix.refused) if (one.time <= m.time && budgetWatches(m.graph, station, one.at)) turned.add(one.case)
    const at = show(holder)
    let stop = shown.get(at)
    if (!stop) shown.set(at, (stop = { turned: new Set(), from: new Set(), whole: false, inner: undefined, most: -1 }))
    for (const piece of turned) stop.turned.add(piece)
    for (const shape of shapes) stop.from.add(shape)
    // A budget whose shape stands in no zone is the whole drawing's: everything is stopped. Not where
    // a doorway answers for it: the rest of the diagram on the stage goes on.
    if (at === holder && station?.zone === null) stop.whole = true
    // The shape inside that holds the budget: of two, the one that has turned more work away.
    if (at !== holder && turned.size > stop.most) {
      stop.inner = holder
      stop.most = turned.size
    }
  }
  for (const [at, stop] of shown) {
    stops.push({ at, cause: 'budget', cases: stop.turned.size, from: [...stop.from], has: [], ends, until: null, free: null, ...(stop.whole ? { whole: true as const } : {}), ...(stop.inner !== undefined ? { inner: stop.inner } : {}) })
  }
  return { waits, stops }
}

/* ------------------------------------------------------------------- the reader */

/** How long the visit a wait leads to takes: from its first work to its last, less the time it was held for an answer in between. */
function visitTook(m: Moment, k: number, i: number): Seconds {
  const spans = m.run.spans
  const at = spans[i].at
  let first: RunSpan | null = null
  let last: RunSpan | null = null
  let away = 0
  let since = 0
  for (let n = m.ix.owner[i] === k + 1 ? m.ix.own.next(i) : m.ix.own.first(k); n >= 0; n = m.ix.own.next(n)) {
    const span = spans[n]
    if (span.kind === 'move' || span.at !== at) break
    if (span.kind === 'work') {
      first ??= span
      last = span
      away += since
      since = 0
    } else if (first !== null && span.kind === 'hold' && span.reason === 'answer') since += Math.max(0, span.end - span.start)
  }
  return first !== null && last !== null ? Math.max(0, last.end - first.start - away) : 0
}

/** One piece of work that waits, as it is told: where, what for, and when that ends. */
interface Told {
  at: StationId
  case: number
  since: Seconds
  cause: WaitCause
  line: boolean
  keeps: readonly StationId[]
  end: StationId | null
  /** The end as the record has it, before a shape inside a closed shape answers at its doorway. */
  rawEnd: StationId | null
  stop: WaitCause | null
  via: readonly LinkId[]
  through: readonly StationId[]
  /** The way and its end, as one word: what is the same for all the work that waits at one shape for one thing. */
  way: string
  guess: boolean
  ends: WaitEnd
  until: Seconds | null
  then: StationId | null
  /** The size of the batch; at a join the parts in all, and those still to come. */
  of?: number
  missing?: number
  /** The shape inside the doorway it stands at where its chain ends. */
  inner?: StationId
}

/** A chain as it is told on the diagram on the stage: where it stands, its end, the connectors and the shapes between. */
interface Route {
  here: StationId
  end: StationId | null
  rawEnd: StationId | null
  via: readonly LinkId[]
  through: readonly StationId[]
  way: string
  /** Where the chain ends inside the closed shape whose doorway answers for where the work stands: the stage has no shape to say it by. */
  inner?: StationId
}

/** The order in which the cause of a shape that holds work up is said when its waits have several. */
const CAUSES: readonly WaitCause[] = ['closed', 'full', 'machine', 'batch', 'timer', 'crash', 'budget', 'parts', 'answer']

/**
 * T2.1. `scope`: the diagram on the stage (a shape inside a closed shape answers at its doorway); absent: every
 * shape answers for itself. `follow`: that piece of work's wait is always among `waits`. `least`: the bar, in
 * seconds of the run (THRESHOLDS.standsStill when absent): a wait is told when its whole length in the record
 * is that or more. `orVisit`: Story's second clause: a wait as long as the visit it leads to is told too. One
 * index a record, kept here in a WeakMap keyed by the record object, extended as the record grows, shared with
 * `constraintOf`.
 *
 * `Wait.end` is null where nothing is in the way but time; `through` then ends with the shape where somebody is
 * at work on what it waits for. A wait at the shape that is its own end (in line at a full or a closed shape, a
 * batch, a timer, a crash) has no `via`.
 *
 * The bar decides whether a wait is told, not how many are counted: `cases` has the pieces of work whose wait is
 * told, `standing` (of a wait and of a stop) all that stand still there for the same end, each piece once. `of`
 * is the size of the batch work is held for; at a join `of` and `missing` are the parts of the oldest piece of
 * work in all and those still to come. `first`, where some of a wait's work stands under the bar (a piece of work
 * that is not told, or an older part of one that is, where that moves the front): since when the oldest of all
 * that stand there stands, and the three oldest, each piece of work once and since its oldest part: what the
 * same wait says of itself when it is asked with no bar.
 *
 * `inner`, with `scope` alone: where the chain of a wait ends inside the closed shape the work stands in, the
 * doorway is where it stands and its end (or it has none: somebody is at work on what it waits for); `inner` is
 * then the shape inside where the chain ends, of the oldest piece of work. Mostly no
 * connector and no shape of the stage is between the two; where the chain leaves the closed shape and comes
 * into it again (an ask that goes out to a tool, whose own ask comes back in), `via` and `through` say the way
 * outside, and `inner` where inside it ends.
 */
export function waitingAt(
  run: FactoryRun,
  graph: FactoryGraph,
  reader: RunReader,
  time: Seconds,
  opts?: { scope?: StationId; follow?: number; least?: Seconds; orVisit?: boolean },
): Waiting {
  const m = momentOf(run, graph, reader, time)
  const spans = run.spans
  const items = run.items
  const least = opts?.least ?? THRESHOLDS.standsStill
  const scope = opts?.scope
  const inside = scope === undefined || scope === '' ? '' : `${scope}/`
  /** The shape that answers for one on the stage: itself, or the doorway of the closed shape it is inside. */
  const show = (id: StationId): StationId => {
    if (scope === undefined || !id.startsWith(inside)) return id
    const cut = id.indexOf('/', inside.length)
    return cut < 0 ? id : id.slice(0, cut)
  }
  const onStage = (link: LinkId): boolean => scope === undefined || (link.startsWith(inside) && link.indexOf('/', inside.length) < 0)
  /** How a wait that is still open where the record ends is said to end. */
  const open: WaitEnd = m.growing ? 'working' : run.stopped === 'stalled' ? 'never' : 'open'
  const opens = new Map<StationId, Seconds | null>()
  const opensNext = (id: StationId): Seconds | null => {
    let at = opens.get(id)
    if (at === undefined) {
      const station = graph.stations.get(id)
      at = station ? opensAt(station, run, graph, m.time) : null
      opens.set(id, at)
    }
    return at
  }

  const told: Told[] = []
  /** The routes of this moment: one for all the work that waits at one shape along one list of links. */
  const routes = new Map<readonly Step[], Map<string, Route>>()
  const routeOf = (at: StationId, steps: readonly Step[], stop: WaitCause | null): Route => {
    let known = routes.get(steps)
    if (!known) routes.set(steps, (known = new Map()))
    const key = `${at}|${stop ?? ''}`
    let route = known.get(key)
    if (route) return route
    const here = show(at)
    const seen: Step[] = []
    let before = here
    for (const step of steps) {
      const to = show(step.to)
      const link = step.link !== null && onStage(step.link) ? step.link : null
      // A link inside one doorway is not on the stage.
      if (to === before && link === null) continue
      seen.push({ link, to })
      before = to
    }
    const rawEnd = stop === null ? null : steps.length > 0 ? steps[steps.length - 1].to : at
    const end = rawEnd === null ? null : show(rawEnd)
    // A chain is at most eight links (T2.1): a longer one is told by its first eight and by its end.
    const between = seen.length - (stop === null ? 0 : 1)
    const through: StationId[] = []
    for (let n = 0; n < between && n < LINKS; n++) if (seen[n].to !== here && through[through.length - 1] !== seen[n].to) through.push(seen[n].to)
    const via: LinkId[] = []
    for (let n = 0; n < seen.length && n < LINKS; n++) {
      const link = seen[n].link
      if (link !== null) via.push(link)
    }
    // A chain that ends inside the closed shape the work stands in: the doorway answers for both, so its end is
    // the doorway itself, or nothing where somebody is at work on what it waits for, and no shape of the stage
    // says where inside that is.
    const far = stop === null ? (steps.length > 0 ? steps[steps.length - 1].to : null) : rawEnd
    const inner = far !== null && far !== here && show(far) === here ? far : undefined
    route = { here, end, rawEnd, via, through, way: `${here}|${end ?? ''}|${stop ?? ''}|${via.join(',')}|${through.join(',')}`, ...(inner !== undefined ? { inner } : {}) }
    known.set(key, route)
    return route
  }
  const tell = (at: StationId, caseId: number, since: Seconds, chain: Chain): void => {
    const stop = chain.stop
    const { here, end, rawEnd, via, through, way, inner } = routeOf(at, chain.steps, stop)
    // When it ends: where the record has the moment, or an hour says when the shape at its end opens.
    const last = chain.last
    const stillOpen = isOpen(m, last)
    let ends: WaitEnd = open
    let until: Seconds | null = null
    let then: StationId | null = null
    if (!(stillOpen && m.growing)) {
      const hour = stop === 'closed' && rawEnd !== null ? opensNext(rawEnd) : null
      if (!stillOpen) {
        ends = 'at'
        until = hour ?? Math.max(spans[last].end, spans[last].start)
        const next = nextPlace(m, last)
        then = next === null ? null : show(next)
      } else if (hour !== null) {
        ends = 'at'
        until = hour
        then = end
      }
    }
    told.push({ at: here, case: caseId, since, cause: chain.cause, line: chain.line, keeps: chain.keeps.map(show), end, rawEnd, stop, via, through, way, guess: chain.guess, ends, until, then, of: chain.of, missing: chain.missing, inner })
  }

  /** What is the same for all the work of one wait: where it stands, what for and by which way, why, what it keeps. */
  const sameWait = (way: string, cause: WaitCause, line: boolean, keeps: readonly StationId[], guess: boolean): string => `${way}|${cause}|${line ? 1 : 0}|${keeps.join(',')}|${guess ? 1 : 0}`
  /** By the end of its chain, as shown: the work that stands still under the bar. It is counted, not told. */
  const under = new Map<StationId, Set<number>>()
  /** The same work by the wait it would be told in, were it past the bar: counted there too, each piece with since when it stands. */
  const quiet = new Map<string, Map<number, Seconds>>()
  const hush = (at: StationId, caseId: number, since: Seconds, chain: Chain): void => {
    const key = sameWait(routeOf(at, chain.steps, chain.stop).way, chain.cause, chain.line, chain.keeps.map(show), chain.guess)
    let counted = quiet.get(key)
    if (!counted) quiet.set(key, (counted = new Map()))
    const known = counted.get(caseId)
    if (known === undefined || since < known) counted.set(caseId, since)
  }
  /** The pieces of work that are recorded as working while an ask of theirs stands still: by the place of their own item. */
  const askers = new Set<number>()
  /** Those whose ask stands still under the bar. */
  const hushed = new Set<number>()
  /** Whose ask it is, at the top: the piece of work's own item. */
  const topOf = (k: number): number => {
    let top = k
    for (let hops = 0; hops < DEEPEST && items[top].call && items[top].parent !== null; hops++) {
      const caller = m.place(items[top].parent as number)
      if (caller < 0) break
      top = caller
    }
    return top
  }
  for (const i of m.stands) {
    const span = spans[i]
    const k = m.place(span.item)
    if (k < 0) continue
    // An asker and its ask are one (T2.1). An ask that is itself held for the answer to an ask of its own is a
    // link of the chain, not a wait: the wait is told where the piece of work itself stands, and where the last
    // ask stands still.
    const link = items[k].call && span.kind === 'hold' && span.reason === 'answer'
    const followed = opts?.follow !== undefined && span.case === opts.follow
    if (!followed) {
      // Its whole length in the record; a wait that never ends (the run stalled) is told however short it is so far.
      const whole = isOpen(m, i) ? (open === 'never' ? Infinity : m.edge - span.start) : span.end - span.start
      // Story's second clause holds for the wait before a visit: a pause once the work has begun is told by the bar alone.
      const before = opts?.orVisit === true && (span.kind === 'wait' || span.reason === 'timer' || span.reason === 'parts' || span.reason === 'batch')
      if (!worthTelling(whole, before ? visitTook(m, k, i) : Infinity, least)) {
        const chain = follow(m, i, 0, new Set())
        if (chain !== null) {
          const end = chain.stop === null ? null : routeOf(span.at, chain.steps, chain.stop).end
          if (end !== null) {
            const counted = under.get(end)
            if (counted) counted.add(span.case)
            else under.set(end, new Set([span.case]))
          }
          if (!link) hush(span.at, span.case, chain.since ?? span.start, chain)
        }
        const top = topOf(k)
        if (top !== k && !askers.has(top) && !hushed.has(top)) {
          const now = nowOf(m, top)
          if (now >= 0 && spans[now].kind === 'work') hushed.add(top)
        }
        continue
      }
    }
    if (!link) {
      const chain = follow(m, i, 0, new Set())
      if (chain !== null) tell(span.at, span.case, chain.since ?? span.start, chain)
    }
    // Recorded as working, the asker keeps its place and is told from its call; held for the answer, it is told
    // by its own hold.
    const top = topOf(k)
    if (top !== k && !askers.has(top)) {
      const now = nowOf(m, top)
      if (now >= 0 && spans[now].kind === 'work') askers.add(top)
    }
  }
  for (const k of askers) {
    const now = nowOf(m, k)
    const chain = now < 0 ? null : asks(m, k, spans[now].at, 0, new Set())
    if (chain !== null) tell(spans[now].at, items[k].case, chain.since ?? spans[now].start, chain)
  }
  for (const k of hushed) {
    // Told already where another ask of it stands still past the bar.
    if (askers.has(k)) continue
    const now = nowOf(m, k)
    const chain = now < 0 ? null : asks(m, k, spans[now].at, 0, new Set())
    if (chain !== null) hush(spans[now].at, items[k].case, chain.since ?? spans[now].start, chain)
  }

  // One wait for the work that stands at one shape for one thing, the oldest first.
  told.sort((a, b) => a.since - b.since || a.case - b.case)
  /** `has`: the pieces of work that are told there, each with since when its oldest wait that is told stands. */
  const groups = new Map<string, { first: Told; cases: number[]; front: Array<[Seconds, number]>; has: Map<number, Seconds>; until: Seconds | null; then: StationId | null; ends: WaitEnd }>()
  const stopsAt = new Map<StationId, { cases: Set<number>; from: Map<StationId, number>; causes: Map<WaitCause, number>; raw: Map<StationId, number>; until: Seconds | null; ends: WaitEnd }>()
  for (const one of told) {
    const key = sameWait(one.way, one.cause, one.line, one.keeps, one.guess)
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { first: one, cases: [], front: [], has: new Map(), until: null, then: null, ends: one.ends }))
    if (!group.has.has(one.case)) {
      group.has.set(one.case, one.since)
      group.cases.push(one.case)
      if (group.front.length < FRONT) group.front.push([one.since, one.case])
    }
    if (one.ends === 'at' && one.until !== null && (group.until === null || one.until < group.until)) {
      group.ends = 'at'
      group.until = one.until
      group.then = one.then
    }
    if (one.end === null || one.stop === null || one.rawEnd === null) continue
    let stop = stopsAt.get(one.end)
    if (!stop) stopsAt.set(one.end, (stop = { cases: new Set(), from: new Map(), causes: new Map(), raw: new Map(), until: null, ends: one.ends }))
    stop.raw.set(one.rawEnd, (stop.raw.get(one.rawEnd) ?? 0) + 1)
    if (!stop.cases.has(one.case)) {
      stop.cases.add(one.case)
      stop.causes.set(one.stop, (stop.causes.get(one.stop) ?? 0) + 1)
    }
    stop.from.set(one.at, (stop.from.get(one.at) ?? 0) + 1)
    if (one.ends === 'at' && one.until !== null && (stop.until === null || one.until < stop.until)) {
      stop.ends = 'at'
      stop.until = one.until
    }
  }

  const waits: Wait[] = []
  for (const [key, { first, cases, front, has, until, then, ends }] of groups) {
    // The number that is said: the work whose wait is told and the work that stands still here under the bar, each piece once.
    let standing = cases.length
    // The front of all that stand here, where some of it stands under the bar: the three oldest of the
    // told and the untold together, in the order the told are in (the oldest first; of equals the lower number).
    // A piece of work is in it once, since its oldest part: where two parts of one stand here for the same thing
    // and the bar leaves the older untold, the piece is counted once, as told, and stands since the older.
    let oldest: Array<[Seconds, number]> | null = null
    for (const [piece, since] of quiet.get(key) ?? []) {
      const known = has.get(piece)
      if (known === undefined) standing++
      else if (known <= since) continue
      oldest ??= [...front]
      if (known !== undefined) {
        const was = oldest.findIndex((one) => one[1] === piece)
        if (was >= 0) oldest.splice(was, 1)
      }
      let place = oldest.length
      while (place > 0 && (oldest[place - 1][0] > since || (oldest[place - 1][0] === since && oldest[place - 1][1] > piece))) place--
      if (place >= FRONT) continue
      oldest.splice(place, 0, [since, piece])
      if (oldest.length > FRONT) oldest.length = FRONT
    }
    // Only an older part of work that is told stands under the bar, and the front is still what `since` and `cases` say: no front of its own.
    if (oldest !== null && standing === cases.length && oldest[0][0] === first.since && oldest.every((one, n) => one[1] === cases[n])) oldest = null
    waits.push({
      at: first.at,
      cause: first.cause,
      line: first.line,
      cases,
      since: first.since,
      keeps: first.keeps,
      end: first.end,
      via: [...first.via],
      through: [...first.through],
      ends,
      until: ends === 'at' ? until : null,
      then: ends === 'at' ? then : null,
      guess: first.guess,
      // Of the oldest piece of work: the batch it is held for, the parts it is of and those still to come.
      ...(first.of !== undefined ? { of: first.of } : {}),
      ...(first.missing !== undefined ? { missing: first.missing } : {}),
      standing,
      // Its chain ends inside the closed shape whose doorway it stands at: the shape inside where it ends.
      ...(first.inner !== undefined ? { inner: first.inner } : {}),
      ...(oldest !== null ? { first: { since: oldest[0][0], cases: oldest.map((one) => one[1]) } } : {}),
    })
  }
  const stops: Stop[] = []
  for (const [at, stop] of stopsAt) {
    let cause: WaitCause = 'full'
    let top = 0
    for (const one of CAUSES) {
      const n = stop.causes.get(one) ?? 0
      if (n > top) {
        top = n
        cause = one
      }
    }
    // The pieces of work that have its places, or its units; and when the next comes free, where the record has that moment.
    const has: number[] = []
    let free: Seconds | null = null
    /** The shape inside that most of the work waits for, where a doorway answers for it. */
    let inner: StationId | undefined
    let most = 0
    for (const [raw, n] of stop.raw) {
      if (raw !== at && n > most) {
        most = n
        inner = raw
      }
      for (const i of (cause === 'machine' ? m.inUse.get(raw) : m.seats.get(raw)) ?? []) {
        if (!has.includes(spans[i].case)) has.push(spans[i].case)
        if ((cause === 'machine' || cause === 'full') && !isOpen(m, i) && (free === null || spans[i].end < free)) free = spans[i].end
      }
    }
    const from = [...stop.from.keys()].sort((a, b) => (stop.from.get(b) as number) - (stop.from.get(a) as number))
    // The number that is said: the work whose wait is told and the work that stands still under the bar, each piece once.
    let standing = stop.cases.size
    for (const piece of under.get(at) ?? []) if (!stop.cases.has(piece)) standing++
    stops.push({ at, cause, cases: stop.cases.size, from, has, ends: stop.ends, until: stop.ends === 'at' ? stop.until : null, free, standing, ...(inner !== undefined ? { inner } : {}) })
  }

  const budget = budgetAtMoment(m, scope, show, open)
  waits.push(...budget.waits)
  // One stop a shape (T2.2), here as everywhere: a shape, or a doorway, that work stands still for says that, with
  // its cause and its count, and the budget it holds (or that is spent inside it) is its stop only while nothing
  // stands still for it: the budget holds no work, it turns work away (T2.1). The shapes the budget stops still
  // wait for it, and a budget that is the whole drawing's is still said to be.
  for (const stop of budget.stops) {
    const known = stops.findIndex((one) => one.at === stop.at)
    if (known < 0) stops.push(stop)
    else if (stop.whole) stops[known] = { ...stops[known], whole: true }
  }
  // The shapes that hold most work up first; the waits with most work first.
  waits.sort((a, b) => b.cases.length - a.cases.length || a.since - b.since)
  stops.sort((a, b) => b.cases - a.cases)
  return { time, waits, stops }
}

/**
 * The one rule of what is worth telling (T2.1): a wait is told when it lasts the bar or more (a minute when no
 * bar is handed in), or as long as the visit it leads to: always, then, where the work arrives at a place that
 * only holds it. A wait of no length is never told. Story's `tellsWait` calls it. Asked with `took` infinite,
 * the bar alone decides.
 */
export function worthTelling(waited: Seconds, took: Seconds, least?: Seconds): boolean {
  return waited > 0 && (waited >= (least ?? THRESHOLDS.standsStill) || waited >= took)
}

/**
 * What held one piece of work, the longest first, `n` at most: the card with no load (T3.3), the strip's line
 * (T2.6). Each is the wait as it stood half way through, with the one piece of work in `cases`; an asker and
 * its ask are one wait, told where the piece of work itself stands. `since` to `until` is how long it lasted;
 * a wait that never ended in the record has no `until`. `standing` is how many stood there with it at that
 * moment, and `first` the front of them; `of` and `missing` are its own.
 */
export function heldLongest(run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number, n: number): readonly Wait[] {
  if (!(n > 0)) return []
  const place = itemIndexer(run)
  const ix = indexOf(run, graph, place)
  if (ix.cases.first(caseId) < 0) return []
  const spans = run.spans
  const edge = recordEnd(run)
  const items: readonly RunItem[] = run.items
  /** The stretches in which an item of the piece of work stood still, worth telling, the longest first. */
  const stretches: Array<{ start: Seconds; length: Seconds }> = []
  // (A wait is read at its middle: what it waited for most of its time, not what stood in its way as it began.)
  for (let k = ix.cases.first(caseId); k >= 0; k = ix.cases.next(k)) {
    for (let i = ix.own.first(k); i >= 0; i = ix.own.next(i)) {
      const span = spans[i]
      if (span.kind !== 'wait' && span.kind !== 'hold') continue
      const open = span.end >= edge && items[k].ended === null && i === ix.own.last(k)
      const length = (open ? edge : span.end) - span.start
      if (worthTelling(length, Infinity)) stretches.push({ start: span.start, length })
    }
  }
  stretches.sort((a, b) => b.length - a.length || a.start - b.start)
  const held = new Map<string, { wait: Wait; length: Seconds }>()
  for (const stretch of stretches) {
    const waiting = waitingAt(run, graph, reader, stretch.start + stretch.length / 2, { follow: caseId, least: Infinity })
    // An asker and its ask are one: the wait that reaches furthest is where the piece of work itself stands.
    let outer: Wait | null = null
    for (const wait of waiting.waits) {
      if (!wait.cases.includes(caseId)) continue
      if (outer === null || wait.via.length + wait.through.length > outer.via.length + outer.through.length) outer = wait
    }
    if (outer === null) continue
    const key = `${outer.at}|${outer.since}`
    const known = held.get(key)
    // The same hold told from two of its moments: the one that names what it waited for.
    if (known && (known.wait.end !== null || outer.end === null)) continue
    held.set(key, { wait: { ...outer, cases: [caseId] }, length: known ? Math.max(known.length, stretch.length) : stretch.length })
  }
  return [...held.values()]
    .sort((a, b) => b.length - a.length || a.wait.since - b.wait.since)
    .slice(0, n)
    .map((one) => one.wait)
}
