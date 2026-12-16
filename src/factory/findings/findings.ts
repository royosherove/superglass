import type { EdgeRef, FactoryRun, LinkId, NodeRef, RunItem, RunSpan, Seconds, StationId, WorkKindId } from '../../model/types'
import { goesTo, insideLeftOut, openCost, openSeconds, saysNo, usesOf } from '../engine'
import type { CaseSummary, FactoryGraph, RunReader } from '../engine'
import type { Constraint } from '../waits'
import { kindName } from '../words'
import {
  expectedWords,
  measureAt,
  placesWords,
  sayEndedBadly,
  sayEscaped,
  sayHasRoom,
  sayHeldMachine,
  sayHourWorth,
  sayKeepsPlace,
  sayNotMet,
  sayOpenMoney,
  saySecondLine,
  sayStalled,
  sayStillOpen,
  sayTooBig,
  sayWaitedMost,
  sayWaitsMost,
  sayWentRound,
  shapeName,
  sharedKey,
  stationsOfRef,
  workWords,
  worstCopy,
} from './sentences'
import type { StuckReason } from './sentences'
import { THRESHOLDS } from './thresholds'
import type { FindingsOptions, RunFinding } from './types'

/**
 * What is worth a look in a run, said once (docs/design/ai-factory-spec.md, 10.5): the eight rules of the table,
 * read from what the engine has already counted (`run.totals`, `run.stations`, `run.checks`, `reader.cases()`).
 * The spans are passed over once, and only when a tenth of the work may have gone round; a machine held through
 * an ask is found from the calls that took an hour or more, piece of work by piece of work. Pure: no React, no
 * store, no document.
 *
 * And the five about the bottleneck (ai-factory-toc.md, T6.2), which follow the eight when the bottleneck of the
 * run is handed in: a second line, a shape with room, a place kept through an ask, what an hour at the bottleneck
 * is worth, and the money in work that was not finished. Each names the thing to try that answers it.
 */

/** A run that outgrew a limit names the shape one piece of work came to this many times or more. */
const LOOP = 10
/** How many diagrams deep a visit is followed. */
const DEPTHS = 4
/** How many pieces of work are asked why they stand where they do. */
const ASKED = 64
/** How work leaves a shape whose zone is over budget (R15): the engine's own outcome, which no shape gives. */
const OVER_BUDGET = 'overBudget'

/**
 * Who a waiting place's line is for (10.3): for an inbox or a queue (`role` is `wait`), the shape its hand-off
 * leads to, of several the one that took most of the work; null for any other shape, and for a waiting place
 * nothing leaves. "Inbox, for Reviewer" on Simulate's card and in the finding `waitsMost` are this one reading.
 */
export function servedBy(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph, at: StationId): StationId | null {
  const place = graph.stations.get(at)
  if (!place || place.role !== 'wait') return null
  let best: StationId | null = null
  let most = -1
  for (const id of place.flows) {
    const to = graph.links.get(id)?.to
    if (to === undefined || to === at || !graph.stations.has(to)) continue
    const took = run.stations?.[to]?.arrived ?? 0
    if (took > most) {
      most = took
      best = to
    }
  }
  return best
}

/** What every rule reads. */
interface Scope {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  /** The pieces of work the findings are about: all of them, or the one in hand. */
  work: readonly CaseSummary[]
  /** True when the findings are about one piece of work alone (`caseId`). */
  picked: boolean
  /** The only piece of work there is to speak of: the one in hand, or the one a run of a single piece of work has. */
  one: CaseSummary | null
  /** The moment the record reaches. */
  end: Seconds
  /** A record that is still being worked out: it has work in it and no totals yet. */
  growing: boolean
  /** The findings so far, in the order of the table. */
  list: RunFinding[]
}

/** A shape as the document names it: with its diagram when it is inside one. */
function nodeRefOf(graph: FactoryGraph, id: StationId): NodeRef | null {
  const station = graph.stations.get(id)
  if (!station) return null
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

function edgeRefOf(graph: FactoryGraph, id: LinkId): EdgeRef | null {
  const link = graph.links.get(id)
  if (!link) return null
  return link.diagram === null ? { edge: link.edgeId } : { edge: link.edgeId, diagram: link.diagram }
}

/** The shapes counted together, the one with most first. */
function mostFirst(counts: ReadonlyMap<StationId, number>): Map<StationId, number> {
  return new Map([...counts].sort((a, b) => b[1] - a[1]))
}

/* ------------------------------------------------------------------ endedBadly */

/**
 * The shape where work that ended with an outcome really stops, when nothing asks for that outcome: the shape
 * itself, or for a shape of an inner diagram the outermost shape it is inside of, since what fails inside comes
 * out and leaves by the doorway's own hand-off (I3). Null when a hand-off does ask for the outcome on the way
 * out, or when the drawing no longer has the shape: then nothing can be said of where it stops.
 */
function stopsAt(graph: FactoryGraph, at: StationId, outcome: string): StationId | null {
  let id: StationId | null = at
  let last: StationId | null = null
  for (let hops = 0; id !== null && hops <= DEPTHS; hops++) {
    const station = graph.stations.get(id)
    if (!station) return null
    if (station.flows.some((flow) => graph.links.get(flow)?.on === outcome)) return null
    last = id
    id = station.parent
  }
  return last
}

/** `endedBadly`: work ended failed at a shape. One finding for each shape and way of ending, the most work first. */
function endedBadly(scope: Scope): void {
  const { run, graph } = scope
  const groups = new Map<string, { key: string; outcome: string; at: Map<StationId, number>; cases: number[]; kinds: Set<WorkKindId> }>()
  for (const work of scope.work) {
    if (work.fate !== 'failed') continue
    const place = sharedKey(graph, work.at)
    const key = `${place}|${work.outcome}`
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { key: place, outcome: work.outcome, at: new Map(), cases: [], kinds: new Set() }))
    group.at.set(work.at, (group.at.get(work.at) ?? 0) + 1)
    group.cases.push(work.case)
    group.kinds.add(work.endedAs)
  }
  for (const group of [...groups.values()].sort((a, b) => b.cases.length - a.cases.length)) {
    const count = group.cases.length
    const at = mostFirst(group.at)
    const station = at.keys().next().value as StationId
    // The second sentence, and Build's fix with it, only when no hand-off asks for the outcome. The copies of a
    // shared shape stop at the shape each is inside of: every one of them is named, the one with most first.
    // Work that ended over budget stopped because a budget ran out, at whatever shape it had come to: that is
    // no fault of the drawing at that shape, so nothing is said of what leaves it and no fix is brought.
    const stops: StationId[] = []
    for (const copy of group.outcome === OVER_BUDGET ? [] : at.keys()) {
      const stop = stopsAt(graph, copy, group.outcome)
      if (stop !== null && !stops.includes(stop)) stops.push(stop)
    }
    const ref = stops.length === 0 ? null : nodeRefOf(graph, stops[0])
    const finding: RunFinding = {
      id: `endedBadly:${group.key}:${group.outcome}`,
      code: 'endedBadly',
      level: 'bad',
      say: sayEndedBadly({
        who: workWords(graph, group.kinds, count),
        count,
        outcome: group.outcome,
        where: placesWords(run, graph, at),
        stops: stops.map((id) => shapeName(run, graph, id)),
      }),
      at: station,
      cases: group.cases,
    }
    // Advice names the shape and the outcome: where a shape has two bad outcomes with no
    // way on, each row brings the fixes of its own, and no row those of another outcome's.
    if (ref) finding.advice = { code: 'badEndsHere', at: ref, outcome: group.outcome }
    scope.list.push(finding)
  }
}

/* ---------------------------------------------------------------------- notMet */

/** `notMet`: an expectation of the scenario is not met. One finding for each. Nothing to say of one piece of work. */
function notMet(scope: Scope): void {
  const { run, graph } = scope
  if (scope.picked) return
  const checks = Array.isArray(run.checks) ? run.checks : []
  checks.forEach((entry, index) => {
    if (entry.passed !== false || entry.value === null) return
    const { check } = entry
    // Of a shape several shapes share, the copy that did worst is named (4.7).
    const worst = worstCopy(check, run, graph)
    const at = worst?.at ?? (check.at ? stationsOfRef(run, graph, check.at)[0] : undefined)
    const finding: RunFinding = {
      id: `notMet:${index}`,
      code: 'notMet',
      level: 'bad',
      say: sayNotMet({
        expected: expectedWords(check, graph),
        measure: measureAt(check, graph, run, worst && worst.copies > 1 ? worst.at : undefined),
        id: check.measure,
        value: entry.value,
        is: check.is,
        limit: check.value,
      }),
    }
    if (at !== undefined) finding.at = at
    scope.list.push(finding)
  })
}

/* --------------------------------------------------------------------- stopped */

/** The work that is still inside, by where it stands, the most first. */
function openGroups(scope: Scope): Array<{ key: string; at: Map<StationId, number>; cases: number[] }> {
  const groups = new Map<string, { key: string; at: Map<StationId, number>; cases: number[] }>()
  for (const work of scope.work) {
    if (work.fate !== 'open') continue
    const key = sharedKey(scope.graph, work.at)
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { key, at: new Map(), cases: [] }))
    group.at.set(work.at, (group.at.get(work.at) ?? 0) + 1)
    group.cases.push(work.case)
  }
  return [...groups.values()].sort((a, b) => b.cases.length - a.cases.length)
}

/** Why a piece of work stands at a shape: the reason of its last span there, 'line' for a wait. */
function stuckReason(scope: Scope, caseId: number, at: ReadonlySet<StationId>): StuckReason {
  const spans = scope.reader.caseOf(caseId).spans
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i]
    if (span.kind === 'move' || span.via !== undefined || !at.has(span.at)) continue
    return span.kind === 'hold' ? (span.reason ?? null) : span.kind === 'wait' ? 'line' : null
  }
  return null
}

/** `stopped`: the run stalled or outgrew a limit. True when it said so: `stillOpen` is then not said. */
function stopped(scope: Scope): boolean {
  const { run, graph } = scope
  // A drawing that is too large to run was not run: nothing stalled and nothing grew, and its one problem says why.
  if (insideLeftOut(graph)) return false
  if (scope.growing || (run.stopped !== 'stalled' && run.stopped !== 'tooBig')) return false
  const open = scope.work.filter((work) => work.fate === 'open')
  if (scope.picked && open.length === 0) return false
  const finding: RunFinding = { id: 'stopped', code: 'stopped', level: 'bad', say: '' }
  if (run.stopped === 'stalled') {
    // Why work is held is read for the first shape only: the one where most of it stands.
    const first = openGroups(scope)[0]
    if (!first) finding.say = sayStalled()
    else {
      const at = mostFirst(first.at)
      const stations = new Set(at.keys())
      const reasons = new Map<StuckReason, number>()
      for (const caseId of first.cases.slice(0, ASKED)) {
        const reason = stuckReason(scope, caseId, stations)
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
      }
      const reason = [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      finding.say = sayStalled({ count: first.cases.length, reason, where: placesWords(run, graph, at) })
      finding.at = at.keys().next().value as StationId
      finding.cases = first.cases
    }
    scope.list.push(finding)
    return true
  }
  // Too big: the shape one piece of work came back to most often says why, when it is a loop.
  let round: CaseSummary | null = null
  for (const work of scope.work) if (work.laps >= LOOP && (!round || work.laps > round.laps)) round = work
  const came = round ? mostVisited(scope, round.case) : null
  if (round && came && came.times >= LOOP) {
    finding.say = sayTooBig({ round: { name: round.name, where: placesWords(run, graph, new Map([[came.at, 1]])), times: came.times } })
    finding.at = came.at
    finding.cases = [round.case]
  } else if (open.length > 0) {
    finding.say = sayTooBig({ open: open.length })
    finding.cases = open.map((work) => work.case)
  } else finding.say = sayTooBig()
  scope.list.push(finding)
  return true
}

/** The shape one piece of work came to most often, and how often. */
function mostVisited(scope: Scope, caseId: number): { at: StationId; times: number } | null {
  let most: { at: StationId; times: number } | null = null
  for (const span of scope.reader.caseOf(caseId).spans) {
    if (span.kind === 'move' || span.via !== undefined || span.lap === undefined) continue
    if (!most || span.lap > most.times) most = { at: span.at, times: span.lap }
  }
  return most
}

/* ------------------------------------------------------------------- waitsMost */

/** What stood in line at one shape, or at the copies of one shared shape. */
interface Line {
  key: string
  /** The shapes counted together, each with the time work stood there. */
  at: Map<StationId, number>
  waited: Seconds
  longest: Seconds
  most: number
}

function addLine(lines: Map<string, Line>, graph: FactoryGraph, station: StationId, waited: Seconds, longest: Seconds, most: number): void {
  const key = sharedKey(graph, station)
  const line = lines.get(key)
  if (!line) lines.set(key, { key, at: new Map([[station, waited]]), waited, longest, most })
  else {
    line.at.set(station, (line.at.get(station) ?? 0) + waited)
    line.waited += waited
    line.longest = Math.max(line.longest, longest)
    line.most = Math.max(line.most, most)
  }
}

/** True for a span that is time in line: a wait, or a hold for a machine or for a shape to open. */
function inLine(span: RunSpan): boolean {
  return span.via === undefined && (span.kind === 'wait' || (span.kind === 'hold' && (span.reason === 'machine' || span.reason === 'hours')))
}

/**
 * Where a span of time in line is seen: at its shape; held for a machine, at the shape that lends the machine,
 * as the engine counts it for the whole run (R7: the line for a machine is seen at the machines). The record
 * does not say which of several things a shape uses it was held for: the first is named. What a shape uses and
 * who lends it are the engine's own readings (`usesOf`, `goesTo`): a use may come out of a shape inside another.
 */
function lineAt(graph: FactoryGraph, span: RunSpan): StationId {
  if (span.kind !== 'hold' || span.reason !== 'machine') return span.at
  const station = graph.stations.get(span.at)
  const uses = station === undefined ? undefined : usesOf(graph, station)[0]
  const link = uses === undefined ? undefined : graph.links.get(uses)
  return link === undefined ? span.at : goesTo(link)
}

/** Who a line is for, when it stands in a waiting place. */
function servedFor(scope: Scope, station: StationId): string | undefined {
  const server = servedBy(scope.run, scope.graph, station)
  return server === null ? undefined : shapeName(scope.run, scope.graph, server)
}

/** `waitsMost`: waiting at one shape is a tenth or more of all lead time. One finding for each such shape, the longest line first. */
function waitsMost(scope: Scope): void {
  const { run, graph, one } = scope
  const lines = new Map<string, Line>()
  let lead = 0
  if (one) {
    // One piece of work: where it stood itself, from its own spans.
    lead = Math.max(0, (one.ended ?? scope.end) - one.born)
    for (const span of scope.reader.caseOf(one.case).spans) {
      if (!inLine(span)) continue
      const length = Math.min(span.end, scope.end) - span.start
      if (length > 0) addLine(lines, graph, lineAt(graph, span), length, length, 1)
    }
  } else {
    // The whole run: what the engine counted at each shape. No pass over the spans.
    for (const work of scope.work) lead += Math.max(0, (work.ended ?? scope.end) - work.born)
    for (const [station, row] of Object.entries(run.stations ?? {})) {
      if (row.waited > 0) addLine(lines, graph, station, row.waited, row.longestWait, row.longestLine)
    }
  }
  if (!(lead > 0)) return
  const sorted = [...lines.values()].sort((a, b) => b.waited - a.waited)
  const waiting = sorted.reduce((sum, line) => sum + line.waited, 0)
  if (!(waiting > 0)) return
  for (const line of sorted) {
    if (line.waited < THRESHOLDS.lineShare * lead) break
    const stations = [...mostFirst(line.at).keys()]
    const station = stations[0]
    // The copies of a shared shape by their names alone, with no counts beside them.
    const where = placesWords(run, graph, new Map(stations.map((id) => [id, 1])))
    const say = one
      ? sayWaitedMost({ name: one.name, where, servedFor: servedFor(scope, station), waited: Math.min(line.waited, lead), lead })
      : sayWaitsMost({ where, servedFor: servedFor(scope, station), longest: line.longest, most: line.most, share: line.waited / waiting })
    const finding: RunFinding = { id: `waitsMost:${line.key}`, code: 'waitsMost', level: 'warn', say, at: station }
    if (one) finding.cases = [one.case]
    scope.list.push(finding)
  }
}

/* ------------------------------------------------------------------- stillOpen */

/** `stillOpen`: work was inside when the run stopped. */
function stillOpen(scope: Scope): void {
  if (scope.growing) return
  const first = openGroups(scope)[0]
  if (!first) return
  const cases = scope.work.filter((work) => work.fate === 'open').map((work) => work.case)
  const at = mostFirst(first.at)
  scope.list.push({
    id: 'stillOpen',
    code: 'stillOpen',
    level: 'warn',
    say: sayStillOpen({ count: cases.length, there: first.cases.length, where: placesWords(scope.run, scope.graph, at) }),
    at: at.keys().next().value as StationId,
    cases,
  })
}

/* ------------------------------------------------- the one pass over the spans */

/** A way back: the hand-off that turned work round, so that it came to a shape again. */
interface WayBack {
  /** The copies of the shape that sent the work back, each with the pieces of work it sent. */
  from: Map<StationId, Set<number>>
  /** The copies of the shape the work came back to, each with the pieces of work that came. */
  to: Map<StationId, Set<number>>
  /** The pieces of work that took it. */
  cases: Set<number>
  /** How many times it was taken. */
  count: number
}

/** One more piece of work at a copy of a shape. */
function noteAt(copies: Map<StationId, Set<number>>, at: StationId, caseId: number): void {
  const there = copies.get(at)
  if (there) there.add(caseId)
  else copies.set(at, new Set([caseId]))
}

/** How many pieces of work were at each copy of a shape, the copy with most first. */
function piecesAt(copies: ReadonlyMap<StationId, ReadonlySet<number>>): Map<StationId, number> {
  const counts = new Map<StationId, number>()
  for (const [at, cases] of copies) counts.set(at, cases.size)
  return mostFirst(counts)
}

/** Who went round, and by which way back. */
interface Rounds {
  /** By piece of work: the most laps it made at one shape. */
  laps: Map<number, number>
  ways: Map<string, WayBack>
  /**
   * Kept apart: where a copy that a fork made came, going forward, to a shape the work it is a part of had been
   * to. That is no lap of the copy's own and is named only where the whole
   * pass found no other way back.
   */
  spare: Map<string, WayBack>
}

function depthOf(id: StationId): number {
  let depth = 0
  for (let at = id.indexOf('/'); at >= 0; at = id.indexOf('/', at + 1)) depth++
  return depth
}

/**
 * One pass over the spans of the run, or of the one piece of work in hand. A visit is a run of spans of one item
 * at one shape with the same lap; the visit before it is the same item's last visit in the same diagram.
 */
function roundsOf(scope: Scope, spans: readonly RunSpan[]): Rounds {
  const { run, graph, one } = scope
  const items = run.items
  const out: Rounds = { laps: new Map(), ways: new Map(), spare: new Map() }
  // Where each item was last, diagram by diagram. Of the whole run: by the item's id, which is its place in the
  // record. Of one piece of work: by the place of the item among its own, so that a long record costs it nothing.
  let places: Map<number, number> | null = null
  let slots = items.length
  if (one) {
    places = new Map()
    for (const item of scope.reader.caseOf(one.case).items) places.set(item.id, places.size)
    slots = places.size
  }
  const lastAt = new Array<StationId | undefined>(slots * DEPTHS)
  const lastLap = new Int32Array(slots * DEPTHS)
  // Where each copy that a fork made has been itself: asked at the start of a lap, below.
  const beenAt = new Map<number, Set<StationId>>()
  const turns = turnsOf(scope)
  for (const span of spans) {
    if (span.lap === undefined || span.kind === 'move' || span.via !== undefined) continue
    if (span.item < 0 || span.item >= items.length || items[span.item].call) continue
    const place = places === null ? span.item : places.get(span.item)
    if (place === undefined) continue
    const depth = span.at.indexOf('/') < 0 ? 0 : depthOf(span.at)
    if (depth >= DEPTHS) continue
    const slot = place * DEPTHS + depth
    const before = lastAt[slot]
    const beforeLap = lastLap[slot]
    // The same visit goes on.
    if (before === span.at && beforeLap === span.lap) continue
    lastAt[slot] = span.at
    lastLap[slot] = span.lap
    for (let deeper = depth + 1; deeper < DEPTHS; deeper++) lastAt[place * DEPTHS + deeper] = undefined
    // A part (the copy a fork sends down another way) is a new item on every pass, and where the work it was
    // copied from has been counts for it (R12). So its FIRST visit to a shape that work came to before carries a
    // lap after the first: a pull request sent back to CI comes to the fork inside again, its new copy goes to
    // Lint (lap 1) and on to the join "All green?" (lap 2), and that read as a lap "from Lint back to All green?".
    let firstOfPart = false
    if (items[span.item].parent !== null) {
      const been = beenAt.get(span.item)
      firstOfPart = !been?.has(span.at)
      if (!been) beenAt.set(span.item, new Set([span.at]))
      else if (firstOfPart) been.add(span.at)
    }
    // A lap inside a shape counts as one on the main line does, for the run and for one piece of work alike:
    // a piece of work the run's finding lists says so when it is asked alone.
    if (span.lap <= 1) continue
    // An arrival that gave up did no work: the work came back, and that lap was not made.
    const made = span.outcome === 'gaveUp' ? span.lap - 1 : span.lap
    if (made > (out.laps.get(span.case) ?? 0)) out.laps.set(span.case, made)
    // A lap begins where the work comes to a shape it has been to more often than the one it left.
    if (before === undefined || span.lap <= beforeLap) continue
    const sentBack = turns.asksBack(before, span.at)
    // An item that is a part and was not itself at that shape before has made no lap of its own:
    // it came there by going forward, and the lap is the one the work it is a part of
    // began, named where that began. Only a copy that a hand-off SENT BACK there took a way back itself (a
    // security scan that fails, back to the agent the pull request came from). A lane's hand-off
    // for what failed that leads ON to the join sent nothing back, whatever it asks for.
    const forward = firstOfPart && !sentBack
    // The way back is the hand-off that turned the work round. Mostly that is the one the lap begins with (CI
    // pipeline's, for failed work, to Coding agent). Work that came in at the middle of a loop comes to a shape
    // again by a plain hand-off (Bedrock's to Pull request) after another one sent it back (Evals', for failed
    // work, to Coding agent): that other one is the way back then.
    const turn = sentBack || forward ? null : turns.turnOf(span, depth, one ? spans : null)
    const from = turn ? turn.from : before
    const to = turn ? turn.to : span.at
    const key = `${sharedKey(graph, from)}>${sharedKey(graph, to)}`
    const ways = forward ? out.spare : out.ways
    let way = ways.get(key)
    if (!way) ways.set(key, (way = { from: new Map(), to: new Map(), cases: new Set(), count: 0 }))
    way.count++
    // By piece of work, copy by copy: work that comes back four times to one copy is one piece of work there.
    way.cases.add(span.case)
    noteAt(way.from, from, span.case)
    noteAt(way.to, to, span.case)
  }
  return out
}

/**
 * Which hand-off turned a piece of work round. A hand-off sends work back when it asks for an outcome that says
 * no (failed, changed, rejected, gave up) and leads back, to a shape
 * the work can have come from by going forward: the shape it leaves is reached from the shape it arrives at
 * along hand-offs that ask for no such outcome (as the engine reads a way back). A lane
 * that hands what failed ON to the join where its fork ends sends nothing back. `turnOf` reads the lap that
 * ends as an item comes to a shape again, from its own spans: of the hand-offs it took since it was last at that
 * shape, the last one that sent it back to a shape of the line, which is a shape work also comes to another way
 * (a shape that only takes what is sent back, a fixer or a desk for what failed, is a part of the way back
 * itself). Null when the lap has none: the hand-off the lap begins with is the way back then, as it is for a
 * way back that asks for no outcome.
 */
function turnsOf(scope: Scope): { asksBack(from: StationId, to: StationId): boolean; turnOf(until: RunSpan, depth: number, own: readonly RunSpan[] | null): { from: StationId; to: StationId } | null } {
  const { graph, reader } = scope
  // The shapes that work comes to from a shape by going forward, walked once for each shape that is asked about.
  const ahead = new Map<StationId, Set<StationId>>()
  const aheadOf = (from: StationId): Set<StationId> => {
    let seen = ahead.get(from)
    if (seen) return seen
    ahead.set(from, (seen = new Set()))
    const walk: StationId[] = [from]
    while (walk.length > 0) {
      for (const id of graph.stations.get(walk.pop() as StationId)?.flows ?? []) {
        const link = graph.links.get(id)
        if (!link || seen.has(link.to) || saysNo(link.on)) continue
        seen.add(link.to)
        walk.push(link.to)
      }
    }
    return seen
  }
  const asksBack = (from: StationId, to: StationId): boolean => {
    for (const id of graph.stations.get(from)?.flows ?? []) {
      const link = graph.links.get(id)
      // A hand-off to the shape itself leads nowhere else: what it asks for decides alone.
      if (link && link.to === to && saysNo(link.on)) return from === to || aheadOf(to).has(from)
    }
    return false
  }
  // The shapes of the line: those a hand-off that asks for no outcome that says no arrives at, from another
  // shape. And the diagrams, each by the shape it is inside of (null for the main one), in which some hand-off
  // asks for such an outcome and arrives at a shape of the line: only a lap in such a diagram can have been
  // turned round before it began, so only such a lap is looked back over (a lap inside an agent, from Evaluator
  // back to Agent loop, is not). Both go by what a hand-off asks for alone, which is net enough: whether a
  // hand-off of the lap also led back is asked of each one, below.
  let drawn: { line: Set<StationId>; turning: Set<StationId | null> } | null = null
  const drawing = (): { line: Set<StationId>; turning: Set<StationId | null> } => {
    if (drawn) return drawn
    const line = new Set<StationId>()
    const turning = new Set<StationId | null>()
    for (const station of graph.stations.values()) {
      for (const id of station.flows) {
        const link = graph.links.get(id)
        if (link && link.to !== station.id && !saysNo(link.on)) line.add(link.to)
      }
    }
    for (const station of graph.stations.values()) {
      for (const id of station.flows) {
        const link = graph.links.get(id)
        if (link && saysNo(link.on) && line.has(link.to)) turning.add(station.parent)
      }
    }
    return (drawn = { line, turning })
  }
  const onTheLine = (at: StationId): boolean => drawing().line.has(at)
  const spansOf = new Map<number, readonly RunSpan[]>()
  const turnOf = (until: RunSpan, depth: number, own: readonly RunSpan[] | null): { from: StationId; to: StationId } | null => {
    const here = graph.stations.get(until.at)
    if (!here || !drawing().turning.has(here.parent)) return null
    let list = own ?? spansOf.get(until.case)
    if (!list) spansOf.set(until.case, (list = reader.caseOf(until.case).spans))
    // The shapes the item came to in this diagram, in order, up to the visit that begins the lap: as `roundsOf`
    // follows them, a visit further out begins the row anew.
    const visits: StationId[] = []
    const lastAt = new Array<StationId | undefined>(depth + 1)
    const lastLap = new Array<number>(depth + 1).fill(0)
    let found = false
    for (const span of list) {
      if (span.item !== until.item || span.lap === undefined || span.kind === 'move' || span.via !== undefined) continue
      const at = span.at.indexOf('/') < 0 ? 0 : depthOf(span.at)
      if (at > depth) continue
      if (lastAt[at] !== span.at || lastLap[at] !== span.lap) {
        lastAt[at] = span.at
        lastLap[at] = span.lap
        if (at < depth) {
          visits.length = 0
          for (let deeper = at + 1; deeper <= depth; deeper++) lastAt[deeper] = undefined
        } else visits.push(span.at)
      }
      if (span === until) {
        found = true
        break
      }
    }
    const last = visits.length - 1
    if (!found || last < 1 || visits[last] !== until.at) return null
    let since = last - 1
    while (since >= 0 && visits[since] !== until.at) since--
    if (since < 0) return null
    // The hand-off the lap begins with has been asked; the ones before it, back to where the item left the shape.
    for (let i = last - 1; i > since; i--) {
      if (asksBack(visits[i - 1], visits[i]) && onTheLine(visits[i])) return { from: visits[i - 1], to: visits[i] }
    }
    return null
  }
  return { asksBack, turnOf }
}

/** True when a tenth of the work may have a lap after the first, by what the engine has counted. */
function mayHaveGoneRound(scope: Scope): boolean {
  const { run, work } = scope
  const least = THRESHOLDS.roundShare * work.length
  // Every piece of work that went round is at least one lap of the run's.
  if (!(run.totals.laps > 0) || run.totals.laps < least) return false
  let round = 0
  for (const one of work) if (one.laps > 0) round++
  // A reader that does not count laps yet says 0 of every piece of work: the totals alone decide then.
  return round === 0 || round >= least
}

/* ----------------------------------------------------------------- heldMachine */

/** A unit that was kept through an ask, at the shape that kept it. */
interface Kept {
  holder: StationId
  lender: StationId
  /** The call it waited for, when the record says which. */
  call: LinkId | null
  length: Seconds
  cost: number
  cases: Set<number>
}

/**
 * `heldMachine`: a unit was in use through a wait for an answer of an hour or more. The record has no span for
 * such a wait (a caller that keeps its place works on through it; only one that lets go leaves a hold), so it is
 * read from the calls: a call that took an hour or more, made by an item that had a unit in use (a work span
 * with `via`) from before the call went out until after its answer was back. One finding for each shape that
 * kept a unit so, the longest wait first, with the call as the place of Build's fix "Let go while it waits".
 */
function heldMachine(scope: Scope): void {
  const { run, graph, reader } = scope
  if (scope.end < THRESHOLDS.heldMachine) return
  let uses = false
  for (const station of graph.stations.values()) {
    if (usesOf(graph, station).length > 0) {
      uses = true
      break
    }
  }
  if (!uses) return
  // The calls that took an hour or more, by piece of work.
  const items: readonly RunItem[] = scope.one ? reader.caseOf(scope.one.case).items : run.items
  const long = new Map<number, RunItem[]>()
  for (const item of items) {
    if (!item.call || item.parent === null) continue
    if (Math.min(item.ended ?? scope.end, scope.end) - item.born < THRESHOLDS.heldMachine) continue
    const list = long.get(item.case)
    if (list) list.push(item)
    else long.set(item.case, [item])
  }
  const kept = new Map<string, Kept>()
  for (const [caseId, calls] of long) {
    const spans = reader.caseOf(caseId).spans
    const units = spans.filter((span) => span.via !== undefined)
    if (units.length === 0) continue
    for (const call of calls) {
      const until = Math.min(call.ended ?? scope.end, scope.end)
      const unit = units.find((span) => span.item === call.parent && span.start <= call.born && Math.min(Math.max(span.end, span.start), scope.end) >= until)
      const link = unit?.via === undefined ? undefined : graph.links.get(unit.via)
      if (!unit || !link) continue
      const length = until - call.born
      const key = sharedKey(graph, link.from)
      let entry = kept.get(key)
      if (!entry) kept.set(key, (entry = { holder: link.from, lender: link.to, call: null, length: 0, cost: 0, cases: new Set() }))
      entry.cases.add(caseId)
      if (length <= entry.length) continue
      // What the unit cost for as long as the ask lasted: its share of what the unit cost for the whole visit.
      const whole = Math.min(Math.max(unit.end, unit.start), scope.end) - unit.start
      const perHour = graph.stations.get(link.to)?.costPerHour ?? 0
      entry.holder = link.from
      entry.lender = link.to
      entry.length = length
      entry.cost = unit.cost !== undefined && whole > 0 ? (unit.cost * length) / whole : (perHour * length) / 3600
      // The call as it went out: the first hop of the call's own item.
      entry.call = spans.find((span) => span.item === call.id && span.kind === 'move' && !span.back)?.at ?? null
    }
  }
  for (const [key, entry] of [...kept].sort((a, b) => b[1].length - a[1].length)) {
    const finding: RunFinding = {
      id: `heldMachine:${key}`,
      code: 'heldMachine',
      level: 'warn',
      say: sayHeldMachine({ who: shapeName(run, graph, entry.holder), unit: shapeName(run, graph, entry.lender), longest: entry.length, cost: entry.cost }),
      at: entry.holder,
      cases: [...entry.cases],
    }
    const call = entry.call === null ? null : edgeRefOf(graph, entry.call)
    if (call) finding.advice = { code: 'heldMachine', at: call }
    scope.list.push(finding)
  }
}

/* ------------------------------------------------------------------- wentRound */

/** `wentRound`: a tenth or more of the work has a lap after the first. */
function wentRound(scope: Scope, passed: Rounds): void {
  const { run, graph, one } = scope
  const count = passed.laps.size
  if (count === 0 || count < THRESHOLDS.roundShare * scope.work.length) return
  let most = 0
  for (const lap of passed.laps.values()) if (lap > most) most = lap
  // The ways back that were found; where there is none, what was kept apart (a copy of a fork that came to a
  // shape its work had been to by a hand-off that sent nothing back: then that is how the work went round).
  const ways = passed.ways.size > 0 ? passed.ways : passed.spare
  // The way back most of the work took: by the pieces of work, and of two that as many took the one taken more often.
  const way = [...ways.values()].sort((a, b) => b.cases.size - a.cases.size || b.count - a.count)[0]
  // The shape it is about is the one that sent the work back: of several copies the one that sent most of it.
  const from = way ? (piecesAt(way.from).keys().next().value as StationId) : undefined
  const finding: RunFinding = {
    id: 'wentRound',
    code: 'wentRound',
    level: 'warn',
    say: sayWentRound({
      count,
      from: from === undefined ? undefined : shapeName(run, graph, from),
      // The copies of a shared shape are one way back, named with where they are and how many pieces of work
      // came back at each (4.7): the sentence counts pieces of work, so the numbers beside the copies do.
      back: way ? placesWords(run, graph, piecesAt(way.to)) : undefined,
      ways: ways.size,
      // "Most of them" is said only where over half of them took the way that is named.
      taken: way?.cases.size,
      most,
      name: one ? one.name : undefined,
    }),
    cases: [...passed.laps.keys()],
  }
  if (from !== undefined) finding.at = from
  scope.list.push(finding)
}

/* --------------------------------------------------------------------- escaped */

/** `escaped`: flawed work ended as done, with who caught most of the rest. */
function escaped(scope: Scope): void {
  const { run, graph } = scope
  const cases = scope.work.filter((work) => work.flawed && work.fate === 'done').map((work) => work.case)
  const count = scope.picked ? cases.length : Math.max(run.totals.escaped ?? 0, 0)
  if (!(count > 0)) return
  const caught = new Map<string, Map<StationId, number>>()
  for (const [station, row] of Object.entries(run.stations ?? {})) {
    if (!(row.caught > 0)) continue
    const key = sharedKey(graph, station)
    let at = caught.get(key)
    if (!at) caught.set(key, (at = new Map()))
    at.set(station, row.caught)
  }
  let best: Map<StationId, number> | null = null
  let most = 0
  for (const at of caught.values()) {
    let sum = 0
    for (const many of at.values()) sum += many
    if (sum > most) {
      most = sum
      best = at
    }
  }
  const by = best ? mostFirst(best) : null
  const finding: RunFinding = {
    id: 'escaped',
    code: 'escaped',
    level: 'warn',
    say: sayEscaped({ count, caughtBy: by ? placesWords(run, graph, new Map([...by.keys()].map((id) => [id, 1]))) : undefined, caught: most }),
    cases,
  }
  if (by) finding.at = by.keys().next().value as StationId
  scope.list.push(finding)
}

/* ------------------------------------------------ a place kept through an ask */

/** What the visits of a shape only waited for an answer, their place kept, and where their asks stood for most of that time. */
export interface KeptPlace {
  waited: Seconds
  asked: StationId | null
}

const KEPT = new WeakMap<FactoryRun, { graph: FactoryGraph; spans: number; ended: Seconds; by: Map<StationId, KeptPlace> }>()

/**
 * For each shape, how long its visits only waited for an answer while they kept their place (ai-factory-toc.md,
 * T6.2). The record has no span for such a wait: a caller that keeps its place is recorded as working. So it is
 * read from the calls, as `heldMachine` reads them: a call stands still while it is in line or held (an ask that
 * asks on, for as long as its own ask stands still), and that time counts for the shape whose visit made the
 * call and went on through it. A caller that lets go is held for the answer and keeps nothing: not counted.
 * Empty for a run worked out without each call. One pass over the record, kept for as long as it stands as it
 * was.
 */
export function keptPlaces(run: FactoryRun, graph: FactoryGraph): ReadonlyMap<StationId, KeptPlace> {
  const spans = Array.isArray(run.spans) ? run.spans : []
  const items = Array.isArray(run.items) ? run.items : []
  const was = KEPT.get(run)
  if (was && was.graph === graph && was.spans === spans.length && Object.is(was.ended, run.ended)) return was.by
  const by = new Map<StationId, KeptPlace>()
  KEPT.set(run, { graph, spans: spans.length, ended: run.ended, by })
  if (run.detail === 'light') return by
  const end = Number.isFinite(run.ended) ? run.ended : 0
  const callers = new Set<number>()
  for (const item of items) if (item.call && item.parent !== null) callers.add(item.parent)
  if (callers.size === 0) return by
  // How long each call itself stood still, and where it stood longest; and the visits of the items that called.
  const still = new Float64Array(items.length)
  const longest = new Float64Array(items.length)
  const where = new Array<StationId | undefined>(items.length)
  const visits = new Map<number, RunSpan[]>()
  for (const span of spans) {
    const k = span.item
    if (k < 0 || k >= items.length || span.via !== undefined || span.kind === 'move') continue
    if (span.kind === 'work') {
      if (!callers.has(k)) continue
      const list = visits.get(k)
      if (list) list.push(span)
      else visits.set(k, [span])
      continue
    }
    // Held for its own ask, a call waits through that ask: counted there, below.
    if (!items[k].call || span.reason === 'answer') continue
    const length = Math.min(span.end, end) - span.start
    if (!(length > 0)) continue
    still[k] += length
    if (length > longest[k]) {
      longest[k] = length
      where[k] = span.at
    }
  }
  const stood = new Map<StationId, Map<StationId, number>>()
  // The later call first: an ask that asks on has its own ask's time by the time it is read.
  for (let k = items.length - 1; k >= 0; k--) {
    const call = items[k]
    if (!call.call || call.parent === null || !(still[k] > 0)) continue
    const parent = call.parent
    if (parent < 0 || parent >= items.length) continue
    const until = Math.min(call.ended ?? end, end)
    const time = Math.min(still[k], Math.max(0, until - call.born))
    if (!(time > 0)) continue
    if (items[parent].call) {
      still[parent] += time
      if (longest[k] > longest[parent]) {
        longest[parent] = longest[k]
        where[parent] = where[k]
      }
    }
    // The visit that made the call and was still under way after it went out: its place was kept.
    const visit = visits.get(parent)?.find((span) => span.start <= call.born && Math.min(span.end, end) > call.born)
    if (!visit) continue
    const through = Math.min(time, Math.min(visit.end, end) - call.born)
    const kept = by.get(visit.at)
    if (kept) kept.waited += through
    else by.set(visit.at, { waited: through, asked: null })
    const asked = where[k]
    if (asked === undefined) continue
    let at = stood.get(visit.at)
    if (!at) stood.set(visit.at, (at = new Map()))
    at.set(asked, (at.get(asked) ?? 0) + through)
  }
  for (const [at, kept] of by) kept.asked = mostFirst(stood.get(at) ?? new Map<StationId, number>()).keys().next().value ?? null
  return by
}

/* --------------------------------------- the five about the bottleneck (T6.2) */

/**
 * The first thing to try at a bottleneck, by its kind: of Simulate's three rules, which the playbook has as
 * "Open when work is waiting", "Let go while it waits" and "One more at once". Only a bottleneck that has places
 * and hours has one here, and only of such a shape is it said what an hour is worth: a timer, a budget, a cap on
 * laps, a limit on a line and a run that stalled have none.
 */
const FIRST_TO_TRY: Partial<Record<NonNullable<Constraint['kind']>, string>> = { hours: 'allHours', keepsPlace: 'letGo', tooFew: 'oneMore', burst: 'oneMore' }

/** How many stand in line at a shape when the record ends. */
function inLineAtEnd(run: FactoryRun, graph: FactoryGraph, reader: RunReader, at: StationId): number {
  const station = graph.stations.get(at)
  if (!station) return 0
  const end = Number.isFinite(run.ended) ? run.ended : 0
  return reader.frameAt({ at: 'time', time: end, glide: 0 }, { scope: station.parent ?? '' }).stations.get(station.nodeId)?.waiting ?? 0
}

/**
 * The five findings about the bottleneck (ai-factory-toc.md, T6.2), in the table's order, each a hint that names
 * the thing to try that answers it. `eight`: the findings of 10.5 for the same run, so that nothing is said twice.
 * None says the verdict again; none is made of a record that is still being worked out, or of the lead's record.
 */
function aboutBottleneck(run: FactoryRun, graph: FactoryGraph, reader: RunReader, c: Constraint, eight: readonly RunFinding[]): RunFinding[] {
  const out: RunFinding[] = []
  const items = Array.isArray(run.items) ? run.items : []
  if (items.length === 0 || run.totals.started === 0) return out
  // The bottleneck is the load's (the runtime holds it whichever part is on the stage): of the lead's own record,
  // one piece of work, nothing of these five can be read.
  if (run.part === 'lead') return out
  const end = Number.isFinite(run.ended) ? run.ended : 0
  // A shape with where it is, as the eight name it: "Reviewers"; "Compile, inside CI pipeline".
  const name = (id: StationId): string => placesWords(run, graph, new Map([[id, 1]]))

  // secondLine: another shape's line grew to the end of the run.
  if (c.none === null && c.second !== null && graph.stations.has(c.second)) {
    const row = run.stations[c.second]
    const line = inLineAtEnd(run, graph, reader, c.second)
    if (row && line > 0) {
      // Work sent back feeds it: only when what arrived there is over what started by a tenth.
      const fed = row.arrived > run.totals.started * (1 + THRESHOLDS.roundShare)
      out.push({
        id: `secondLine:${c.second}`,
        code: 'secondLine',
        level: 'hint',
        say: saySecondLine({ where: name(c.second), line, arrived: fed ? row.arrived : undefined, started: run.totals.started }),
        at: c.second,
        play: 'startLess',
      })
    }
  }

  // hasRoom: a shape after the bottleneck with a limit, busy under a third.
  if (c.none === null && c.at !== null) {
    for (const at of c.room) {
      const row = run.stations[at]
      const station = graph.stations.get(at)
      if (!row || !station || row.busy === null) continue
      const finding: RunFinding = { id: `hasRoom:${at}`, code: 'hasRoom', level: 'hint', say: sayHasRoom({ who: name(at), busy: row.busy, after: name(c.at) }), at }
      // Fewer at once there saves money only where it costs by the hour and has more than one.
      if (station.costPerHour > 0 && station.workers > 1) finding.play = 'spendLess'
      out.push(finding)
    }
  }

  // keepsPlace: a busy shape that for half of its busy time or more only waited for an answer.
  for (const [at, kept] of keptPlaces(run, graph)) {
    const row = run.stations[at]
    if (!row || row.busy === null || !(row.busy > THRESHOLDS.busy) || !(row.worked > 0)) continue
    const share = Math.min(1, kept.waited / row.worked)
    if (share < THRESHOLDS.keepsPlace) continue
    // Not when it is the bottleneck's kind, which the card has said, or when `heldMachine` is listed for that shape.
    if ((c.kind === 'keepsPlace' && c.at === at) || eight.some((finding) => finding.code === 'heldMachine' && finding.at === at)) continue
    out.push({ id: `keepsPlace:${at}`, code: 'keepsPlace', level: 'hint', say: sayKeepsPlace({ who: name(at), busy: row.busy, share }), at, play: 'letGo' })
  }

  // hourWorth: the bottleneck limits what gets done, and has hours it was open.
  const first = c.none === null && c.kind !== null ? FIRST_TO_TRY[c.kind] : undefined
  const bottleneck = c.at === null ? undefined : graph.stations.get(c.at)
  if (first !== undefined && bottleneck && run.totals.done > 0) {
    const open = openSeconds(bottleneck, run, graph, end)
    if (open > 0) {
      const kinds = new Set<WorkKindId>()
      for (const work of reader.cases()) if (work.fate === 'done') kinds.add(work.endedAs)
      const kind = kinds.size === 1 ? kinds.values().next().value : undefined
      const work = kind === undefined ? 'pieces of work' : kindName(graph, kind, 2)
      out.push({ id: 'hourWorth', code: 'hourWorth', level: 'hint', say: sayHourWorth({ done: run.totals.done, hours: open / 3600, work, who: name(bottleneck.id) }), at: bottleneck.id, play: first })
    }
  }

  // openMoney: a tenth or more of what the run cost is in work that was not finished.
  const cost = run.totals.cost
  const open = cost > 0 ? openCost(run, graph, reader) : 0
  if (open > 0 && open >= THRESHOLDS.behindShare * cost) {
    out.push({ id: 'openMoney', code: 'openMoney', level: 'hint', say: sayOpenMoney({ open: Math.min(open, cost), cost }), play: 'startLess' })
  }
  return out
}

/* -------------------------------------------------------------------- the list */

const LEVELS: Record<RunFinding['level'], number> = { bad: 0, warn: 1, hint: 2 }

/**
 * What was said of a whole run that is worked out, remembered by the run (5.5) for as long as the record stands
 * as it was: its items, its end, its totals, its shapes' rows and its answers are the ones it had, and the graph
 * is the same one (a drawing that has changed is another). The spans are not looked at.
 */
interface Said {
  graph: FactoryGraph
  items: number
  ended: FactoryRun['ended']
  stopped: FactoryRun['stopped']
  totals: FactoryRun['totals']
  stations: FactoryRun['stations']
  checks: FactoryRun['checks']
  list: readonly RunFinding[]
}

const said = new WeakMap<FactoryRun, Said>()

function standsAs(run: FactoryRun, graph: FactoryGraph, items: number, was: Said): boolean {
  return was.graph === graph && was.items === items && Object.is(was.ended, run.ended) && was.stopped === run.stopped && was.totals === run.totals && was.stations === run.stations && was.checks === run.checks
}

/**
 * A list of the caller's own, all the way down: what it does to the list, to a finding, to a finding's pieces of
 * work or to the place of its advice changes nothing that is remembered, and nothing another caller holds.
 */
function copyOf(list: readonly RunFinding[]): RunFinding[] {
  return list.map((finding) => {
    const copy: RunFinding = { ...finding }
    if (finding.cases) copy.cases = [...finding.cases]
    if (finding.advice) copy.advice = { ...finding.advice, at: { ...finding.advice.at } }
    return copy
  })
}

/** The five about the bottleneck as they were said of a record, and the bottleneck they were said for. */
const saidOfBottleneck = new WeakMap<FactoryRun, Said & { constraint: Constraint }>()

/**
 * What is worth a look in a run, the worst first: ordered by level and then by the table of 10.5. With `caseId`:
 * about that piece of work alone; a code with nothing to say of one piece of work says nothing, and a piece of
 * work the run does not have has no findings. The list of a whole run is worked out once for a record and again
 * when the record has grown or the drawing is another (5.5); the list handed back is the caller's own.
 *
 * With `constraint` (ai-factory-toc.md, T6.2 and T9.5): the five findings about the bottleneck follow the eight,
 * in the table's order (they are hints, and the eight are not). They are about the whole load: with `caseId`, of
 * a record that is still being worked out and of the lead's record, the list is the eight alone.
 */
export function findingsOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, opts?: FindingsOptions): RunFinding[] {
  const eight = theEight(run, graph, reader, opts?.caseId)
  const constraint = opts?.constraint
  if (constraint === undefined || opts?.caseId !== undefined) return eight
  // The five are worked out once for a record and a bottleneck, as the eight are once for a record (5.5).
  const count = Array.isArray(run.items) ? run.items.length : -1
  const was = saidOfBottleneck.get(run)
  if (was && was.constraint === constraint && standsAs(run, graph, count, was)) return [...eight, ...copyOf(was.list)]
  const five = aboutBottleneck(run, graph, reader, constraint, eight)
  // A record that is still being worked out is asked anew: what it holds changes in place.
  if (!(count > 0 && run.totals.started === 0)) {
    saidOfBottleneck.set(run, { graph, items: count, ended: run.ended, stopped: run.stopped, totals: run.totals, stations: run.stations, checks: run.checks, list: five, constraint })
  }
  return [...eight, ...copyOf(five)]
}

/** The eight of 10.5. */
function theEight(run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number | undefined): RunFinding[] {
  const count = Array.isArray(run.items) ? run.items.length : -1
  if (caseId === undefined) {
    const was = said.get(run)
    if (was && standsAs(run, graph, count, was)) return copyOf(was.list)
  }
  const all = reader.cases()
  let work = all
  if (caseId !== undefined) {
    const picked = all.find((one) => one.case === caseId)
    if (!picked) return []
    work = [picked]
  }
  const items = Array.isArray(run.items) ? run.items : []
  const scope: Scope = {
    run,
    graph,
    reader,
    work,
    picked: caseId !== undefined,
    one: work.length === 1 ? work[0] : null,
    end: Number.isFinite(run.ended) ? run.ended : 0,
    growing: items.length > 0 && run.totals.started === 0,
    list: [],
  }

  // In the order of the table.
  endedBadly(scope)
  notMet(scope)
  const stuck = stopped(scope)
  waitsMost(scope)
  // A run that stopped has said what is still inside, and where.
  if (!stuck) stillOpen(scope)
  heldMachine(scope)
  // The one pass over the spans: of the piece of work in hand, or of the whole run when a tenth of it may have gone round.
  if (scope.one) wentRound(scope, roundsOf(scope, reader.caseOf(scope.one.case).spans))
  else if (work.length > 0 && mayHaveGoneRound(scope)) wentRound(scope, roundsOf(scope, run.spans))
  escaped(scope)

  // By level; within a level the order above stays, which is the table's.
  const list = scope.list
    .map((finding, place) => ({ finding, place }))
    .sort((a, b) => LEVELS[a.finding.level] - LEVELS[b.finding.level] || a.place - b.place)
    .map((entry) => entry.finding)
  // One piece of work is asked anew, and so is a record that is still being worked out: what it holds changes in place.
  if (caseId !== undefined || scope.growing) return list
  said.set(run, { graph, items: count, ended: run.ended, stopped: run.stopped, totals: run.totals, stations: run.stations, checks: run.checks, list })
  return copyOf(list)
}
