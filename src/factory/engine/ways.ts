import { isBadOutcome, isTour, leadStart } from '../../model/factory'
import type { EdgeFactory, ID, LinkId, RunItem, RunSpan, Scenario, ScenarioStep, Seconds, StationId, StepHop, WorkKindId } from '../../model/types'
// The file that holds `outcomeWords`, not the folder: src/factory/words/index.ts imports the engine (delta.ts), which would make a circle.
import { outcomeWords } from '../words/format'
import { comesFrom, goesTo, outOf } from './graph'
import { passedOver } from './passedOver'
import { readRun } from './reader'
import { simulate } from './simulate'
import { copiesOf, endOf, hopAlong, hopsIn, refOf, startOf, stationAt, stepsIn, travels } from './toldSteps'
import type { FactoryGraph, Link, Station, WayOn } from './types'

/**
 * Where a told scenario can go on, and where its work is (docs/design/ai-factory-spec.md, 4.1, 4.2). The engine's
 * by contract (declared in types.ts, exported by index.ts) and Story's to write: the Story tab lists `waysOn`
 * under "Ways on from {shape}" and names that shape from `toldAt`.
 *
 * One condition rules this file: **it never offers a step the engine would refuse.** The drawing says which
 * connectors could lead on (the rules above `findWays`); every one of them is then tried on the engine, as the
 * story stands after those steps, and offered only when the engine takes it and passes over nothing it took
 * before. So a scenario's own changes, a shape that never opens, a line that runs out and whose turn it is
 * among several pieces of told work are the engine's to say, not this file's to guess. ways.test.ts takes every
 * way offered and runs it.
 *
 * The told work is the lead and whatever else the story has sent (a step out of a source no told work is at sends
 * a new piece, T5): `toldAt` says where each of them stands, the lead first, and the ways lead on from all of them.
 * Which way comes first is asked of the engine too: how a visit ended is read from its record (before any step, from
 * the record of the lead going by itself), and a hand-off is read as a run reads it, under the scenario's changes.
 *
 * Both answers are remembered for a graph and a scenario (as objects) and a count of steps: the Story tab asks at
 * every render. Each call hands out a copy of its own, so nothing a caller does to an answer reaches the next.
 */

/* ------------------------------------------------------------ the list of steps */

/** How many steps have been told: `afterStep` counts steps, 0 is before the first; absent, all of them. */
function countOf(scenario: Scenario, afterStep: number | undefined): number {
  const all = stepsIn(scenario).length
  if (afterStep === undefined || Number.isNaN(afterStep)) return all
  return Math.min(all, Math.max(0, Math.floor(afterStep)))
}

/* ------------------------------------------------------------ reading the graph */

/** A shape's name on one line, as the sentences of a story say it (a label can be written on two). */
function nameOf(station: Station | undefined): string {
  return station?.label.replace(/\s+/g, ' ').trim() || 'a shape with no name'
}

/**
 * Where the engine starts the lead (R3): where the scenario's first start says; with nothing listed, at the shape
 * the first step that moves leaves, else at the first entry. A tour has no lead, and neither has a scenario whose
 * first start names a shape that is not there.
 */
export function leadEnters(graph: FactoryGraph, scenario: Scenario): Station | undefined {
  if (isTour(scenario)) return undefined
  const start = leadStart(scenario)
  if (start) return start.at ? stationAt(graph, start.at) : undefined
  for (const step of stepsIn(scenario)) {
    for (const hop of hopsIn(step)) {
      for (const link of copiesOf(graph, hop)) if (travels(link)) return graph.stations.get(startOf(link, hop))
    }
  }
  const first = graph.entries[0]
  return first === undefined ? undefined : graph.stations.get(first)
}

/* ------------------------------------------------------------ where the told work is */

/** A piece of told work (the lead, or work the story sent after it), or a part of one after a split, and where it stands. */
interface Piece {
  at: StationId
  /** How its visit there ended, where the record says: what a single piece of work leaves that shape with. */
  outcome: string | null
  /** The kind it came to that shape as: what a hand-off that takes one kind only looks at (R11). */
  kind: WorkKindId
  /** The moment its visit there ended, in the run's seconds: the moment a hand-off out of there is read at (R16). */
  when: Seconds
  /** How often the piece of work it is, or is a part of, has travelled each hand-off so far (R19). */
  gone: ReadonlyMap<LinkId, number>
  /** Where it stands at a shape with a diagram inside as the doorway it came in by: the shape inside it went in at, when the connector that brought it says one (I10). */
  wentIn?: StationId
}

const NOWHERE_YET: ReadonlyMap<LinkId, number> = new Map()

/**
 * How the lead's visit to the shape it starts at ends, and when, before any step has moved it: asked of the engine,
 * as everything here is. The scenario with no steps is worked out as the lead alone, which then goes by the rules
 * of a single piece of work, and its record says how its first stay ended: with one of the shape's outcomes as the
 * scenario's changes have them (R10, R16), with the outcome an answer brought (R10), or with the outcome the work
 * came out of the diagram inside the shape with (I3). A shape's first outcome as drawn says none of the three.
 */
function firstVisit(graph: FactoryGraph, scenario: Scenario, enters: Station): Pick<Piece, 'outcome' | 'when'> {
  // Started where the story starts it: with nothing listed the engine would start an untold lead at the first entry.
  const starts = leadStart(scenario) ? scenario.starts : [{ at: refOf(enters), when: 0 }]
  const run = simulate(graph, { ...scenario, steps: [], starts, expects: [] }, { part: 'lead' })
  const lead = run.items.find((item) => item.parent === null && !item.call)
  if (!lead) return { outcome: null, when: 0 }
  const inside = `${enters.id}/`
  let outcome: string | null = null
  for (const span of run.spans) {
    if (span.item !== lead.id || span.via !== undefined) continue
    if (span.kind === 'move') {
      // What it does in the diagram inside the shape is part of its stay; the first hop that is not ends the stay.
      if (span.at.startsWith(inside)) continue
      return { outcome: outcome ?? 'done', when: span.start }
    }
    if (span.at === enters.id && span.outcome !== undefined) outcome = span.outcome
  }
  // It went no further: its journey ended there, or it waits there for good.
  return { outcome: lead.ended === null ? null : lead.outcome || outcome || 'done', when: lead.ended ?? run.ended }
}

/**
 * A piece of work inside a shape with a diagram is said to stand at that shape for as long as no step has moved it
 * in there during this stay: a story that stays outside leaves the inside to run by itself (T7), and goes on from
 * the doorway. `history`: the spans of the piece, and before it was a piece of its own those of the work it was
 * copied from, in the order of the record. `toldBy`: true for a hop that a step of the story names (what runs by
 * itself inside carries the step that brought the work to the door). Work the scenario starts inside a shape
 * never came through its door: it is where it is. `toldFrom`: true when, after the span `since`, a step of the
 * story took a connector of the diagram outside at a shape inside `within` (one that says it comes out of that
 * shape): the work was told inside during this stay (I16 a), and stands where it is. `wayIn`: the shape inside
 * that a hop says the work goes in at (I10), if it says one: the answer's `wentIn`, for work that stands at the door.
 */
function outside(
  place: StationId,
  history: readonly RunSpan[],
  toldBy: (span: RunSpan) => boolean,
  toldFrom: (within: string, since: number) => boolean,
  wayIn: (hop: RunSpan) => StationId | undefined,
): { at: StationId; wentIn?: StationId } {
  for (let slash = place.indexOf('/'); slash >= 0; slash = place.indexOf('/', slash + 1)) {
    const door = place.slice(0, slash)
    const within = `${door}/`
    let cameIn = false
    let toldInside = false
    let since = -1
    let before = -1
    for (let i = history.length - 1; i >= 0 && !cameIn && !toldInside; i--) {
      const span = history[i]
      if (!span.at.startsWith(within)) {
        cameIn = true
        since = span.id
        before = i
      } else if (span.kind === 'move' && toldBy(span)) toldInside = true
    }
    if (cameIn && !toldInside && !toldFrom(within, since)) {
      // The hop that brought it to the door: the last one before its stay there (its wait and its work at the door lie between).
      while (before >= 0 && history[before].kind !== 'move' && history[before].at === door) before--
      const hop = before >= 0 && history[before].kind === 'move' ? history[before] : undefined
      const wentIn = hop === undefined ? undefined : wayIn(hop)
      return wentIn?.startsWith(within) ? { at: door, wentIn } : { at: door }
    }
  }
  return { at: place }
}

/**
 * Where the told work stands once the first `count` steps have been told: the scenario cut to those steps is worked
 * out as the lead alone, and every piece of the lead that has not become part of other work is at the shape its
 * last span leaves it at; after it, in the order they entered, the pieces of work the story sent from a source
 * (T5), which the same run tells. Work whose journey has ended is at the shape it ended at (a story goes on from
 * there), and work that waits for good is at the shape it waits at (the engine then takes nothing on from there).
 */
function standsAt(graph: FactoryGraph, scenario: Scenario, count: number): Piece[] {
  if (isTour(scenario)) return []
  const steps = stepsIn(scenario).slice(0, count)
  const enters = leadEnters(graph, scenario)
  if (!steps.some((step) => hopsIn(step).some((hop) => copiesOf(graph, hop).some(travels)))) {
    // Before any step has moved anything the lead is where the engine starts it, sent as the kind its start says,
    // else as what the shape it starts at makes, else as a task (R3); how its visit there ends, the engine says.
    if (!enters || enters.role === 'none') return []
    return [{ at: enters.id, kind: leadStart(scenario)?.kind || enters.makes || 'task', gone: NOWHERE_YET, ...firstVisit(graph, scenario, enters) }]
  }

  const run = simulate(graph, { ...scenario, steps, expects: [] }, { part: 'lead' })
  const reader = readRun(run, graph)
  // In the lead's part only the lead arrives and what the story sends: every piece of work of this run is told work.
  const cases = reader.cases()
  const told = [...cases.filter((one) => one.lead), ...cases.filter((one) => !one.lead)].map((one) => one.case)
  if (told.length === 0) {
    const first = run.items.find((item) => item.parent === null)?.case
    if (first !== undefined) told.push(first)
  }

  /** The hop is one a step of the story names: the connector, in its diagram. */
  const toldBy = (span: RunSpan): boolean => {
    const link = graph.links.get(span.at)
    const step = span.step === undefined ? undefined : steps.find((one) => one.id === span.step)
    return !!link && !!step && hopsIn(step).some((hop) => hop.edge === link.edgeId && (hop.diagram ?? null) === link.diagram)
  }

  const pieces: Piece[] = []
  told.forEach((caseId, nth) => {
    const { items, spans } = reader.caseOf(caseId)
    const byId = new Map<number, RunItem>()
    const spansOf = new Map<number, RunSpan[]>()
    for (const item of items) {
      byId.set(item.id, item)
      spansOf.set(item.id, [])
    }
    // A unit in use is a span at the shape that lends it: the work is not there.
    for (const span of spans) if (span.via === undefined) spansOf.get(span.item)?.push(span)
    /** What happened to a piece: its own spans, after those of the work it was copied from up to then. */
    const historyOf = (item: RunItem, depth = 0): RunSpan[] => {
      const own = spansOf.get(item.id) ?? []
      const parent = item.parent === null || depth > 32 ? undefined : byId.get(item.parent)
      if (!parent || parent.call) return own
      const born = own[0]?.id ?? Infinity
      return [...historyOf(parent, depth + 1).filter((span) => span.id < born), ...own]
    }
    /** A step of the story took a connector of the diagram outside at a shape inside `within`, after the span `since`: a call or a hand-off that comes out of that shape (against the arrow: that goes in there). */
    const toldFrom = (within: string, since: number): boolean =>
      spans.some((span) => {
        if (span.id <= since || span.kind !== 'move' || !toldBy(span)) return false
        const link = graph.links.get(span.at)
        return (span.back ? link?.toInside : link?.fromInside)?.startsWith(within) === true
      })
    /** The shape inside its end that a hop says the work goes in at (against the arrow: the one it says it comes out of). */
    const wayIn = (hop: RunSpan): StationId | undefined => {
      const link = graph.links.get(hop.at)
      return hop.back ? link?.fromInside : link?.toInside
    }
    // The hand-offs this piece of work and its parts have travelled, as the engine counts them for the way least gone (R19).
    const gone = new Map<LinkId, number>()
    for (const span of spans) if (span.kind === 'move' && !span.back && byId.get(span.item)?.call === false) gone.set(span.at, (gone.get(span.at) ?? 0) + 1)

    for (const item of items) {
      // A call is not the work, and work that became part of other work (a join, a batch) is where that is.
      if (item.call || item.fate === 'merged') continue
      const own = spansOf.get(item.id) ?? []
      const last = own[own.length - 1]
      let place: StationId | undefined
      if (last === undefined) place = nth === 0 && item.parent === null ? enters?.id : undefined
      else if (last.kind !== 'move') place = last.at
      else {
        const link = graph.links.get(last.at)
        place = link === undefined ? undefined : last.back ? link.from : link.to
      }
      if (place === undefined || !graph.stations.has(place)) continue
      // What its hops made of it (a hop carries a kind, or leaves a shape that makes one: R11). What the shape it
      // stands at makes of it comes with the hop out of there, and is in the record only once a journey has ended (K19).
      let kind: WorkKindId = item.kinds[0]?.[1] ?? 'task'
      for (const span of own) {
        const link = span.kind === 'move' && !span.back ? graph.links.get(span.at) : undefined
        if (link) kind = link.carries || graph.stations.get(comesFrom(link))?.makes || kind
      }
      pieces.push({ ...outside(place, historyOf(item), toldBy, toldFrom, wayIn), outcome: item.ended !== null && item.outcome ? item.outcome : null, kind, when: item.ended ?? run.ended, gone })
    }
  })
  return pieces
}

/* ------------------------------------------------------------------- ways on */

/** `several`: the told work stands at more than one shape, so a row that leaves one of them says which. */
function wayAlong(graph: FactoryGraph, link: Link, kind: WayOn['kind'], several: boolean): WayOn {
  const to = graph.stations.get(link.to) as Station
  let label = nameOf(to)
  // The hop of the other three kinds does not leave the shape the lead is at: the row says where it starts. So
  // does a `next` row once the work is split or a second piece is about: two parts that hand on to one join
  // would else be two rows that read the same.
  if (kind !== 'next' || several) label += `, from ${nameOf(graph.stations.get(comesFrom(link)))}`
  if (link.on !== '') label += `, on ${outcomeWords(link.on)}`
  if (link.role === 'call') label += ', a call'
  return { hop: hopAlong(link), to: refOf(to), role: link.role, on: link.on, kind, label }
}

/** What decides which hand-off takes the work (R11), as a run reads it at a moment. */
type Taking = Pick<EdgeFactory, 'on' | 'only' | 'share'>

/**
 * A hand-off as a run of this scenario reads it at a moment (R16): as drawn, and where the scenario's own changes
 * that name the connector are in force then, as they say; the last one that sets a property has it. (A what-if is
 * not part of a story: the engine tells a story with the scenario's changes alone.)
 */
function takingAs(scenario: Scenario): (link: Link, when: Seconds) => Taking {
  const changes = (scenario.changes ?? []).filter((change) => change?.target && 'edge' in change.target && change.set)
  if (changes.length === 0) return (link) => link
  return (link, when) => {
    let read: Taking = link
    for (const change of changes) {
      const target = change.target as { edge: ID; diagram?: ID }
      if (target.edge !== link.edgeId || (target.diagram ?? null) !== link.diagram) continue
      if (when < (change.from ?? 0) || when >= (change.until ?? Infinity)) continue
      const set = change.set as Partial<Taking>
      read = {
        on: 'on' in set ? (set.on as string) : read.on,
        only: 'only' in set ? (set.only as Taking['only']) : read.only,
        share: 'share' in set ? (set.share as number) : read.share,
      }
    }
    return read
  }
}

/**
 * The ways the story can go on once the first `count` steps have been told, with the told work (the lead and its
 * parts, then what the story sent after it) where `pieces` says, in this order:
 *
 * 1. `next`: the hand-offs out of each shape told work is at, the one a single piece of work takes first (the
 *    hand-offs for the outcome its visit ends with, else those that ask for nothing; of those the one that piece
 *    of work has travelled least often, then the largest share, then the one drawn first: R10, R11, R19; each
 *    read as the run reads it when the visit ends, under the scenario's changes: R16; out of a waiting place the
 *    first drawn that a shape can take: R6), the others as drawn;
 *    then the hand-offs out of the shapes whose diagram it is inside;
 * 2. `next`: the calls out of each shape it is at;
 *
 *    Where a connector says which shape inside it comes out of (`Link.fromInside`), a shape's hand-offs and calls
 *    are read as a run reads them (`outOf`): at a shape inside, its own and then the ones of the diagram outside
 *    that come out of it; out of the shape whose diagram the work is inside, the hand-offs that say no way out
 *    (one that says a way out is the way on of the shape it names). Told work that stands at the outer shape
 *    itself is offered those first and then the others: there a step is a forced choice, whichever shape the
 *    work came out of. And where the connector that brought it there says which shape inside it goes in at
 *    (`Link.toInside`), and no step has moved it inside yet, the ways on from that shape come before the outer
 *    shape's: its own hand-offs, then the ones of the diagram outside that come out of it, then its calls (I16 a:
 *    the work goes in there, and a step along one of them is told from there). Their rows say where they start;
 * 3. `nested`: the calls out of a shape a call of the story is being served at, the one called last first (T3);
 * 4. `pickUp`: the hand-offs out of the waiting place the last call rests at: someone picks the call up;
 * 5. `newWork`: the hand-offs out of a source of the main diagram no told work is at (T5).
 *
 * Never a relation or a `uses` connector, never a hop against an arrow, never the first step into a diagram
 * inside a shape that the work came to with no way in said (a story the ways walk stays outside the shapes; one
 * that was written inside goes on inside).
 * A tour has no lead and is offered nothing; a story that has begun and whose work is nowhere cannot go on.
 *
 * The rules say which connectors come into question and in which order. Whether one of them can happen is the
 * engine's to say, and only the engine's: every one is tried (the story cut after those steps with the way put
 * in), and nothing is left out by a guess from the drawing. So a call out of a shape whose visit an answer has
 * ended (R10), out of a waiting place, out of a shape whose inside is what runs (I2) or out of a source the work
 * came in at, and a hand-off out of a waiting place into a shape that never opens (R6), are not offered because
 * the engine refuses them, and are offered where it does not (the scenario's own changes open a shape; the
 * answer to a call is not the one the drawing suggests).
 */
function findWays(graph: FactoryGraph, scenario: Scenario, count: number, pieces: readonly Piece[]): WayOn[] {
  if (isTour(scenario)) return []
  const steps = stepsIn(scenario).slice(0, count)
  const begun = steps.some((step) => hopsIn(step).some((hop) => copiesOf(graph, hop).some(travels)))
  const enters = leadEnters(graph, scenario)

  const places: Station[] = []
  const endsAs = new Map<StationId, string>()
  /** The piece of told work that says how a shape is left: the first that stands there. */
  const first = new Map<StationId, Piece>()
  /** For a shape told work stands at as the doorway it came in by: the shape inside that the connector that brought it says it goes in at (I10). */
  const wentIn = new Map<StationId, Station>()
  for (const piece of pieces) {
    const station = graph.stations.get(piece.at)
    if (!station || station.role === 'none') continue
    if (!places.includes(station)) places.push(station)
    if (piece.outcome !== null && !endsAs.has(station.id)) endsAs.set(station.id, piece.outcome)
    if (!first.has(station.id)) first.set(station.id, piece)
    const inside = piece.wentIn === undefined ? undefined : graph.stations.get(piece.wentIn)
    if (inside && inside.role !== 'none' && !wentIn.has(station.id)) wentIn.set(station.id, inside)
  }
  const here = new Set(places.map((station) => station.id))
  if (begun && places.length === 0) return []

  /**
   * The copy of the connector a hop names that the story is at when the step is told: one that starts where told
   * work or a call is then, as the steps before it say; only when they do not say, the one that starts where the
   * work is now. A step told behind one door of a diagram is not a step behind the door the work is in now.
   */
  const linkOf = (hop: StepHop, near: (id: StationId) => boolean): Link | undefined => {
    const copies = copiesOf(graph, hop).filter(travels)
    return copies.find((link) => near(startOf(link, hop))) ?? copies.find((link) => here.has(startOf(link, hop))) ?? copies[0]
  }

  /** Where each call of the story that is still being served rests: the one made first first, a call made by the shape that serves it after it. */
  let open: StationId[] = []
  /** The story has made its first hop or call: the work is in the factory. */
  let opened = false
  /** Where every piece of told work rests, as the hops of the story so far say, and the split each is a part of (0: whole). */
  const spots: StationId[] = []
  const partOf: number[] = []
  let splitsMade = 0
  const came = (id: StationId, split = 0): void => {
    spots.push(id)
    partOf.push(split)
  }
  /** The first hop or call of the story: the lead is where the engine starts it, else where that step leaves. */
  const begin = (from: StationId): void => {
    if (opened) return
    opened = true
    came(enters?.id ?? from)
  }
  /** Takes the piece of work a hop that starts at a shape moves: one that is there, inside it, or at the door of the diagram the shape is in. -1: none. */
  const lift = (from: StationId): number => {
    let at = spots.indexOf(from)
    if (at < 0) at = spots.findIndex((spot) => spot.startsWith(`${from}/`) || from.startsWith(`${spot}/`))
    if (at < 0) return -1
    const [split] = partOf.splice(at, 1)
    spots.splice(at, 1)
    return split
  }
  const drop = (to: Station, split: number): void => {
    // The parts of one split that come together at a join are one piece of work again.
    if (to.joins && split > 0 && spots.some((spot, at) => spot === to.id && partOf[at] === split)) return
    came(to.id, split)
  }
  const mainSource = (id: StationId): boolean => graph.stations.get(id)?.role === 'source' && graph.stations.get(id)?.parent === null
  for (const step of steps) {
    const hops = hopsIn(step)
    if (hops.length === 0) continue
    // Told work is at the shape, inside it, or at the door of the diagram the shape is in (as `lift` finds it); or a call rests there.
    const near = (id: StationId): boolean => spots.some((spot) => spot === id || spot.startsWith(`${id}/`) || id.startsWith(`${spot}/`)) || open.includes(id)
    if (hops.length > 1) {
      // A split or a join: the work moves, and whatever it asked has been answered.
      open = []
      const leaving = new Map<StationId, number>()
      for (const hop of hops) {
        const link = linkOf(hop, near)
        if (link?.role !== 'flow') continue
        const from = startOf(link, hop)
        const to = graph.stations.get(endOf(link, hop))
        begin(from)
        // The work goes down the first hop out of a shape, a copy down each of the others: the parts of one split.
        let split = leaving.get(from)
        if (split === undefined) {
          const was = lift(from)
          if (was >= 0 || mainSource(from)) {
            // Several hops out of one shape are a new split; one hop out of it is a part going on as the part it is.
            const fan = hops.filter((one) => {
              const other = linkOf(one, near)
              return other?.role === 'flow' && startOf(other, one) === from
            }).length
            split = fan > 1 ? ++splitsMade : Math.max(was, 0)
            leaving.set(from, split)
          }
        }
        if (split !== undefined && to) drop(to, split)
      }
      continue
    }
    const hop = hops[0]
    const link = linkOf(hop, near)
    if (!link) continue
    if (link.role === 'call') {
      begin(link.from)
      // I13: a call that says a way out is made by the shape inside it names, and one that says a way in is served
      // at the shape inside it goes in at (the connector's own ends where it says neither).
      const asks = comesFrom(link)
      const serves = goesTo(link)
      const depth = Math.max(open.lastIndexOf(asks), open.lastIndexOf(link.from))
      // Out of a shape that serves a call of the story: the calls that shape made before are over, this one is open.
      if (depth >= 0) open = [...open.slice(0, depth + 1), serves]
      // Out of a shape told work is at, as the story stood then: every call before it is over.
      else if (spots.includes(link.from) || here.has(link.from) || spots.includes(asks) || here.has(asks)) open = [serves]
      continue
    }
    const top = open[open.length - 1]
    if (top !== undefined && top === startOf(link, hop) && graph.stations.get(top)?.role === 'wait') {
      // Someone picks the call up from where it waits.
      open = [...open.slice(0, -1), endOf(link, hop)]
      continue
    }
    // The work moves on: whatever it asked has been answered.
    open = []
    const from = startOf(link, hop)
    const to = graph.stations.get(endOf(link, hop))
    begin(from)
    // The piece of work that is there travels it; from a source nothing told is at, a new one (T5).
    const split = lift(from)
    if (to && (split >= 0 || mainSource(from))) drop(to, Math.max(split, 0))
  }

  /** The engine, asked: the story as it stands after those steps with the way put in is one it tells, and it passes over nothing it took before. */
  const told: Scenario = { ...scenario, steps: [...steps], expects: [] }
  let probeId = 'way-on'
  while (steps.some((step) => step.id === probeId)) probeId += "'"
  let refusedBefore: Set<ID> | undefined
  /** What the engine said of each connector it was asked about: one is asked once. */
  const taken = new Map<LinkId, boolean>()
  const engineTakes = (link: Link): boolean => {
    let takes = taken.get(link.id)
    if (takes !== undefined) return takes
    refusedBefore ??= passedOver(graph, told)
    const probe: ScenarioStep = { id: probeId, hops: [hopAlong(link)], say: '' }
    takes = true
    for (const id of passedOver(graph, { ...told, steps: [...steps, probe] })) if (!refusedBefore.has(id)) takes = false
    taken.set(link.id, takes)
    return takes
  }

  const ways: WayOn[] = []
  const tried = new Set<LinkId>()
  /** `inside`: the way starts at the shape inside that the work went in at, not at the shape it stands at: its row says where it starts. */
  const offer = (link: Link, kind: WayOn['kind'], inside = false): void => {
    if (tried.has(link.id)) return
    tried.add(link.id)
    if (!graph.stations.has(link.from) || !graph.stations.has(link.to)) return
    if (engineTakes(link)) ways.push(wayAlong(graph, link, kind, places.length > 1 || inside))
  }
  const linksOf = (ids: readonly LinkId[]): Link[] => ids.map((id) => graph.links.get(id)).filter((link): link is Link => link !== undefined)

  const read = takingAs(scenario)
  /**
   * The hand-off a single piece of work takes out of a shape its visit ends at with that outcome (R11, R19), each
   * hand-off read as the run reads it at that moment (R16): among those that ask for the outcome, else for nothing,
   * one that takes its kind only, else those that take any kind; of those the one the piece has travelled least
   * often, then the largest share, then the first drawn. Out of a waiting place the first drawn of them: it keeps
   * the work until one of the shapes it leads to can take it, and whichever can first has it (R6), so no share is
   * read there and no way is preferred for not having been gone. (One that never opens the engine refuses.)
   */
  const mainWay = (from: Station, flows: readonly Link[], outcome: string, piece: Piece | undefined): Link | undefined => {
    const when = piece?.when ?? 0
    const gone = piece?.gone ?? NOWHERE_YET
    const taking = (on: string): Link[] => {
      const asked = flows.filter((link) => read(link, when).on === on)
      const mine = asked.filter((link) => {
        const only = read(link, when).only
        return only && only === piece?.kind
      })
      return mine.length > 0 ? mine : asked.filter((link) => !read(link, when).only)
    }
    let ways = taking(outcome)
    if (ways.length === 0 && !isBadOutcome(outcome)) ways = taking('')
    let way = ways[0]
    if (from.role === 'wait') return ways.find((one) => engineTakes(one)) ?? way
    for (const one of ways) {
      const less = (gone.get(one.id) ?? 0) - (gone.get(way.id) ?? 0)
      if (less < 0 || (less === 0 && read(one, when).share > read(way, when).share)) way = one
    }
    return way
  }
  /** How a visit of a single piece of work ends at a shape: as the engine's record of the told work says; only where it says nothing, with the first outcome listed (R10). */
  const outcomeAt = (station: Station): string => endsAs.get(station.id) ?? Object.keys(station.outcomes)[0] ?? 'done'

  // 1. Hand-offs out of where the work is, the main way first; then out of the shapes whose diagram it is inside.
  const doors: Array<{ door: Station; outcome: string; piece: Piece | undefined }> = []
  for (const station of places) {
    // I16 a: work that a connector brought here saying where it goes in goes on from that shape first: its own
    // hand-offs, then the ones of the diagram outside that come out of it; then the outer shape's, below.
    const inside = wentIn.get(station.id)
    if (inside) {
      const within = linksOf(outOf(graph.links, inside, 'flows'))
      const way = mainWay(inside, within, outcomeAt(inside), first.get(station.id))
      if (way) offer(way, 'next', true)
      for (const link of within) offer(link, 'next', true)
    }
    const flows = linksOf(outOf(graph.links, station, 'flows'))
    const main = mainWay(station, flows, outcomeAt(station), first.get(station.id))
    if (main) offer(main, 'next')
    for (const link of flows) offer(link, 'next')
    // The hand-offs of this shape that say they come out of a shape inside it: ways on from here too, after the others.
    if (flows.length < station.flows.length) for (const link of linksOf(station.flows)) offer(link, 'next')
    for (let up = station.parent; up !== null; ) {
      const door = graph.stations.get(up)
      if (!door) break
      // Work comes out of a diagram with the outcome it ended with inside (I3).
      if (!places.includes(door) && !doors.some((one) => one.door === door)) doors.push({ door, outcome: outcomeAt(station), piece: first.get(station.id) })
      up = door.parent
    }
  }
  for (const { door, outcome, piece } of doors) {
    const flows = linksOf(outOf(graph.links, door, 'flows'))
    const main = mainWay(door, flows, outcome, piece)
    if (main) offer(main, 'next')
    for (const link of flows) offer(link, 'next')
  }
  // 2. Calls out of where the work is.
  for (const station of places) {
    // The calls of the shape inside that the work went in at: its own, then the ones of the diagram outside that come out of it.
    const inside = wentIn.get(station.id)
    if (inside) for (const link of linksOf(outOf(graph.links, inside, 'calls'))) offer(link, 'next', true)
    const calls = linksOf(outOf(graph.links, station, 'calls'))
    for (const link of calls) offer(link, 'next')
    // The calls of this shape that a shape inside it makes: the engine takes those of the shape the work went in at (I16 a).
    if (calls.length < station.calls.length) for (const link of linksOf(station.calls)) offer(link, 'next')
  }
  // 3. Calls out of the shapes a call is being served at, the last one called first.
  for (let depth = open.length - 1; depth >= 0; depth--) {
    const station = graph.stations.get(open[depth])
    if (station) for (const link of linksOf(outOf(graph.links, station, 'calls'))) offer(link, 'nested')
  }
  // 4. Hand-offs out of the waiting place the last call rests at: someone picks it up.
  const waiting = open.length > 0 ? graph.stations.get(open[open.length - 1]) : undefined
  if (waiting?.role === 'wait') for (const link of linksOf(outOf(graph.links, waiting, 'flows'))) offer(link, 'pickUp')
  // 5. A new piece of work from a source no told work is at.
  for (const id of graph.entries) {
    const source = graph.stations.get(id)
    if (!source || source.role !== 'source' || source.parent !== null || here.has(id) || open.includes(id)) continue
    for (const link of linksOf(source.flows)) offer(link, 'newWork')
  }
  return ways
}

/* ------------------------------------------------------------ what is remembered */

interface Answer {
  pieces?: Piece[]
  ways?: WayOn[]
}

/** What a scenario was made of when it was asked about (one that was changed in place is asked about anew), and the answers by count of steps. */
interface Asked {
  made: readonly unknown[]
  answers: Map<number, Answer>
}

const remembered = new WeakMap<FactoryGraph, WeakMap<Scenario, Asked>>()

const madeOf = (scenario: Scenario): unknown[] => [
  scenario.steps,
  stepsIn(scenario).length,
  scenario.starts,
  (scenario.starts ?? []).length,
  scenario.changes,
  (scenario.changes ?? []).length,
  scenario.clock,
  scenario.load,
]

function answerFor(graph: FactoryGraph, scenario: Scenario, count: number): Answer {
  let scenarios = remembered.get(graph)
  if (!scenarios) remembered.set(graph, (scenarios = new WeakMap()))
  let asked = scenarios.get(scenario)
  const made = madeOf(scenario)
  if (!asked || asked.made.some((part, i) => part !== made[i])) scenarios.set(scenario, (asked = { made, answers: new Map() }))
  let answer = asked.answers.get(count)
  if (!answer) asked.answers.set(count, (answer = {}))
  return answer
}

function piecesAt(graph: FactoryGraph, scenario: Scenario, count: number): readonly Piece[] {
  const answer = answerFor(graph, scenario, count)
  return (answer.pieces ??= standsAt(graph, scenario, count))
}

/** The ways on after the first `afterStep` steps of the scenario (after all of them when absent), main way first. */
export function waysOn(graph: FactoryGraph, scenario: Scenario, afterStep?: number): WayOn[] {
  const count = countOf(scenario, afterStep)
  const answer = answerFor(graph, scenario, count)
  const ways = (answer.ways ??= findWays(graph, scenario, count, piecesAt(graph, scenario, count)))
  return ways.map((way) => ({ ...way, hop: { ...way.hop }, to: { ...way.to } }))
}

/** Where the told work is after that many steps: the stations its parts stand at. */
export function toldAt(graph: FactoryGraph, scenario: Scenario, afterStep?: number): StationId[] {
  const at: StationId[] = []
  for (const piece of piecesAt(graph, scenario, countOf(scenario, afterStep))) if (!at.includes(piece.at)) at.push(piece.at)
  return at
}
