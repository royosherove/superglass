import type { Beat, FactoryGraph, RunReader } from '../factory/engine/types'
import { listRows, traceOf } from '../factory/observe/trace'
import type { Trace, TraceRow } from '../factory/observe/trace'
import { readStep } from '../factory/story/captions'
import type { BeatHop } from '../factory/story/captions'
import type { FactoryRun, StationId } from '../model/types'

/**
 * Where a piece of work can be stepped to, as a debugger steps through code: ONE list, in the order things
 * happen, read by the four moves (`moves.ts`) and by the card that names the piece in hand. Pure.
 *
 * A stop is where the work ARRIVES at a shape, where work on it BEGINS after it stood in a line or was held
 * there, and where the piece ENDS. Leaving a shape is no stop: the next arrival is.
 *
 * The stops follow THE PIECE ITSELF: the item that entered the factory, with every call made on its way. What
 * a copy made at a split does meanwhile is no stop, so the card that names a stop never names a part the piece
 * itself is not at. Once the piece itself is under way no longer, what is left of it gives the stops: first
 * where each part that is left stands at that moment, then what happens to it.
 */

export interface Stop {
  /** Where the playhead stands there: a moment of the run in time, the index of a step in steps. */
  at: number
  /** The shape the work stands at; where the piece ended, the shape it ended at, and in a diagram above that one the shape it ended inside of. */
  station: StationId
  /** The diagram the stop is seen in: '' the main one, else the shape whose diagram it is. */
  scope: StationId
  /** What happens there: the work arrives, work on it begins after it waited or was held there, or the piece of work ends. */
  what: 'arrives' | 'begins' | 'ends'
  /** The shapes of that diagram the work passed in the same moment without stopping, in the order it passed them; for a call, the shape it is made through as well. */
  through: readonly StationId[]
  /** The moment the work is there no longer: it has left the shape, or the answer of a call has set out. Infinity where it stays to the end of the record, and for a step. */
  until: number
}

/** The diagram a shape is in: its id without its last part; '' for a shape of the main diagram. */
export function scopeOf(station: StationId): StationId {
  const cut = station.lastIndexOf('/')
  return cut < 0 ? '' : station.slice(0, cut)
}

/** The shapes that are opened to reach a shape, the outermost first: none for a shape of the main diagram. */
export function doorsTo(station: StationId): StationId[] {
  const outer = scopeOf(station)
  return outer === '' ? [] : [...doorsTo(outer), outer]
}

/** One thing a row of the trace gives to stop at, before the stops of one moment are made one. */
interface Happening {
  at: number
  station: StationId
  what: Stop['what']
  /** The row of the trace it is read from. */
  row: string
  /** For a call: the row that made it. */
  madeBy: string | null
  /** True for the item that entered the factory: the piece itself, not a copy made at a split nor a call. */
  own: boolean
  /** True for a shape that took no time and that the work has left: the tile never stands there. */
  passed: boolean
  until: number
}

/** A row of a trace at which work is at a shape: a visit, a call's among them, or a stay inside a shape that holds a diagram. */
type Visit = TraceRow & { station: StationId }

function isVisit(row: TraceRow): row is Visit {
  return (row.type === 'visit' || row.type === 'inside') && row.station !== null
}

/** True for a visit that is over: it says how it ended, or that its work became part of other work. */
function isOver(visit: Visit): boolean {
  return visit.outcome !== undefined || visit.joined === true
}

/** The row that made a call: the one a call hangs under. Null for what is no call. */
function madeBy(row: TraceRow): string | null {
  return row.call ? row.parent : null
}

/** What a visit gives to stop at: its arrival, and where work begins when it waited or was held first. */
function happeningsOf(visit: Visit): Happening[] {
  const { station, start } = visit
  const own = visit.item === visit.case
  const over = isOver(visit)
  const until = over ? visit.end : Infinity
  const arrival: Happening = { at: start, station, what: 'arrives', row: visit.id, madeBy: madeBy(visit), own, passed: over && visit.end === start, until }
  const worked = visit.segments.find((segment) => segment.kind === 'work' || segment.kind === 'out')
  if (!worked || !(worked.start > start)) return [arrival]
  return [arrival, { ...arrival, at: worked.start, what: 'begins', passed: false }]
}

/** True for a visit of a copy of the piece (an item made at a split), and for a call made on a copy's way. */
function isOfACopy(row: TraceRow, trace: Trace): boolean {
  const by = madeBy(row)
  const maker = by === null ? undefined : trace.rows.get(by)
  return maker ? isOfACopy(maker, trace) : row.item !== row.case
}

/** The moment from which the piece itself is under way no longer: it has ended, or become part of other work. Infinity while it is under way where the record stops. */
function itselfUntil(visits: readonly Visit[]): number {
  let until = -Infinity
  for (const visit of visits) {
    if (visit.item !== visit.case) continue
    if (!isOver(visit)) return Infinity
    until = Math.max(until, visit.end)
  }
  return until
}

/**
 * What a visit of a copy gives to stop at: nothing while the piece itself is under way. From the moment it is
 * not (`itself`): where the copy stands at that very moment, as an arrival there, so that a split whose parts
 * never meet again names where each part that is left stands; and whatever happens to it from then on.
 */
function leftOf(visit: Visit, itself: number): Happening[] {
  const all = happeningsOf(visit)
  const fromThenOn = all.filter((one) => one.at >= itself)
  const [arrival] = all
  const standsThere = arrival.at < itself && arrival.until > itself
  return standsThere ? [{ ...arrival, at: itself }, ...fromThenOn] : fromThenOn
}

/**
 * Where a piece of work ends: at the shape of its last visit to end, the last of those to begin, and with it
 * at every shape that one is inside of, the innermost first: an end in each diagram the piece is in, as an
 * arrival is a stop in each. Nothing while a visit of it is still under way.
 */
function endOf(visits: readonly Visit[]): Happening[] {
  let last: Visit | null = null
  for (const visit of visits) {
    if (!isOver(visit)) return []
    if (last === null || visit.end > last.end || (visit.end === last.end && visit.start >= last.start)) last = visit
  }
  if (last === null) return []
  const { end, id } = last
  return [last.station, ...doorsTo(last.station).reverse()].map((station) => ({ at: end, station, what: 'ends', row: id, madeBy: null, own: true, passed: false, until: Infinity }))
}

/** What stands at the end of one moment in one diagram: the piece itself where it is among them, else whatever of it still stands there. */
function standing(group: readonly Happening[]): Happening | undefined {
  return group.findLast((one) => one.own && !one.passed) ?? group.findLast((one) => !one.passed)
}

/** The calls of one moment in one diagram that a call was made through: the call that made it there, the one that made that one, and so on. */
function madeThrough(call: Happening, group: readonly Happening[]): Set<string> {
  const rows = new Set<string>()
  for (let by = call.madeBy; by !== null; by = group.find((one) => one.row === by)?.madeBy ?? null) rows.add(by)
  return rows
}

/**
 * One stop for what happens in one moment in one diagram; none where the work only passed through and left
 * nothing standing. It lists the shapes that took no time, and the shapes a call was made through in that
 * moment: a call that reads a store through a gateway is at both, and the stop says "at Client files,
 * through Access policy", as Observe's sentence does.
 */
function stopOf(group: readonly Happening[]): Stop[] {
  const stands = standing(group)
  if (!stands) return []
  const via = madeThrough(stands, group)
  const through: StationId[] = []
  for (const one of group) {
    const onTheWay = one.passed || via.has(one.row)
    if (onTheWay && one.station !== stands.station && !through.includes(one.station)) through.push(one.station)
  }
  return [{ at: stands.at, station: stands.station, scope: scopeOf(stands.station), what: stands.what, through, until: stands.until }]
}

/** What happens, in the order it does, as one group for each moment in each diagram: the diagrams of one moment in the order the work first comes to them. */
function byMomentAndDiagram(happenings: readonly Happening[]): Happening[][] {
  const groups = new Map<string, Happening[]>()
  for (const one of happenings) {
    const key = `${one.at} ${scopeOf(one.station)}`
    const group = groups.get(key)
    if (group) group.push(one)
    else groups.set(key, [one])
  }
  return [...groups.values()]
}

/**
 * The stops of one piece of work IN TIME, from its trace. Hand in a trace whose calls are not folded, as
 * `steppingOf` makes it: every call is a stop, and a fold is no row to stop at.
 *
 * Stops at one moment in one diagram are ONE stop, wherever the trace lists what that moment holds (the rows
 * of a diagram inside lie between a shape and the next one beside it). The record has no work standing at a
 * shape that takes no time: at the moment it arrives there it is at the next shape already, or has ended. So
 * such a shape is listed as passed `through`, and where the work only passed through a diagram at that moment
 * (the last shape inside, on its way out) nothing is a stop. One moment in two diagrams stays two stops: the
 * arrival at a shape that holds a diagram, then the first shape inside it.
 */
export function stopsOfTrace(trace: Trace): Stop[] {
  const visits = listRows(trace, () => true).filter(isVisit)
  const itself = itselfUntil(visits)
  const happenings = visits.flatMap((visit) => (isOfACopy(visit, trace) ? leftOf(visit, itself) : happeningsOf(visit)))
  // A trace lists a stay before what is inside it, and one shape after the other: the order of what one moment holds.
  happenings.sort((a, b) => a.at - b.at)
  happenings.push(...endOf(visits))
  return byMomentAndDiagram(happenings).flatMap(stopOf)
}

/** What a piece of work is stepped by, in time: its trace, every call a row of its own, and its stops. */
export interface Stepping {
  trace: Trace
  stops: readonly Stop[]
}

/** The piece of work each run was last stepped by, and how long its record was then. */
const remembered = new WeakMap<FactoryRun, { caseId: number; graph: FactoryGraph; spans: number; ended: number; stepping: Stepping }>()

/**
 * The trace and the stops of the piece of work in hand: made once and remembered for the run, until another
 * piece is asked for or the record has grown (a run that is still being worked out).
 */
export function steppingOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number): Stepping {
  const kept = remembered.get(run)
  if (kept && kept.caseId === caseId && kept.graph === graph && kept.spans === run.spans.length && Object.is(kept.ended, run.ended)) return kept.stepping
  const trace = traceOf(run, graph, reader, caseId, { fold: false })
  const stepping: Stepping = { trace, stops: stopsOfTrace(trace) }
  remembered.set(run, { caseId, graph, spans: run.spans.length, ended: run.ended, stepping })
  return stepping
}

/** The hop a step ends on (Story's reading of a step, `readStep`): the last one of the piece itself where it moves in the step, else the one the step is told by. */
function lastHopOf(beat: Beat, run: FactoryRun, graph: FactoryGraph): BeatHop | null {
  const step = readStep(run, graph, beat)
  return step.hops.findLast((hop) => hop.item.id === hop.item.case) ?? step.last
}

/**
 * The stops of a list of steps: one a step, in the diagram the step is shown in, at the shape its own hops
 * bring the work to. A step's picture shows the tile at a shape that takes no time, so every step is a stop.
 * A step that moves nothing (a caption) is at the shape the step before left the work at; before anything has
 * moved, at the shape the first hop leaves. The first step inside a shape lists the shape its hop sets out
 * from as passed: that is the first shape the work reaches in there, and the tile is never seen standing at it. No stop at all where nothing travels: there is no piece of work
 * to step.
 */
export function stopsOfBeats(beats: readonly Beat[], run: FactoryRun, graph: FactoryGraph): Stop[] {
  const hops = beats.map((beat) => lastHopOf(beat, run, graph))
  const first = hops.find((hop) => hop !== null)
  if (!first) return []
  let station = first.from.id
  return beats.map((beat, index) => {
    const hop = hops[index]
    // The first hop inside a shape sets out from the shape the work enters that diagram at: it is passed, as in time.
    const through = hop && station === beat.scope && hop.from.id !== hop.to.id ? [hop.from.id] : []
    station = hop?.to.id ?? station
    return { at: beat.index, station, scope: beat.scope, what: 'arrives', through, until: Infinity }
  })
}
