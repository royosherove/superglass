import type { FactoryGraph } from '../factory/engine/types'
import { sayRow } from '../factory/observe/say'
import type { SayContext } from '../factory/observe/say'
import { listWords } from '../factory/observe/looks'
import { rowAt } from '../factory/observe/trace'
import type { Trace, TraceRow } from '../factory/observe/trace'
import { capital, kindAt, shapeName } from '../factory/story/captions'
import { formatMoney, formatSpan, kindName } from '../factory/words'
import type { ArchDocument, RunItem, RunSpan, Seconds, StationId } from '../model/types'
import { doorsTo } from './stops'
import type { Stop } from './stops'

/**
 * What is said of a piece of work at a moment of a run: by the hover card of its tile on the stage, and by the
 * three lines of the card that steps it (where it is; what is being done to it; what it has waited and cost).
 * Pure: the record, the trace and the drawing are handed in.
 */

/** What the record says of one item of a piece of work up to a moment. */
interface WorkSaid {
  /** What it is, with its name: "Pull request: Fix the login timeout"; a batch as "40 invoices"; a call as "Model call, a call". */
  title: string
  /** The shapes the piece of work has been at, the last three where there are more than four: "… Reviewer agent → Reviewer → Coding agent"; '' before the first. */
  been: string
  /** What it has waited and cost so far, and its lap from the second on: "Waited 7.3 min, cost $1.44 so far, lap 2."; in a run that costs nothing, "Waited 7.3 min, lap 2." */
  sums: string
}

/**
 * True where a run costs anything, by what it costs in all: a card of a piece of work says money only then. The
 * rule is of the run, not of the piece: a drawing that names no cost, and a recorded run whose trace says none
 * (its sums are 0), would say "$0" at every moment, while a piece that has cost nothing yet in a run that costs
 * says its "$0".
 */
export function runCosts(inAll: number): boolean {
  return inAll > 0 && formatMoney(inAll) !== '$0'
}

/** What a shape is called where the work has been: as the run's graph has it, else as the drawing does; '' for none. */
function placeName(at: StationId, stations: FactoryGraph['stations'], doc: ArchDocument): string {
  return (stations.get(at)?.label ?? doc.nodes[at.slice(at.lastIndexOf('/') + 1)]?.label ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * What the record of a piece of work (`reader.caseOf`) says of one of its items up to a moment: what it is,
 * where the piece of work has been, its waits and, in a run that costs anything (`runCost`: what the whole run
 * costs), its cost. Null for an item the record does not have.
 */
export function workSays(found: { items: readonly RunItem[]; spans: readonly RunSpan[] }, itemId: number, time: Seconds, stations: FactoryGraph['stations'], doc: ArchDocument, runCost: number): WorkSaid | null {
  const item = found.items.find((candidate) => candidate.id === itemId)
  if (!item) return null
  const name = kindName(doc, kindAt(item, time), item.count)
  const what = item.count > 1 ? `${item.count} ${name}` : capital(name)
  const title = item.label ? `${what}: ${item.label}` : item.call ? `${what}, a call` : what
  const places: string[] = []
  let waited = 0
  let cost = 0
  for (const span of found.spans) {
    if (span.start > time) continue
    if (span.kind === 'move') continue
    const until = Math.min(span.end, time)
    if (span.kind === 'work') {
      if (span.end <= time) cost += span.cost ?? 0
    } else {
      waited += Math.max(0, until - span.start)
    }
    const place = placeName(span.at, stations, doc)
    if (place !== '' && places[places.length - 1] !== place) places.push(place)
  }
  const been = places.length > 4 ? `… ${places.slice(-3).join(' → ')}` : places.join(' → ')
  const lap = found.spans.reduce((most, span) => (span.item === item.id && span.start <= time ? Math.max(most, span.lap ?? 1) : most), 1)
  const spent = runCosts(runCost) ? `, cost ${formatMoney(cost)} so far` : ''
  const sums = `Waited ${formatSpan(waited)}${spent}${lap > 1 ? `, lap ${lap}` : ''}.`
  return { title, been, sums }
}

/**
 * Where a piece of work stands at a stop, for the line that names it: "at Reviewer"; inside a shape the whole
 * way in, which is the stack of a debugger, "inside Chief of staff, at Planner"; with what it passed on the
 * way, "at CI pipeline, through Pull request"; and where it ended, "done at Production".
 */
export function whereSays(stop: Stop, graph: FactoryGraph): string {
  const name = (station: StationId): string => shapeName(graph.stations.get(station))
  const way = doorsTo(stop.station).map((door) => `inside ${name(door)}`)
  const at = `${stop.what === 'ends' ? 'done at' : 'at'} ${name(stop.station)}`
  const passed = stop.through.length > 0 ? [`through ${listWords(stop.through.map(name))}`] : []
  return [...way, at, ...passed].join(', ')
}

/**
 * What is being done to a piece of work at a moment, and for how long: Observe's own sentence for the row of
 * its trace that holds the moment ("Reviewer is working on pull request 4: 12 min so far."), so the card and
 * the trace say one thing. Where the piece is split it is the row the piece itself is in, as the stop that
 * names where it stands is the piece's own: the card's lines never speak of two parts under one name. Before
 * the work has entered, and once it has ended, the sentence is the piece's own.
 */
export function doingSays(trace: Trace, time: Seconds, context: Omit<SayContext, 'trace'>): string {
  const row = rowAt(trace, time, { itself: true }) ?? trace.rows.get(trace.root)
  return row ? sayRow(row, { ...context, trace }, time) : ''
}

/** True for a row of the piece itself: the item that entered the factory, not a copy made at a split nor a call. */
function isItself(row: TraceRow): boolean {
  return row.item === row.case && !row.call
}

/**
 * What is being done to a piece of work AT THE SHAPE a step of a telling shows it at. A step's moment is that
 * of its first hop and its picture is where its last hop ends, so the row that holds the moment can be a shape
 * the telling has not reached, and a shape that takes no time holds no moment at all. The sentence is
 * therefore Observe's own for the visit to that shape: the one that begins in the step (from `start` until the
 * next step begins, `end`), said as it begins; where the step is told at the shape after the work arrived (a
 * caption that moves nothing), the one that holds the step's moment, said as it stands then. The piece itself
 * comes before a copy or a call there. Null where the record has no such visit, and once the piece of work
 * has ended: the sentence is then the moment's (`doingSays`).
 */
export function doingAtStep(trace: Trace, station: StationId, step: { start: Seconds; end: Seconds }, context: Omit<SayContext, 'trace'>): string | null {
  const there = [...trace.rows.values()].filter((row) => (row.type === 'visit' || row.type === 'inside') && row.station === station).sort((a, b) => a.start - b.start)
  const arrive = there.filter((row) => row.start >= step.start && row.start <= step.end)
  const hold = there.filter((row) => row.start < step.start && row.end >= step.start)
  const row = arrive.find(isItself) ?? arrive[0] ?? hold.findLast(isItself) ?? hold.at(-1)
  if (!row) return null
  const at = Math.max(row.start, step.start)
  const whole = trace.rows.get(trace.root)
  if (whole && whole.outcome !== undefined && at >= whole.end) return null
  return sayRow(row, { ...context, trace }, at)
}
