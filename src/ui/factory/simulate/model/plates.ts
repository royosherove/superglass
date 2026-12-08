import type { FactoryGraph, Link, Station } from '../../../../factory/engine'
import { servedBy } from '../../../../factory/findings'
import type { RunFinding } from '../../../../factory/findings'
// A plate is the runtime's `Callout` without its owner: said in the face's types, because the face publishes
// `whatIfPlate` and the server compiles what the face publishes (no file here may import the runtime).
import type { Plate as Callout } from '../../../../factory/simulate/types'
import { formatClock, formatCount } from '../../../../factory/words'
import type { EdgeFactory, FactoryRun, ID, NodeFactory, Seconds, StationId, WorkKindId } from '../../../../model/types'
import type { RunFacts } from './verdict'
import { edgeRefOf, nodeRefOf, stationsOf } from './whatIf'
import type { WhatIf } from './whatIf'
import { describeChangeHere, workWords } from './words'

/**
 * Which plates the Simulate view stands on the stage, and what each says (docs/design/ai-factory-spec.md, 10.6
 * "On the stage", and 6.4: a plate is a title and two lines). A plate is one of the core's callouts: the scene
 * draws what this returns. Pure: no React, no store.
 *
 * Three at most, in this order: "Waits most" on the shape work has waited at longest up to the playhead, once
 * its line has reached three; "What if" on the shape or connector the what-if on the stage changes most;
 * "Failed, with no way on" on the shape where work failed so. A plate stands on a shape or a connector of the
 * diagram on the stage; what it is about may be inside one of those shapes, and then it stands on that shape and
 * its title names the inner one. For something that is in neither there is no plate.
 *
 * One voice about waiting on the stage: while the stage shows the signs of what work
 * waits for (`signs`), "Waits most" is not one of the plates, since the sign on the shape that holds the work up
 * says how many wait; with the signs turned off it stands as it did. The other two do not change.
 */

/** Never more plates than this. */
export const MOST_PLATES = 3
/** "Waits most" stands once the line there has reached this many. */
const LINE = 3

const DAY = 86_400

export interface PlateInput {
  run: FactoryRun
  graph: FactoryGraph
  /** The what-if the run on the stage was worked out with; null for "No what-if". */
  whatIf: WhatIf | null
  /** What the run it is compared with came to; null when it is compared with nothing. */
  compared: RunFacts | null
  /** The diagram on the stage: '' the main one (`stageScope()` in `src/factory`). */
  scope: StationId
  /**
   * The shape work has waited at longest so far, with its line at the playhead and the compared run's (`was`:
   * null when no run is compared). Whoever asks decides which shape that is, and moves to another only when
   * that one leads by a fifth (`waitsMostSoFar` of `series.ts`). `longestLine` is the longest line so far, up to
   * the playhead: with it the plate, once it stands, stays while the line comes and goes.
   */
  waitsMost: { at: StationId; waiting: number; oldest: Seconds; was: number | null; longestLine?: number; longestWait?: Seconds } | null
  /**
   * The findings about the run (`findingsOf` of src/factory/findings, in its order). With them, "Failed, with no
   * way on" stands at the first `endedBadly` finding that carries `advice` (the drawing has no way on there) and
   * says how many pieces of work it names. Without them the record itself is read (`noWayOnAt`).
   */
  findings?: readonly RunFinding[]
  /**
   * True while the stage shows the signs of what work waits for (`useUI`'s `waits`): "Waits most" is left out
   * then. Where nobody says, and with the signs off, the plate stands as it did.
   */
  signs?: boolean
}

/* ------------------------------------------------------------ where a plate stands */

function labelOf(station: Station | undefined): string {
  return station?.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

/**
 * Where a plate about a shape of the run stands: on the shape itself when it is in the diagram on the stage, else
 * on the shape of that diagram it is inside (`inner` then names the one that was asked for). Null when nothing on
 * the stage leads to it.
 */
function standsOn(graph: FactoryGraph, id: StationId, scope: StationId): { node: ID; inner: string | null } | null {
  const asked = graph.stations.get(id)
  let station = asked
  for (let depth = 0; station && depth < 16; depth++) {
    if ((station.parent ?? '') === scope) return { node: station.nodeId, inner: station === asked ? null : labelOf(asked) }
    station = station.parent === null ? undefined : graph.stations.get(station.parent)
  }
  return null
}

/* ------------------------------------------------------------------- waits most */

const WEEKDAYS: Record<string, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' }

/**
 * When the run ends, as it follows "by": the weekday ("Saturday"); the hour ("17:00") for a run that ends on the
 * day it began; "the end" for a run of a week or more, in which a weekday comes round more than once.
 */
function endWords(run: FactoryRun): string {
  if (run.ended >= 7 * DAY) return 'the end'
  const [day, hour] = formatClock(run, run.ended).split(' ')
  if (run.ended < DAY && formatClock(run, 0).split(' ')[0] === day) return hour
  return WEEKDAYS[day] ?? day
}

function waitsMostPlate(input: PlateInput): Callout | null {
  const { run, graph, compared, scope, waitsMost } = input
  if (!waitsMost) return null
  const station = graph.stations.get(waitsMost.at)
  const place = standsOn(graph, waitsMost.at, scope)
  if (!station || !place) return null

  // Once its line has reached three (10.6): now, or at any moment up to the playhead.
  if (Math.max(waitsMost.waiting, waitsMost.longestLine ?? 0) < LINE) return null
  // The longest the line gets in the whole run.
  const longest = Math.max(run.stations[waitsMost.at]?.longestLine ?? 0, waitsMost.waiting)

  // The line now, then the longest of the whole run; the other run's number beside each while two are compared
  // and the other run knows the shape.
  const was = compared?.stations[waitsMost.at]
  const now = `${formatCount(waitsMost.waiting)} waiting now${waitsMost.was === null ? '' : `, was ${formatCount(waitsMost.was)}`}`
  const byTheEnd = `${formatCount(longest)} by ${endWords(run)}${was ? `, was ${formatCount(was.longestLine)}` : ''}`
  return {
    id: 'simulate.waitsMost',
    at: { node: place.node },
    title: place.inner === null ? 'Waits most' : `Waits most, inside: ${place.inner}`,
    text: `${now}. ${byTheEnd}.`,
    tone: 'warn',
  }
}

/* ------------------------------------------------------------------ the what-if */

/** A place the what-if's plate could stand, with the shapes of the run whose waiting says how much the what-if changed there. */
interface Place {
  callout: Callout
  measured: StationId[]
}

/** How many waiting places in a row a line is followed through before whoever serves it is found (as `shapeToChange` follows it). */
const SERVED_DEPTH = 8

/** Whose line each waiting place holds: for a shape, the waiting places whose line is for it. */
type Lines = ReadonlyMap<StationId, readonly StationId[]>

const NO_LINES: Lines = new Map()

/**
 * The waiting places whose line belongs to each shape (10.3: a line that stands in an inbox or a queue is seen
 * there and belongs to whoever serves it: the shape its hand-off leads to, of several the one that took most of
 * the work). It is `servedBy` of src/factory/findings, the reading the card's row "Inbox, for Reviewer" and
 * `shapeToChange` have, asked again through a waiting place that leads to another. A waiting place counts for
 * the shape that serves it in either of the two runs: a what-if may be the very thing that sends its work
 * another way.
 */
function linesOf(graph: FactoryGraph, runs: ReadonlyArray<Pick<RunFacts, 'stations'>>): Lines {
  const lines = new Map<StationId, StationId[]>()
  for (const place of graph.stations.values()) {
    if (place.role !== 'wait') continue
    for (const run of runs) {
      const seen = new Set<StationId>([place.id])
      let here = place.id
      for (let depth = 0; depth < SERVED_DEPTH; depth++) {
        const next = servedBy(run, graph, here)
        if (next === null || seen.has(next)) break
        if (graph.stations.get(next)?.role !== 'wait') {
          const held = lines.get(next)
          if (!held) lines.set(next, [place.id])
          else if (!held.includes(place.id)) held.push(place.id)
          break
        }
        seen.add(next)
        here = next
      }
    }
  }
  return lines
}

/** A shape and the waiting places whose line is for it: where the waiting says what a change at that shape did. */
function withLines(id: StationId, lines: Lines): StationId[] {
  return [id, ...(lines.get(id) ?? [])]
}

function plateFor(id: string, at: Callout['at'], inner: string | null, words: string): Callout {
  return { id: `simulate.whatIf.${id}`, at, title: inner === null ? 'What if' : `What if, inside: ${inner}`, text: words, tone: 'plain' }
}

/** Everything the what-if sets on one shape, the later change of a property over the earlier. */
function setOn(whatIf: WhatIf, graph: FactoryGraph, station: Station): Partial<NodeFactory> {
  const set: Record<string, unknown> = {}
  for (const change of whatIf.changes ?? []) {
    if (!change?.target || !change.set || 'edge' in change.target) continue
    if (stationsOf(graph, change.target).includes(station)) Object.assign(set, change.set)
  }
  return set as Partial<NodeFactory>
}

function setOnLink(whatIf: WhatIf, link: Link): Partial<EdgeFactory> {
  const set: Record<string, unknown> = {}
  for (const change of whatIf.changes ?? []) {
    const target = change?.target
    if (!target || !change.set || !('edge' in target)) continue
    if (target.edge === link.edgeId && (target.diagram ?? null) === link.diagram) Object.assign(set, change.set)
  }
  return set as Partial<EdgeFactory>
}

/**
 * Where one change of a what-if could have its plate, in the order of the graph: every shape or connector it
 * names that the stage can show. What a change did is measured at its shape (for a connector: at its two ends)
 * and in the waiting places whose line is for that shape (`lines`).
 */
function placesOf(change: WhatIf['changes'][number] | undefined, input: PlateInput & { whatIf: WhatIf }, lines: Lines): Place[] {
  const { whatIf, graph, scope } = input
  const here: Place[] = []
  const target = change?.target
  if (!target) return here
  if ('edge' in target) {
    for (const link of graph.links.values()) {
      if (link.edgeId !== target.edge || link.diagram !== (target.diagram ?? null)) continue
      const from = graph.stations.get(link.from)
      if (!from) continue
      const words = describeChangeHere({ target: edgeRefOf(link), set: setOnLink(whatIf, link) }, graph)
      if (words === '') continue
      const measured = [...withLines(link.from, lines), ...withLines(link.to, lines)]
      if ((from.parent ?? '') === scope) here.push({ callout: plateFor(link.id, { edge: link.edgeId }, null, words), measured })
      else {
        // A connector of a diagram inside a shape: the plate stands on the shape of the stage that it is inside.
        const place = standsOn(graph, link.from, scope)
        if (place) here.push({ callout: plateFor(link.id, { node: place.node }, `${labelOf(from)} to ${labelOf(graph.stations.get(link.to))}`, words), measured })
      }
    }
    return here
  }
  for (const station of stationsOf(graph, target)) {
    const place = standsOn(graph, station.id, scope)
    if (!place) continue
    const words = describeChangeHere({ target: nodeRefOf(station), set: setOn(whatIf, graph, station) }, graph)
    if (words !== '') here.push({ callout: plateFor(station.id, { node: place.node }, place.inner, words), measured: withLines(station.id, lines) })
  }
  return here
}

/**
 * The one plate of the what-if: "What if" over the change as it reads on its own shape or connector, without
 * the name: "2 at once (drawn: 1)", "skipped", "every 15 min (drawn: every 30 min)". It stands on the shape or
 * connector the what-if changes most: where the time work waited (`waited`) differs most between this run and
 * the run it is compared with (for a connector: at either of its ends). A line in a waiting place belongs to
 * whoever serves it (10.3), so a shape that is asked through an inbox is measured by the inbox's waiting too: a
 * second reviewer shortens the line in Inbox, and the plate stands on Reviewer. With nothing to compare with, or
 * when nothing waited differently anywhere, it stands on the first change the stage can show. A change that sets
 * nothing has no plate.
 *
 * Published on Simulate's face (ai-factory-toc.md, T9.5): the Bottleneck view's plate for what a thing to try
 * changes is this one, asked with the what-if it would make.
 */
export function whatIfPlate(input: PlateInput): Callout | null {
  const { whatIf, run, graph, compared } = input
  if (!whatIf) return null
  const lines = compared ? linesOf(graph, [run, compared]) : NO_LINES
  let best: Callout | null = null
  let most = 0
  for (const change of whatIf.changes ?? []) {
    for (const place of placesOf(change, { ...input, whatIf }, lines)) {
      best ??= place.callout
      if (!compared) return best
      let moved = 0
      for (const id of place.measured) {
        const was = compared.stations[id]
        const now = run.stations[id]
        if (was && now) moved = Math.max(moved, Math.abs(now.waited - was.waited))
      }
      if (moved > most) {
        most = moved
        best = place.callout
      }
    }
  }
  return best
}

/* ----------------------------------------------------------------------- failed */

/** How the last visit of work ended that stopped trying: it had a way on, and took it as often as it may. */
const GAVE_UP = 'gaveUp'

/** A place where pieces of work failed with no way on: how many, and what they were when they failed (null: not all of one kind). */
export interface NoWayOn {
  at: StationId
  count: number
  kind: WorkKindId | null
}

const NO_WAY_ON = new WeakMap<FactoryRun, { spans: number; ended: Seconds; at: NoWayOn[] }>()

/** What a piece of work was at its end. */
function lastKind(item: FactoryRun['items'][number]): WorkKindId | undefined {
  const kinds = item.kinds ?? []
  return kinds.length > 0 ? kinds[kinds.length - 1][1] : undefined
}

/**
 * Where pieces of work failed with no way on, most first; equal counts in the order of the record. Counted as
 * the reader's `cases()` say where work ended as failed (the piece of work that entered, followed through what it
 * became part of, at the shape of its last stretch of time), without the work that gave up after its laps: the
 * card tells the two apart, and so does the plate. One pass over the record, kept for as long as the record does
 * not grow.
 */
export function noWayOnAt(run: FactoryRun): NoWayOn[] {
  const known = NO_WAY_ON.get(run)
  if (known && known.spans === run.spans.length && known.ended === run.ended) return known.at
  const place = new Map<number, number>()
  run.items.forEach((item, index) => place.set(item.id, index))
  // The shape of the last stretch of time each item spent at one: a hop and a unit it holds apart.
  const last = new Array<StationId | undefined>(run.items.length)
  for (const span of run.spans) {
    if (span.via !== undefined || span.kind === 'move') continue
    const index = place.get(span.item)
    if (index !== undefined) last[index] = span.at
  }
  const counts = new Map<StationId, { count: number; kind: WorkKindId | null | undefined }>()
  for (const item of run.items) {
    if (item.parent !== null) continue
    let final = item
    for (let hops = 0; hops < 100_000 && final.fate === 'merged' && final.into !== null; hops++) {
      const next = run.items[place.get(final.into) ?? -1]
      if (!next || next === final) break
      final = next
    }
    if (final.fate !== 'failed' || final.outcome === GAVE_UP) continue
    const at = last[place.get(final.id) ?? -1]
    if (at === undefined) continue
    const kind = lastKind(final) ?? null
    const here = counts.get(at)
    if (!here) counts.set(at, { count: 1, kind })
    else {
      here.count++
      if (here.kind !== kind) here.kind = null
    }
  }
  const at = [...counts].map(([id, { count, kind }]): NoWayOn => ({ at: id, count, kind: kind ?? null })).sort((a, b) => b.count - a.count)
  NO_WAY_ON.set(run, { spans: run.spans.length, ended: run.ended, at })
  return at
}

const ENDED_AS = new WeakMap<FactoryRun, { items: number; ended: Seconds; kinds: Map<number, WorkKindId | null> }>()

/**
 * What each piece of work that entered was at its end, by its id: followed through what it became part of (a
 * batch, a join), as a finding names what ended ("7 pull requests ended at CI pipeline"). One pass over the
 * record, kept for as long as the record does not grow.
 */
function endedAs(run: FactoryRun): Map<number, WorkKindId | null> {
  const known = ENDED_AS.get(run)
  if (known && known.items === run.items.length && known.ended === run.ended) return known.kinds
  const place = new Map<number, number>()
  run.items.forEach((item, index) => place.set(item.id, index))
  const kinds = new Map<number, WorkKindId | null>()
  for (const item of run.items) {
    if (item.parent !== null) continue
    let final = item
    for (let hops = 0; hops < 100_000 && final.fate === 'merged' && final.into !== null; hops++) {
      const next = run.items[place.get(final.into) ?? -1]
      if (!next || next === final) break
      final = next
    }
    kinds.set(item.id, lastKind(final) ?? null)
  }
  ENDED_AS.set(run, { items: run.items.length, ended: run.ended, kinds })
  return kinds
}

/** The one kind the pieces of work of a finding ended as; null when they were not all of one kind. */
function kindOfCases(run: FactoryRun, cases: readonly number[]): WorkKindId | null {
  const kinds = endedAs(run)
  let kind: WorkKindId | null | undefined
  for (const id of cases) {
    const one = kinds.get(id) ?? null
    if (kind === undefined) kind = one
    else if (kind !== one) return null
  }
  return kind ?? null
}

function failedCallout(place: { node: ID; inner: string | null }, words: string): Callout {
  return { id: 'simulate.failed', at: { node: place.node }, title: place.inner === null ? 'Failed, with no way on' : `Failed, with no way on, inside: ${place.inner}`, text: words, tone: 'bad' }
}

/**
 * "Failed, with no way on", over how many: "7 pull requests". With the run's findings: on the shape of the first
 * `endedBadly` finding that carries `advice` and that the stage can show. Without them: where most work failed
 * with no way on in the record, among the shapes the stage can show.
 */
function failedPlate(input: PlateInput): Callout | null {
  const { run, graph, scope, findings } = input
  if (findings) {
    for (const finding of findings) {
      if (finding.code !== 'endedBadly' || !finding.advice || finding.at === undefined) continue
      const place = standsOn(graph, finding.at, scope)
      if (!place) continue
      const cases = finding.cases ?? []
      // A finding that names no piece of work is counted in the record, at its shape.
      const counted = cases.length > 0 ? null : noWayOnAt(run).find((one) => one.at === finding.at)
      const count = cases.length > 0 ? cases.length : (counted?.count ?? 0)
      if (!(count > 0)) continue
      return failedCallout(place, workWords(count, cases.length > 0 ? kindOfCases(run, cases) : (counted?.kind ?? null), graph))
    }
    return null
  }
  if (!(run.totals.failed > 0)) return null
  for (const { at, count, kind } of noWayOnAt(run)) {
    const place = standsOn(graph, at, scope)
    if (!place || !(count > 0)) continue
    return failedCallout(place, workWords(count, kind, graph))
  }
  return null
}

/* ------------------------------------------------------------------------ plates */

/**
 * The plates that stand on the stage for a run at a playhead, in the order they are taken: "Waits most", "What
 * if", "Failed, with no way on". Never more than three. While the signs of what work waits for are shown,
 * "Waits most" is not one of them.
 */
export function plates(input: PlateInput): Callout[] {
  const out: Callout[] = []
  const waits = input.signs ? null : waitsMostPlate(input)
  if (waits) out.push(waits)
  const tried = whatIfPlate(input)
  if (tried) out.push(tried)
  const failed = failedPlate(input)
  if (failed) out.push(failed)
  return out.slice(0, MOST_PLATES)
}
