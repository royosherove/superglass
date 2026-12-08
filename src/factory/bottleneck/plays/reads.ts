import { flattenToRoot, subDiagramsOf } from '../../../model/diagrams'
import type { ArchDocument, DiagramContent, EdgeRef, ID, NodeRef, ScenarioChange, Seconds, StationId } from '../../../model/types'
import { goesTo, lenderOf, usesOf } from '../../engine'
import type { FactoryGraph, Link, Station } from '../../engine'
import { saysNo } from '../../engine/problems'
import { formatRates } from '../../words'
import { inForce } from '../../simulate'
import type { InForce } from '../../simulate'
import { groundOf } from '../../waits'
import type { PlayContext } from '../types'

/**
 * What the things to try under 3, 4 and 5 read of a run and its drawing before they offer anything
 * (ai-factory-toc.md, T5.2 and T5.3): which shape is the bottleneck (C in the table of T5.3), what feeds it and
 * what comes after it, "the maker", a number in force, whether a change is in force already, and whether anybody
 * set the numbers a condition reads. Each reading has one writer, here, so that two things to try never mean two
 * shapes by "the maker". Pure: no React, no store.
 */

/* ------------------------------------------------------------- reasons a thing to try does not fit */

/** No shape is named for this run: the lead alone, nothing arrives, a verdict the rule does not know. */
export const NONE_NAMED = 'No bottleneck is named for this run.'
/** The run keeps up: nothing limits what gets done (row 6 of T4.1). */
export const KEEPS_UP = 'This run keeps up: nothing limits what gets done.'
/** T5.2: the change a thing to try would make is in force already. */
export const ALREADY_IN_WHAT_IF = 'This what-if already has this.'
export const ALREADY_DRAWN = 'The drawing already has this.'
/** The scenario's own change has it so (what "Keep this change and look for the next bottleneck" left): T5.2 names the other two. */
export const ALREADY_IN_SCENARIO = 'This scenario already has this.'

/* ----------------------------------------------------------------------------- names */

/** How a change names this shape. */
export function refOf(station: Pick<Station, 'nodeId' | 'diagram'>): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

/** How a change names this connector. */
export function linkRefOf(link: Pick<Link, 'edgeId' | 'diagram'>): EdgeRef {
  return link.diagram === null ? { edge: link.edgeId } : { edge: link.edgeId, diagram: link.diagram }
}

/** A shape's name in a sentence: what is written on it; one inside another names the outer shape first, as Simulate's sentences do. */
export function nameOf(graph: FactoryGraph, id: StationId | null | undefined): string {
  const station = id === null || id === undefined ? undefined : graph.stations.get(id)
  if (!station) return 'a shape that is gone'
  const own = station.label.trim() || 'a shape with no name'
  let top: Station | undefined = station
  for (let depth = 0; depth < 16 && top && top.parent !== null; depth++) top = graph.stations.get(top.parent)
  return top && top !== station ? `${top.label.trim() || 'a shape with no name'}, inside: ${own}` : own
}

/* ------------------------------------------------------------------------ the bottleneck */

/**
 * C of T5.3: the bottleneck, and where the run keeps up the shape most of the waiting is for. Null when the rule
 * names no shape, or names one the drawing no longer has.
 */
export function bottleneckOf(ctx: PlayContext): Station | null {
  const at = ctx.constraint.at
  return at === null ? null : (ctx.graph.stations.get(at) ?? null)
}

/** The verdicts of row 5 of T4.1: the run falls behind, its time was up, nothing finished. */
const FALLS_BEHIND: ReadonlySet<string> = new Set(['fallsBehind', 'timeUp', 'nothingFinished'])

/**
 * "C limits what gets done (the run falls behind)": C when a bottleneck is named, it limits what gets done and the
 * run is one of row 5 of T4.1. A rule that fails the work (row 4) and a run that stalled (row 3) are not that:
 * nothing there is cured by sending the bottleneck less.
 */
export function limitingOf(ctx: PlayContext): Station | null {
  const c = ctx.constraint
  if (c.none !== null || c.limits !== 'done' || !FALLS_BEHIND.has(ctx.verdict.kind)) return null
  return bottleneckOf(ctx)
}

/** Why `limitingOf` answers null, in the words of a row under "do not fit here". */
export function notLimiting(ctx: PlayContext): string {
  const c = ctx.constraint
  if (c.none === 'keepsUp') return KEEPS_UP
  if (c.none !== null || bottleneckOf(ctx) === null) return NONE_NAMED
  return 'This run does not fall behind: sending the bottleneck less would change nothing.'
}

/** Where the line of C is seen: the waiting place in front of it, the shape whose machines it lends; C itself otherwise. */
export function seenOf(ctx: PlayContext, c: Station): StationId {
  const seen = ctx.constraint.seenAt
  return seen !== null && ctx.graph.stations.has(seen) ? seen : c.id
}

/**
 * What arrives where C's line is seen and what leaves that line, as counts and as the two rates of one sentence
 * ("4.6 an hour", "1.2 an hour"). Both are read at one shape, as the verdict reads them ("Falls behind at Inbox:
 * 13 an hour arrive there, 2.3 an hour leave."), so that a card never has two numbers for what leaves one line:
 * what a waiting place hands on is what the shape behind it takes, the piece it has in hand at the end included.
 */
export function paceOf(ctx: PlayContext, c: Station): { arrived: number; finished: number; arrive: string; leave: string } {
  const seen = ctx.run.stations[seenOf(ctx, c)]
  const arrived = seen?.arrived ?? 0
  const finished = seen?.finished ?? 0
  const [arrive, leave] = formatRates(arrived, finished, ctx.run.ended)
  return { arrived, finished, arrive, leave }
}

/**
 * The run of this ground with no what-if on the stage, as the trail has it: what every what-if is compared with
 * (T5.4), and the run of what was kept while a what-if is looked at. Null: that run has no numbers in the trail.
 */
export function groundRow(tried: PlayContext['tried']): PlayContext['tried'][number] | null {
  return tried.find((row) => row.whatIf === null && !row.trial && row.before === null && row.totals !== null) ?? null
}

/* ------------------------------------------------------------- what feeds it, what comes after it */

interface Ways {
  /** For each shape, the shapes that send it work: by a hand-off toward done, a call or a use. */
  into: Map<StationId, StationId[]>
  /** For each shape, the shapes its hand-offs toward done lead to. */
  onward: Map<StationId, StationId[]>
  /** The shapes of the diagram inside each shape. */
  inside: Map<StationId, StationId[]>
}

const WAYS = new WeakMap<FactoryGraph, Ways>()

/**
 * What "Keep this change and look for the next bottleneck" kept of a thing to try, where the scenario still stands on what that keep left:
 * the entry of the view's store (`PlayContext.kept`) for that thing whose ground is the fingerprint of the
 * scenario's own changes from the first to some place among them. The store keeps an entry for this browser and
 * an undo does not reach it, so an entry whose ground the scenario no longer stands on says nothing.
 */
export function keptOn(ctx: PlayContext, play: string): PlayContext['kept'][number] | undefined {
  const entries = ctx.kept.filter((one) => one.play === play)
  if (entries.length === 0) return undefined
  const changes = ctx.scenario.changes ?? []
  for (let length = 1; length <= changes.length; length++) {
    const ground = groundOf({ changes: changes.slice(0, length) })
    const found = entries.find((one) => one.ground === ground)
    if (found) return found
  }
  return undefined
}

/** A hand-off that carries work toward done: one that asks for no outcome that says no (it sends work back or fails it). A way back is one that is not. */
export function towardDone(link: Link): boolean {
  return link.role === 'flow' && !saysNo(link.on)
}

function push(map: Map<StationId, StationId[]>, key: StationId, value: StationId): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function waysOf(graph: FactoryGraph): Ways {
  let ways = WAYS.get(graph)
  if (ways) return ways
  ways = { into: new Map(), onward: new Map(), inside: new Map() }
  for (const link of graph.links.values()) {
    if (towardDone(link)) {
      push(ways.into, link.to, link.from)
      push(ways.onward, link.from, link.to)
    } else if (link.role === 'call' || link.role === 'uses') push(ways.into, link.to, link.from)
  }
  for (const station of graph.stations.values()) if (station.parent !== null) push(ways.inside, station.parent, station.id)
  WAYS.set(graph, ways)
  return ways
}

/**
 * The shapes that feed a shape: those work passes on its way to it, along hand-offs that carry it toward done,
 * and those that ask it or use it. A way back is no way to it: the shape after the bottleneck that sends work
 * round again does not feed it. A shape inside another is fed by what feeds the outer one, and the shapes inside
 * a shape that feeds it feed it too. The shape itself is never among them.
 */
export function feeding(graph: FactoryGraph, at: StationId): ReadonlySet<StationId> {
  const ways = waysOf(graph)
  const seen = new Set<StationId>([at])
  const todo: StationId[] = [at]
  const out = new Set<StationId>()
  const add = (id: StationId): void => {
    if (seen.has(id)) return
    seen.add(id)
    out.add(id)
    todo.push(id)
  }
  // What feeds the shape this one is inside of feeds it too, by the way in.
  for (let up = graph.stations.get(at)?.parent ?? null, depth = 0; up !== null && depth < 16; up = graph.stations.get(up)?.parent ?? null, depth++) {
    seen.add(up)
    todo.push(up)
  }
  while (todo.length > 0) {
    const here = todo.pop() as StationId
    for (const from of ways.into.get(here) ?? []) add(from)
    if (out.has(here)) for (const inner of ways.inside.get(here) ?? []) add(inner)
  }
  return out
}

/** The shapes after a shape on the way to done: where its hand-offs toward done lead, and on. The shape itself is never among them. */
export function after(graph: FactoryGraph, at: StationId): ReadonlySet<StationId> {
  const ways = waysOf(graph)
  const out = new Set<StationId>()
  const todo: StationId[] = [at]
  while (todo.length > 0) {
    const here = todo.pop() as StationId
    for (const to of ways.onward.get(here) ?? []) {
      if (to === at || out.has(to)) continue
      out.add(to)
      todo.push(to)
    }
  }
  return out
}

/**
 * The shapes that serve a shape and what feeds it: the machines they use and the shapes they ask (a model, a
 * tool), and what those use and ask in turn. They do part of the work on its way to the shape: less of them
 * slows what feeds it. None of them is a shape that feeds it or the shape itself.
 */
export function serving(graph: FactoryGraph, at: StationId): ReadonlySet<StationId> {
  const fed = new Set<StationId>([at, ...feeding(graph, at)])
  const out = new Set<StationId>()
  const todo: StationId[] = [...fed]
  while (todo.length > 0) {
    const station = graph.stations.get(todo.pop() as StationId)
    if (!station) continue
    for (const id of [...station.calls, ...station.uses]) {
      const to = graph.links.get(id)?.to
      if (to === undefined || fed.has(to) || out.has(to)) continue
      out.add(to)
      todo.push(to)
    }
  }
  return out
}

/**
 * "The maker" of T5.3: the busiest shape with a limit that feeds C, or feeds the place C's line is seen in. Null
 * when no shape with a limit that work came to feeds it.
 */
export function makerOf(ctx: PlayContext, c: Station): Station | null {
  const { graph, run } = ctx
  const feeds = new Set<StationId>([...feeding(graph, c.id), ...feeding(graph, seenOf(ctx, c))])
  feeds.delete(c.id)
  let best: Station | null = null
  let most = -1
  for (const id of feeds) {
    const station = graph.stations.get(id)
    const row = run.stations[id]
    if (!station || !row || row.busy === null || !(row.arrived > 0) || station.role === 'none') continue
    if (row.busy > most) {
      most = row.busy
      best = station
    }
  }
  return best
}

/**
 * The shapes a shape uses: who lends each of its uses, by the engine's own readings (`usesOf`, `goesTo`): a use may
 * come out of a shape inside another, and is then that shape's and not the outer one's.
 */
export function lendersOf(graph: FactoryGraph, station: Station): StationId[] {
  const out: StationId[] = []
  for (const id of usesOf(graph, station)) {
    const link = graph.links.get(id)
    if (link) out.push(goesTo(link))
  }
  return out
}

/** The shapes that use a shape's machines, in the drawing's order: every shape one of whose uses that shape lends. */
export function usersOf(graph: FactoryGraph, lender: StationId): Station[] {
  const out: Station[] = []
  for (const station of graph.stations.values()) if (station.role !== 'none' && lendersOf(graph, station).includes(lender)) out.push(station)
  return out
}

/* ------------------------------------------------------------------- the numbers in force */

/** The number in force for a property of a shape or a connector: the what-if's, else the scenario's own, else what is drawn. */
export function inForceAt(ctx: PlayContext, target: NodeRef | EdgeRef, field: string): InForce | null {
  return inForce(ctx.graph, ctx.scenario, ctx.whatIf, target, field)
}

/** A number in force at a shape; what is drawn when the reading has none. */
export function numberAt(ctx: PlayContext, station: Station, field: 'workers' | 'takes' | 'every' | 'gathers' | 'patience' | 'costPerHour' | 'cost' | 'budget' | 'catches' | 'laps'): number {
  const value = inForceAt(ctx, refOf(station), field)?.value
  return typeof value === 'number' && Number.isFinite(value) ? value : station[field]
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b)
  return a === b
}

/**
 * T5.2: a thing to try is not offered when its change is in force already. The reason when every number these
 * changes set is the number in force: "This what-if already has this." where the what-if on the stage sets one of
 * them, else "This scenario already has this." where a change of the scenario's own does, else "The drawing already has this."
 * Null when the changes would change something.
 */
export function alreadySo(ctx: PlayContext, changes: readonly ScenarioChange[]): string | null {
  let from: InForce['from'] = 'drawn'
  let any = false
  for (const change of changes) {
    const target = change.target
    if ('concept' in target) return null
    for (const [field, value] of Object.entries(change.set as Record<string, unknown>)) {
      const now = inForceAt(ctx, target, field)
      if (!now || !sameValue(now.value, value)) return null
      any = true
      if (now.from === 'whatIf') from = 'whatIf'
      else if (now.from === 'scenario' && from === 'drawn') from = 'scenario'
    }
  }
  if (!any) return null
  return from === 'whatIf' ? ALREADY_IN_WHAT_IF : from === 'scenario' ? ALREADY_IN_SCENARIO : ALREADY_DRAWN
}

/* --------------------------------------------------------------------- usual numbers */

const STORED = new WeakMap<ArchDocument, { flat: ArchDocument; diagrams: Readonly<Record<ID, DiagramContent>> }>()

/** The numbers somebody wrote on a shape, as the document keeps them; undefined when the shape runs on its concept's alone. */
function storedOf(doc: ArchDocument, station: Station): Record<string, unknown> | undefined {
  let read = STORED.get(doc)
  if (!read) {
    const flat = flattenToRoot(doc)
    read = { flat, diagrams: subDiagramsOf(flat) }
    STORED.set(doc, read)
  }
  const content: DiagramContent | undefined = station.diagram === null ? read.flat : read.diagrams[station.diagram]
  return content?.nodes[station.nodeId]?.factory as Record<string, unknown> | undefined
}

/**
 * T5.2, `usual`: true when nobody set the numbers a condition reads: none of these properties is written on any
 * of these shapes, and neither the scenario nor the what-if on the stage sets one. The row then says "Read from
 * usual numbers."
 */
export function nobodySet(ctx: PlayContext, stations: ReadonlyArray<Station | null | undefined>, fields: readonly string[]): boolean {
  for (const station of stations) {
    if (!station) continue
    const stored = storedOf(ctx.doc, station)
    for (const field of fields) {
      if (stored !== undefined && stored[field] !== undefined) return false
      const now = inForceAt(ctx, refOf(station), field)
      if (now && now.from !== 'drawn') return false
    }
  }
  return true
}

/** The numbers every "too few at once" reads of a shape: how many at once, how long a visit takes, and its hours. */
export const PACE_FIELDS: readonly string[] = ['workers', 'takes', 'hours']

/* ------------------------------------------------------------------------- lead time */

const LEAD = new WeakMap<object, { size: number; lead: Seconds }>()

/**
 * All lead time of a run: for every piece of work, from entering to its end, or to the end of the run while it is
 * open. What "a tenth of the lead time" is a tenth of (`THRESHOLDS.lineShare`, as the finding `waitsMost` has it).
 */
export function allLead(ctx: PlayContext): Seconds {
  const { run, reader } = ctx
  const kept = LEAD.get(run)
  if (kept && kept.size === run.spans.length) return kept.lead
  let lead = 0
  for (const work of reader.cases()) lead += Math.max(0, (work.ended ?? run.ended) - work.born)
  LEAD.set(run, { size: run.spans.length, lead })
  return lead
}

/* ------------------------------------------------------------- what the record says of one shape */

/** What a pass over the record says of the visits to one shape: the time held for a machine and who lent it, all the time spent there, and the kinds of work. */
export interface VisitsAt {
  /** How many visits were held for a machine, the time they were held in all, and the shape that lent most of it. */
  held: Seconds
  heldVisits: number
  lender: StationId | null
  /** All the time work spent at the shape (in line, held, worked on), and how many visits that was. */
  spent: Seconds
  visits: number
  /** For each kind of work that was worked on here: how many visits, and their time at work in all. */
  kinds: ReadonlyMap<string, { visits: number; worked: Seconds }>
}

const VISITS = new WeakMap<object, { size: number; at: Map<StationId, VisitsAt> }>()

/**
 * One pass over the record for one shape, kept for as long as the record does not grow. Which shape lends the
 * machine a hold waits for is the engine's own reading (`lenderOf`), never a second one.
 */
export function visitsAt(ctx: PlayContext, at: StationId): VisitsAt {
  const { run, graph } = ctx
  let kept = VISITS.get(run)
  if (!kept || kept.size !== run.spans.length) {
    kept = { size: run.spans.length, at: new Map() }
    VISITS.set(run, kept)
  }
  const known = kept.at.get(at)
  if (known) return known
  // The engine's reading is asked only when a hold for a machine stands at this shape: it is a pass of its own.
  let lender: ((span: number) => StationId | undefined) | null = null
  const lent = new Map<StationId, number>()
  const kinds = new Map<string, { visits: number; worked: Seconds }>()
  let held = 0
  let heldVisits = 0
  let spent = 0
  let visits = 0
  const spans = run.spans
  for (let place = 0; place < spans.length; place++) {
    const span = spans[place]
    if (span.at !== at || span.kind === 'move' || span.via !== undefined) continue
    const length = Math.max(0, span.end - span.start)
    spent += length
    if (span.kind === 'hold' && span.reason === 'machine') {
      held += length
      heldVisits++
      lender ??= lenderOf(run, graph)
      const from = lender(place)
      if (from !== undefined) lent.set(from, (lent.get(from) ?? 0) + length)
    }
    if (span.kind !== 'work') continue
    visits++
    const item = run.items[span.item]
    let kind = ''
    for (const [since, id] of item?.kinds ?? []) if (since <= span.start) kind = id
    const row = kinds.get(kind)
    if (row) {
      row.visits++
      row.worked += length
    } else kinds.set(kind, { visits: 1, worked: length })
  }
  let most: StationId | null = null
  for (const [id, time] of lent) if (most === null || time > (lent.get(most) ?? 0)) most = id
  const out: VisitsAt = { held, heldVisits, lender: most, spent, visits, kinds }
  kept.at.set(at, out)
  return out
}

/** The slow lead time is this many times the typical one or more: the order of a line then decides which work is late (T5.3, rows 20 and 28). */
export const LATE_TIMES = 3
