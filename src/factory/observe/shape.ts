import type { FactoryRun, RunSpan, Seconds, StationId } from '../../model/types'
import { hopTarget, isLineSpan, itemIndexer, recordEnd } from '../engine/measures'
import type { FactoryGraph, RunReader } from '../engine/types'
import { rowIdOf } from './trace'

/**
 * What happened at one shape in a run (docs/design/ai-factory-observe.md, 3.5 c): every visit to it, by every
 * piece of work, for the side tab's log and meters. Pure: no React, no stores, no DOM.
 *
 * A visit is what the engine counts as one (src/factory/engine/measures.ts): the spans one item left at the
 * shape on one lap, and, where it left none, its coming and going in one instant (a wait of no time leaves no
 * span: a waiting place that hands the work straight on, the last piece of a batch). So there are as many
 * visits here as `run.stations[id].arrived` says, less the units of the shape that were in use (V2 of the
 * design's 6.4: a unit in use is a row under the visit that holds it, and no visit of its own), and their
 * outcomes are `run.stations[id].outcomes`.
 */

export interface ShapeVisit {
  case: number
  item: number
  lap: number
  /** True when the visit was made for another visit, which waited for the answer. */
  call: boolean
  start: Seconds
  /** Null while the visit is still under way where the record ends. */
  end: Seconds | null
  /**
   * Time in line at this visit: every wait and every hold but a hold for an answer. The engine's sums for a shape
   * tell these apart (`StationTotals`, the specification's 3.1; 4.3, R7): `waited` there is the waits and the
   * holds for opening hours, with the line for the shape's own units, which stood at the shapes that use them;
   * `held` is what was held on purpose (a timer, a batch, the other parts). Where a figure is to agree with the
   * Shapes table, read `reader.station(id)`.
   */
  waited: Seconds
  worked: Seconds
  /**
   * How it ended: the outcome of its last span that has one, "done" when none has. `'open'`: it is still under
   * way. `'joined'`: its item became part of another there (a batch, a join), which carries the visit on.
   */
  outcome: string
  /** The id of the row that shows it in its piece of work's trace (`rowIdOf` of trace.ts). */
  row: string
}

interface Visit extends ShapeVisit {
  /** The place of its item in the record, and of its last span and its last work span (-1: it left no span). */
  place: number
  last: number
  lastWork: number
  said: string | undefined
  /** Where it begins in the record: its first span, or the hop that brought it. */
  order: number
}

/** Every visit to one shape, in order of start. One pass over the spans. */
export function visitsAt(run: FactoryRun, graph: FactoryGraph, station: StationId): ShapeVisit[] {
  return visitsRead(run, graph, station, false)
}

/**
 * The visits of `visitsAt`. `answers`: an ask that only stood at a waiting place and is over ends as the answer
 * it got, as its row in the trace does (one rule in `traceOf`): the log of an inbox says
 * "approved" and "sent back with changes" where the engine's count of that shape says "done".
 */
function visitsRead(run: FactoryRun, graph: FactoryGraph, station: StationId, answers: boolean): ShapeVisit[] {
  const items = run.items
  const spans = run.spans
  const indexOf = itemIndexer(run)
  const frontier = recordEnd(run)
  const doorway = graph.stations.get(station)?.inner !== undefined

  /** The last span of each item, a hop included: what tells a visit that is still under way, or that its item ended in, from one that ended. */
  const lastOwn = new Int32Array(items.length).fill(-1)
  /** The visit here that each item is in the middle of. */
  const open = new Map<number, Visit>()
  /** A hop that brought an item here, until its next span says whether it stayed. */
  const came = new Map<number, { time: Seconds; order: number }>()
  /** The lap of each item's latest visit here. */
  const lapHere = new Map<number, number>()
  const visits: Visit[] = []

  /** A visit that left no span: the item came and went on in the same instant, or ended here, or is here now. */
  const noLength = (k: number, hop: { time: Seconds; order: number }, outcome: 'done' | 'open' | 'joined'): void => {
    const item = items[k]
    const lap = (lapHere.get(k) ?? 0) + 1
    lapHere.set(k, lap)
    // The row the trace gives it: that of a wait of no time at the shape, on the lap after the item's last one here.
    const stand: RunSpan = { id: -1, item: item.id, case: item.case, kind: 'wait', at: station, start: hop.time, end: hop.time, lap }
    visits.push({
      case: item.case,
      item: item.id,
      lap,
      call: item.call,
      start: hop.time,
      end: outcome === 'open' ? null : hop.time,
      waited: 0,
      worked: 0,
      outcome,
      row: rowIdOf(stand, graph) ?? '',
      place: k,
      last: -1,
      lastWork: -1,
      said: undefined,
      order: hop.order,
    })
  }

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    if (span.via !== undefined) continue
    const k = indexOf(span.item)
    if (k < 0) continue
    const hop = came.get(k)
    if (hop !== undefined) {
      came.delete(k)
      if (span.kind === 'move' || span.at !== station) noLength(k, hop, 'done')
    }
    lastOwn[k] = i
    if (span.kind === 'move') {
      open.delete(k)
      if (hopTarget(span, items[k], graph) === station) came.set(k, { time: span.start, order: i })
      continue
    }
    if (span.at !== station) {
      // Inside a shape with a diagram the item goes on to the shapes inside: its stay is the one span it left at the shape.
      open.delete(k)
      continue
    }
    const lap = span.lap ?? 1
    let visit = open.get(k)
    if (!visit || visit.lap !== lap) {
      visit = {
        case: span.case,
        item: span.item,
        lap,
        call: items[k].call,
        start: span.start,
        end: span.end,
        waited: 0,
        worked: 0,
        outcome: 'done',
        row: '',
        place: k,
        last: i,
        lastWork: -1,
        said: undefined,
        order: i,
      }
      open.set(k, visit)
      visits.push(visit)
      lapHere.set(k, lap)
    }
    const length = Math.max(0, span.end - span.start)
    visit.last = i
    if (span.kind === 'work') {
      visit.worked += length
      visit.lastWork = i
    } else if (isLineSpan(span)) visit.waited += length
    if (span.outcome !== undefined) visit.said = span.outcome
    if (span.end > (visit.end as number)) visit.end = span.end
  }

  // A hop that is the last thing its item left: it ended here, became part of another here, or is here now.
  for (const [k, hop] of came) {
    const item = items[k]
    noLength(k, hop, item.ended === null || item.fate === 'open' ? 'open' : item.fate === 'merged' ? 'joined' : 'done')
  }
  visits.sort((a, b) => a.start - b.start || a.order - b.order)

  /** The answer an ask got, when the visit is one that only stood at a waiting place and its ask is over. */
  const waitingPlace = answers && graph.stations.get(station)?.role === 'wait'
  const answerOf = (visit: Visit): string | undefined => {
    const item = items[visit.place]
    return waitingPlace && visit.call && visit.said === undefined && item.ended !== null && item.outcome ? item.outcome : undefined
  }

  return visits.map((visit) => {
    const item = items[visit.place]
    if (visit.last < 0) {
      const outcome = visit.outcome === 'done' ? (answerOf(visit) ?? visit.outcome) : visit.outcome
      return { case: visit.case, item: visit.item, lap: visit.lap, call: visit.call, start: visit.start, end: visit.end, waited: 0, worked: 0, outcome, row: visit.row }
    }
    const span = spans[visit.last]
    // Still under way: the last span of an item that has not ended, or the span of a shape it is still inside.
    const underWay = item.ended === null && (lastOwn[visit.place] === visit.last || (doorway && span.kind === 'work' && span.end >= frontier))
    let { end, waited, worked } = visit
    let outcome = visit.said ?? 'done'
    if (underWay) {
      const more = frontier - Math.max(span.end, span.start)
      if (more > 0) {
        if (span.kind === 'work') worked += more
        else if (isLineSpan(span)) waited += more
      }
      end = null
      outcome = 'open'
    } else if (!doorway && item.fate === 'merged' && lastOwn[visit.place] === visit.last) outcome = 'joined'
    else outcome = answerOf(visit) ?? outcome
    // A shape with a diagram inside: the stay is the row; else every span of the visit is in the one row.
    const row = rowIdOf(spans[visit.lastWork >= 0 ? visit.lastWork : visit.last], graph) ?? ''
    return { case: visit.case, item: visit.item, lap: visit.lap, call: visit.call, start: visit.start, end, waited, worked, outcome, row }
  })
}

/**
 * How long a visit took there, of those that ended: typical (half took less) and slow (19 in 20 took less), as
 * the engine's lead time is (`tallyRun` of measures.ts): typical is the median, the middle value or half-way
 * between the two middle ones; slow is the value at place `floor(0.95 * n)` of the sorted list. Null when none
 * has ended.
 */
export function tookOf(visits: readonly ShapeVisit[]): { typical: Seconds; slow: Seconds } | null {
  const took: number[] = []
  for (const visit of visits) if (visit.end !== null) took.push(Math.max(0, visit.end - visit.start))
  if (took.length === 0) return null
  took.sort((a, b) => a - b)
  const middle = took.length >> 1
  const typical = took.length % 2 === 1 ? took[middle] : (took[middle - 1] + took[middle]) / 2
  return { typical, slow: took[Math.min(took.length - 1, Math.floor(0.95 * took.length))] }
}

/* ------------------------------------------------------------------ the log */

/** One line of a shape's log (the specification's 11.4, "Log"; 11.5): one visit there. */
export interface LogLine {
  /** When the visit began. */
  time: Seconds
  /** The piece of work, by the id of the item that entered. */
  case: number
  /** What the list of all work calls it (`reader.cases()`): "Pull request 27", or its label. */
  work: string
  /** How long the visit took: to its end, or to the end of the record while it is under way. */
  took: Seconds
  /**
   * How it ended, as its row in the trace says it: the outcome; 'open' while it is under way; 'joined' where its
   * item became part of another; for an ask that only stood at a waiting place, the answer it got ("approved").
   */
  outcome: string
  /** True while the visit is under way where the record ends. */
  working: boolean
}

/** A drawing with nothing in it: what `logOf` reads the record on when it is given none. */
const NO_GRAPH: FactoryGraph = {
  stations: new Map(),
  links: new Map(),
  zones: new Map(),
  kinds: new Map(),
  entries: [],
  office: { from: 9, to: 17, weekends: false },
  problems: [],
  basis: '',
}

/**
 * The log of one shape (11.4, 11.5): one line for each visit to it (`visitsAt`), the latest first, with when it
 * began, which piece of work it was, how long it took and how it ended. A line says how a visit ended as its
 * row in the dock does: an ask that stood at a waiting place and is over ended as the answer it got,
 * where `visitsAt` keeps the engine's count for the shape ("done").
 *
 * `graph` is beyond the specification's three parameters, and optional. With it the visits are those the engine
 * counts: a visit that left no span (work a waiting place handed straight on) is one, and a stay at a shape with
 * a diagram inside is read as a stay. Without it the log is what the spans show: the visits that left a span at
 * the shape.
 */
export function logOf(run: FactoryRun, reader: RunReader, station: StationId, graph?: FactoryGraph): LogLine[] {
  const visits = visitsRead(run, graph ?? NO_GRAPH, station, true)
  if (visits.length === 0) return []
  const names = new Map<number, string>()
  for (const one of typeof reader.cases === 'function' ? reader.cases() : []) names.set(one.case, one.name)
  const frontier = recordEnd(run)
  const lines: LogLine[] = new Array(visits.length)
  // `visitsAt` is in order of start: the log is read from the latest back.
  for (let k = 0; k < visits.length; k++) {
    const visit = visits[visits.length - 1 - k]
    lines[k] = {
      time: visit.start,
      case: visit.case,
      work: names.get(visit.case) ?? 'A piece of work',
      took: Math.max(0, (visit.end ?? frontier) - visit.start),
      outcome: visit.outcome,
      working: visit.end === null,
    }
  }
  return lines
}
