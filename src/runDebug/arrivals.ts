import { hopTarget, itemIndexer } from '../factory/engine/measures'
import type { Beat, FactoryGraph } from '../factory/engine/types'
import { spotOf } from '../model/diagrams'
import type { Spot } from '../model/diagrams'
import type { FactoryRun, ID, RunSpan, Seconds, StationId } from '../model/types'

/**
 * Where work ARRIVES in the record of a run: the one reading of "does the run stop here" for a breakpoint on a
 * shape. Pure: it reads `run.spans` and the graph's connectors, and asks the reader for nothing.
 *
 * AN ARRIVAL IS A HOP INTO A SHAPE, as the reader's own is (src/factory/engine/reader.ts, "what a shape has
 * seen"; the shape a hop leads to is `hopTarget`'s): whether or not a span follows at the shape. A waiting
 * place that hands work straight on, the last piece of a batch and the last part at a join leave no span there,
 * and have arrived all the same. An answer on its way back arrives nowhere. Where work ENTERS the factory (the
 * first span of a piece that no hop brought) it has arrived too.
 *
 * A breakpoint names its shape by the diagram it is in and its id (`Spot`), as a station does (`spotAt`), so a
 * breakpoint on a shape of a diagram that six shapes use is met through each of the six.
 */

/**
 * What the work does at the shape it has arrived at: it `stays` (a span of its own that lasts follows there),
 * it `passes` (it hops on in the same moment: the shape takes no time), it `ends` there (nothing follows, or
 * nothing but spans of no length), or it `enters` the factory there.
 */
export type Does = 'stays' | 'passes' | 'ends' | 'enters'

export interface Arrival {
  /** The moment the work is at the shape. */
  time: Seconds
  case: number
  item: number
  station: StationId
  /** The shape of the drawing the station is. */
  shape: ID
  /** The diagram the shape is in: '' the main one, else the shape whose diagram it is (as `Beat.scope`). */
  scope: StationId
  /** Which arrival of this item at this shape it is: 1 the first. */
  lap: number
  does: Does
  /** The id of the hop that brought the work (a step lists its own hops by these: `Beat.moves`); where work enters, of its first span. */
  span: number
}

/** What is remembered of a record, so that one that is still being worked out is read on and not anew. */
interface Reading {
  graph: FactoryGraph
  /** How many spans have been read. */
  spans: number
  /** Every arrival read so far, in the record's order, which is the order of time. */
  all: Arrival[]
  /** By item: the arrival its latest span made, for as long as nothing has followed it: what follows says what the work does there. */
  open: Map<number, Arrival>
  /** The items of which a span has been read. */
  begun: Set<number>
  /** By item and station: how many times the item has arrived there. */
  laps: Map<string, number>
  /** The shapes last asked for, and the arrivals at them so far. */
  asked: { shapes: ReadonlySet<Spot>; read: number; list: Arrival[] } | null
}

const readings = new WeakMap<FactoryRun, Reading>()

function arrive(reading: Reading, span: RunSpan, station: StationId, does: Does): Arrival | null {
  const at = reading.graph.stations.get(station)
  if (!at) return null
  const key = `${span.item}|${station}`
  const lap = (reading.laps.get(key) ?? 0) + 1
  reading.laps.set(key, lap)
  const arrival: Arrival = { time: span.start, case: span.case, item: span.item, station, shape: at.nodeId, scope: at.parent ?? '', lap, does, span: span.id }
  reading.all.push(arrival)
  return arrival
}

/** Reads the spans the record has gained since it was last read. */
function readOn(run: FactoryRun, reading: Reading): void {
  const { graph, open, begun } = reading
  const indexOf = itemIndexer(run)
  for (let i = reading.spans; i < run.spans.length; i++) {
    const span = run.spans[i]
    // A unit in use runs beside its item's own spans, at the shape that lends it: it is not where the item is.
    if (span.via !== undefined) continue
    const item = run.items[indexOf(span.item)]
    if (!item) continue
    const moves = span.kind === 'move'
    const came = open.get(span.item)
    if (came) {
      // What follows a hop says what the work does where the hop brought it. A span at the shape that takes no
      // time is no stay: a shape that takes no time may leave one, and the work hops on in the same moment.
      const there = !moves && span.at === came.station
      const lasts = span.end > span.start
      if (there && span.lap !== undefined) came.lap = span.lap
      if (there && lasts) came.does = 'stays'
      else if (!there) came.does = span.start > came.time ? 'stays' : 'passes'
      if (!there || lasts) open.delete(span.item)
    }
    if (!begun.has(span.item)) {
      begun.add(span.item)
      // The piece that entered begins where its first span is; a hop as its first span leaves the shape it began at.
      const entered = item.parent === null ? (moves ? (span.back ? graph.links.get(span.at)?.to : graph.links.get(span.at)?.from) : span.at) : undefined
      if (entered !== undefined) arrive(reading, span, entered, 'enters')
    }
    if (!moves) continue
    const to = hopTarget(span, item, graph)
    const arrival = to === undefined ? null : arrive(reading, span, to, 'ends')
    if (arrival) open.set(span.item, arrival)
  }
  reading.spans = run.spans.length
}

function readingOf(run: FactoryRun, graph: FactoryGraph): Reading {
  let reading = readings.get(run)
  // Another graph, or a record that lost spans, is another record to read.
  if (!reading || reading.graph !== graph || reading.spans > run.spans.length) {
    reading = { graph, spans: 0, all: [], open: new Map(), begun: new Set(), laps: new Map(), asked: null }
    readings.set(run, reading)
  }
  if (reading.spans < run.spans.length) readOn(run, reading)
  return reading
}

/** The shape of the drawing that a station is, with the diagram it is in; undefined for a station that the graph has not. */
export function spotAt(graph: FactoryGraph, station: StationId): Spot | undefined {
  const at = graph.stations.get(station)
  return at && spotOf(at.diagram, at.nodeId)
}

/**
 * Every arrival at one of these shapes, in the order of time. Remembered for the record and for the set of
 * shapes: asked again with the same set it costs nothing, and a record that has grown is read on.
 */
export function arrivalsAt(run: FactoryRun, graph: FactoryGraph, shapes: ReadonlySet<Spot>): readonly Arrival[] {
  const reading = readingOf(run, graph)
  if (reading.asked?.shapes !== shapes) reading.asked = { shapes, read: 0, list: [] }
  const { asked, all } = reading
  for (; asked.read < all.length; asked.read++) {
    const spot = spotAt(graph, all[asked.read].station)
    if (spot !== undefined && shapes.has(spot)) asked.list.push(all[asked.read])
  }
  return asked.list
}

/**
 * The first arrival of a list after a moment (never AT it: a run that goes on from an arrival does not stop at
 * it again) and not past `upTo`; `only.case` keeps to one piece of work.
 */
export function nextArrival(list: readonly Arrival[], after: Seconds, upTo: Seconds, only: { case?: number } = {}): Arrival | undefined {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (list[middle].time > after) high = middle
    else low = middle + 1
  }
  for (let i = low; i < list.length && list[i].time <= upTo; i++) {
    if (only.case === undefined || list[i].case === only.case) return list[i]
  }
  return undefined
}

/**
 * The arrivals of a list that a run in time stops for, in the order of time: ONE for each moment at which work
 * arrives, however many arrive in it. Two pieces of work that arrive together are one stop, and so is work that
 * a shape passes on in the same moment to another shape of the list. Each is the arrival that `nextArrival`
 * answers for its moment: the first of it in the list's order, of the piece `only.case` where one is named.
 * `nextArrival` itself walks the list, from before its first moment and then from each answer on.
 */
export function arrivalsThatStop(list: readonly Arrival[], only: { case?: number } = {}): Arrival[] {
  const stops: Arrival[] = []
  for (let next = nextArrival(list, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, only); next; next = nextArrival(list, next.time, Number.POSITIVE_INFINITY, only)) stops.push(next)
  return stops
}

/**
 * The arrivals at one of these shapes that a step of a telling shows: those its OWN hops bring (`Beat.moves`),
 * in the step's diagram. Never by a compare of times: a step that tells a shape which takes no time begins and
 * ends in one moment, and what arrives in that moment would fall into its neighbours. Where work enters is no
 * arrival of a step: the telling starts there.
 */
export function arrivalsOfBeat(run: FactoryRun, graph: FactoryGraph, beat: Beat, shapes: ReadonlySet<Spot>): readonly Arrival[] {
  const own = new Set(beat.moves)
  return arrivalsAt(run, graph, shapes).filter((arrival) => arrival.does !== 'enters' && arrival.scope === beat.scope && own.has(arrival.span))
}
