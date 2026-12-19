import { CONCEPT_DEFAULTS, DEFAULT_NODE_FACTORY, FAMILY_DEFAULTS } from '../../model/factory'
import type { FactoryRun, LinkId, NodeFactory, Seconds, StationId } from '../../model/types'
import { goesTo, openSeconds, readRun, shiftsOf, usesOf } from '../engine'
import type { FactoryGraph, RunReader, Station } from '../engine'
import { saysNo } from '../engine/problems'
import { keptPlaces, servedBy } from '../findings/findings'
import { countOf, listWords, placeWords, stuckWords } from '../findings/sentences'
import type { StuckReason } from '../findings/sentences'
import { THRESHOLDS } from '../findings/thresholds'
import { formatCount, formatShare, formatSpan } from '../words'
import { waitingAt } from './chain'
import type { Constraint, ConstraintKind } from './types'

/*
 * Finding the bottleneck (ai-factory-toc.md, T4.1, T6.1, T6.4 and T9.1): the one rule and its sentences.
 *
 * The rule takes Simulate's verdict as given. Where the run falls behind it starts at the shape the verdict
 * names, follows what the work there waits for to the end of its chain, and then goes on along the way to done:
 * the longest line stands in front of the FIRST of two full shapes, and what gets done is set by the later one.
 * Where the run keeps up it names no bottleneck, and says where most of the waiting is instead. It reads the
 * verdict, the totals the record holds, the reader of what work waits for at the end of the run (`waitingAt`),
 * and the engine's own readings; it changes nothing and keeps nothing but its last answer for a record and one
 * small reading of the end of a record, by the record object.
 */

const HOUR = 3600
const DAY = 86_400
/** A chain is at most eight links (T2.1). */
const LINKS = 8
/** How many hand-offs the way to done is followed. */
const HOPS = 32
/** The slices the worst moment is looked for in (T4.1). */
const SLICES = 120

/** What is answered where no bottleneck is said: `why` says which row of T4.1 it is. */
function noneNamed(why: NonNullable<Constraint['none']>): Constraint {
  return { none: why, at: null, seenAt: null, kind: null, rule: false, limits: 'leadTime', share: 0, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false }
}

/** The kinds of row 4 of T4.1: a rule that fails the work, or work that fails with no way on. Nothing is held there. */
const FAILS: ReadonlySet<ConstraintKind> = new Set<ConstraintKind>(['budget', 'laps', 'limit', 'noWayOn'])

/** The kinds that are rules with no shortage in them (T4.1): never its hours, never a place that is kept. */
const RULES: ReadonlySet<ConstraintKind> = new Set<ConstraintKind>(['onPurpose', 'budget', 'laps', 'limit'])

/* ------------------------------------------------------- two counts of the record */

/** What stands still at a shape when the record ends, counted: for the sentence of a run that stalled, which is handed no reader. */
interface Standing {
  /** How many items stand there, by the record's own word for it: 'line' for a wait, else the reason of the hold. */
  why: Map<string, number>
  /** The place of each one's last span among the record's spans. */
  spans: number[]
}

/**
 * Two counts the rule and its sentences take from the record itself, neither of them a reading of what work
 * waits for (that is `waitingAt`'s alone): how many times each connector was travelled forward, for the way to
 * done; and how many items stand still at a shape when the record ends, with the reason the record gives.
 */
interface Counts {
  spans: number
  ended: Seconds
  standing: Map<StationId, Standing>
  passed: Map<LinkId, number>
}

const COUNTS = new WeakMap<FactoryRun, Counts>()

/** One pass over the record, kept for as long as the record stands as it was. */
function countsOf(run: FactoryRun): Counts {
  const spans = Array.isArray(run.spans) ? run.spans : []
  const items = Array.isArray(run.items) ? run.items : []
  const was = COUNTS.get(run)
  if (was && was.spans === spans.length && Object.is(was.ended, run.ended)) return was
  const out: Counts = { spans: spans.length, ended: run.ended, standing: new Map(), passed: new Map() }
  const placed = new Set<number>()
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i]
    if (span.kind === 'move') {
      if (!span.back) out.passed.set(span.at, (out.passed.get(span.at) ?? 0) + 1)
      // An item whose last span is a move is on its way: it stands nowhere.
      placed.add(span.item)
      continue
    }
    // A unit in use is a span at the shape that lends it: not where the item is.
    if (span.via !== undefined || placed.has(span.item)) continue
    placed.add(span.item)
    const item = items[span.item]
    if (!item || item.ended !== null || (span.kind !== 'wait' && span.kind !== 'hold')) continue
    let there = out.standing.get(span.at)
    if (!there) out.standing.set(span.at, (there = { why: new Map(), spans: [] }))
    const why = span.kind === 'wait' ? 'line' : (span.reason ?? 'line')
    there.why.set(why, (there.why.get(why) ?? 0) + 1)
    there.spans.push(i)
  }
  COUNTS.set(run, out)
  return out
}

/** The key with the largest number; the first one met wins among equals. Null when there is none above nothing. */
function most<K>(counts: ReadonlyMap<K, number>): K | null {
  let best: K | null = null
  let top = 0
  for (const [key, n] of counts) {
    if (n > top) {
      top = n
      best = key
    }
  }
  return best
}

/* ------------------------------------------------------------------- the chain */

/** What the rule reads, gathered once for a record. */
interface Reading {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  end: Seconds
}

/** Where a chain ends, and where its line is seen when that is another shape. Null: the work there waits for nothing that stands still. */
interface ChainEnd {
  at: StationId
  seenAt: StationId | null
}

/** The shape that serves a waiting place, through the waiting places between them; the shape itself for any other. */
function serverOf(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph, at: StationId): StationId {
  let here = at
  const seen = new Set<StationId>([at])
  for (let link = 0; link < LINKS; link++) {
    const next = servedBy(run, graph, here)
    if (next === null || seen.has(next)) break
    seen.add(next)
    here = next
    if (graph.stations.get(next)?.role !== 'wait') break
  }
  return here
}

/**
 * Row 5 (a) of T4.1: of the work that stands at a shape at the end of the run, the end of the chain most of it
 * waits on. One reading says it: `waitingAt` at the end of the run, the one reader of what work waits for. Work
 * that has stood there for less than the reader's minute is not told at its usual bar: where the reader names
 * nothing at the shape, it is asked once more with no bar, and answers for that work as for any other. Where
 * nothing stands still there when the run ends, a waiting place whose line stood there during the run is the line
 * of whoever serves it (`servedBy`, with the run's totals). Null when nothing stands still there, or when what
 * the work there waits for is on its way or being worked on: nothing holds it but time.
 */
function chainEnd(reading: Reading, from: StationId): ChainEnd | null {
  const { run, graph, reader, end } = reading
  for (const bar of [undefined, { least: 0 }]) {
    const ends = new Map<StationId, number>()
    let asked = false
    for (const wait of waitingAt(run, graph, reader, end, bar).waits) {
      if (wait.at !== from) continue
      asked = true
      if (wait.end !== null) ends.set(wait.end, (ends.get(wait.end) ?? 0) + wait.cases.length)
    }
    const said = most(ends)
    // A shape whose places are kept by work that only waits for an answer is where that chain is cut: letting
    // go there comes before anything at the shape the answer waits for (T4.1, the kind "keeps its place").
    if (said !== null && said !== from && keptShare(run, graph, from) >= THRESHOLDS.keepsPlace) return { at: from, seenAt: null }
    if (said !== null) return { at: said, seenAt: said === from ? null : from }
    // It knows the work there and names no end for any of it: nothing holds it but time.
    if (asked) return null
  }
  // Nothing stands still there now. A waiting place still has its line where the run's totals say so.
  const served = serverOf(run, graph, from)
  return served !== from && (run.stations[from]?.longestLine ?? 0) > 0 ? { at: served, seenAt: from } : null
}

/* ------------------------------------------------------------- lines that grow */

/** The slices a line is read in: a run of whole days day by day, any other run in quarters. */
function slicesOf(end: Seconds): number {
  const days = Math.round(end / DAY)
  return days >= 2 && Math.abs(days * DAY - end) <= HOUR ? days : 4
}

/**
 * How many waited at a shape in the last slice of the run when its line grew to the end of the run, else 0: the
 * last slice is the longest of all and has one waiting or more. A run of whole days is read day by day, so that
 * a night is set against a night; any other run in quarters.
 */
function lineGrew(reading: Reading, at: StationId): number {
  const { reader, end } = reading
  const slices = slicesOf(end)
  const line = reader.series('waiting', at, slices)
  const last = line[slices - 1] ?? 0
  if (!(last >= 1)) return 0
  for (let i = 0; i < slices - 1; i++) if (line[i] >= last) return 0
  return last
}

/** The line of a shape as it grew: its own, that of the waiting place it serves, or that of the shapes held for its machines. */
function ownLineGrew(reading: Reading, at: StationId, seen: StationId | null): number {
  const own = lineGrew(reading, at)
  return seen === null || seen === at ? own : Math.max(own, lineGrew(reading, seen))
}

/**
 * The hand-offs that carry work on from a shape; from the last shape of a diagram inside a shape, those of that
 * shape. One that asks for an outcome that says no sends work back, and carries none on.
 */
function waysOn(graph: FactoryGraph, from: StationId): { links: LinkId[]; of: StationId } {
  let here: StationId | null = from
  for (let depth = 0; here !== null && depth < 4; depth++) {
    const station = graph.stations.get(here)
    if (!station) break
    const links = station.flows.filter((id) => {
      const link = graph.links.get(id)
      return link !== undefined && link.to !== here && !saysNo(link.on)
    })
    if (links.length > 0) return { links, of: here }
    here = station.parent
  }
  return { links: [], of: from }
}

/**
 * How busy a shape was while it was open, counted from the moment work first reached it: a shape further on
 * cannot be busy before the first work has come through, and in a run of a working day that start is an eighth
 * of the day (the rule against trial, "A working day" of "Review becomes the bottleneck": Reviewers is busy 83%
 * of the day and all of it once work arrives, and one more reviewer is the only more that gets more done).
 * `StationTotals.busy` where the shape was busy from the start; null where it has no limit.
 */
function busySince(reading: Reading, at: StationId): number | null {
  const { run, graph, reader, end } = reading
  const row = run.stations[at]
  if (!row || row.busy === null) return null
  const station = graph.stations.get(at)
  if (!station || row.busy > THRESHOLDS.busy) return row.busy
  const first = reader.series('working', at, SLICES).findIndex((working) => working > 0)
  if (first <= 0) return row.busy
  const open = openSeconds(station, run, graph, end)
  const before = openSeconds(station, run, graph, (first * end) / SLICES)
  return before > 0 && open > before ? Math.min(1, (row.busy * open) / (open - before)) : row.busy
}

/**
 * For step (b) alone: how busy a shape was, of the time it was open, SINCE A
 * LINE FIRST STOOD IN FRONT OF IT: one waiting or more over a 120th of the run, in its own line or in the waiting
 * place it serves. A shape further on gets its first work early and its first line late, and until that line
 * stands it limits nothing: so the rule holds against its trials on other lucks than the one that ships too (on
 * runs 1 to 200 of "A working day" of "Review becomes the bottleneck" it stayed at Coding agents on 95 with
 * `busySince` alone, where one more reviewer got more done on 49 of them, by 3 or more on 26; with this reading
 * on 48, 14 and 2). Null where no line ever stood there, or the shape has no limit.
 */
function busyWithLine(reading: Reading, at: StationId, seen: StationId | null): number | null {
  const { run, graph, reader, end } = reading
  const row = run.stations[at]
  const station = graph.stations.get(at)
  if (!row || row.busy === null || !station || !(row.busy > 0)) return null
  const own = reader.series('waiting', at, SLICES)
  const other = seen === null || seen === at ? null : reader.series('waiting', seen, SLICES)
  let first = -1
  for (let i = 0; i < SLICES; i++) {
    if (Math.max(own[i] ?? 0, other?.[i] ?? 0) >= 1) {
      first = i
      break
    }
  }
  if (first < 0) return null
  // What it worked before that slice is taken off, and so is the time it was open before it.
  const working = reader.series('working', at, SLICES)
  const width = end / SLICES
  let workedBefore = 0
  for (let i = 0; i < first; i++) workedBefore += (working[i] ?? 0) * width
  const open = openSeconds(station, run, graph, end)
  const before = openSeconds(station, run, graph, first * width)
  if (!(open > before)) return null
  const capacity = row.worked / row.busy
  return Math.min(1, (row.worked - workedBefore) / ((capacity * (open - before)) / open))
}

/**
 * The other half of reading A: for step (b) a line "grew to the end" also where one or more wait
 * in the last slice of the run (its last quarter; the last day of a run of whole days, as `lineGrew` reads it),
 * in the shape's own line or in the waiting place it serves.
 */
function lineStands(reading: Reading, at: StationId, seen: StationId | null): boolean {
  const { reader, end } = reading
  const slices = slicesOf(end)
  const stands = (id: StationId): boolean => (reader.series('waiting', id, slices)[slices - 1] ?? 0) >= 1
  return stands(at) || (seen !== null && seen !== at && stands(seen))
}

/**
 * Row 5 (b) of T4.1: from the shape of (a) on, toward done. A shape further on that over half of what the shape
 * before it finishes goes on to, that was busy over `THRESHOLDS.busy` of the time it was open, and whose own line
 * grew to the end of the run: the last such. Null when there is none. A line that stands in a waiting place on
 * the way is the line of the shape that serves it.
 *
 * "Busy" is read here by the larger of two readings: since work first reached the shape (`busySince`)
 * and since a line first stood in front of it (`busyWithLine`); and its line grew to the end
 * where the last slice is the longest (`lineGrew`) or one or more still wait in it (`lineStands`). Both hold for
 * this step alone: every other reading of the rule is `busySince` and `lineGrew`.
 *
 * A shape on the way whose places are kept by work held for a machine is full for want of machines, however few
 * of its places are at work: where its line grew to the end or stands, the shape that lends the machines is named
 * as `lenderHeldFor` reads it, with that shape as where its line is seen (the rule against trials, T4.1: one more
 * at once at the full shape before it gets nothing more done, and one more machine does).
 */
function furtherOn(reading: Reading, from: StationId): ChainEnd | null {
  const { run, graph } = reading
  const passed = countsOf(run).passed
  let named: ChainEnd | null = null
  let share = 1
  let here = from
  const been = new Set<StationId>([from])
  for (let hop = 0; hop < HOPS; hop++) {
    const { links, of } = waysOn(graph, here)
    let way: LinkId | null = null
    let carried = 0
    for (const id of links) {
      const count = passed.get(id) ?? 0
      if (count > carried) {
        carried = count
        way = id
      }
    }
    const to = way === null ? undefined : graph.links.get(way)?.to
    const finished = run.stations[of]?.finished ?? 0
    if (to === undefined || !(finished > 0) || been.has(to)) break
    share *= Math.min(1, carried / finished)
    if (!(share > 0.5)) break
    been.add(to)
    const before = here
    here = to
    const seen = graph.stations.get(before)?.role === 'wait' ? before : null
    const lined = (): boolean => ownLineGrew(reading, here, seen) > 0 || lineStands(reading, here, seen)
    const busy = Math.max(busySince(reading, here) ?? 0, busyWithLine(reading, here, seen) ?? 0)
    if (!(busy > THRESHOLDS.busy)) {
      const station = graph.stations.get(here)
      const lender = station !== undefined && usesOf(graph, station).length > 0 && lined() ? lenderHeldFor(reading, here) : null
      // A lender that is itself a shape passed on the way had its turn there.
      if (lender !== null && !been.has(lender)) {
        named = { at: lender, seenAt: here }
        share = 1
      }
      continue
    }
    if (lined()) {
      named = { at: here, seenAt: seen !== null && lineGrew(reading, seen) > 0 ? seen : null }
      share = 1
    }
  }
  return named
}

/** Another shape whose line grew to the end of the run, the largest (T4.1); null when there is none. */
function largestLine(reading: Reading, but: ReadonlySet<StationId>): StationId | null {
  const { run, graph } = reading
  let best: StationId | null = null
  let top = 0
  for (const [id, row] of Object.entries(run.stations ?? {})) {
    if (but.has(id) || !graph.stations.has(id) || !(row.longestLine > 1)) continue
    const line = lineGrew(reading, id)
    if (line > top) {
      top = line
      best = id
    }
  }
  return best
}

/** The shapes after a shape on the way to done that have a limit and are busy under a third (T4.1), the nearest first. */
function roomAfter(reading: Reading, at: StationId): StationId[] {
  const { run, graph } = reading
  const room: StationId[] = []
  const been = new Set<StationId>([at])
  let front: StationId[] = [at]
  for (let hop = 0; hop < HOPS && front.length > 0; hop++) {
    const next: StationId[] = []
    for (const from of front) {
      for (const id of waysOn(graph, from).links) {
        const to = graph.links.get(id)?.to
        if (to === undefined || been.has(to)) continue
        been.add(to)
        next.push(to)
        const row = run.stations[to]
        if (row && row.busy !== null && row.arrived > 0 && row.busy < THRESHOLDS.hasRoom) room.push(to)
      }
    }
    front = next
  }
  return room
}

/* ---------------------------------------------------------- what a shape costs */

/** The time work lost to a shape: what waited for it, in its own line and in the waiting places it serves, and what it held on purpose. */
interface Lost {
  waited: Seconds
  closed: Seconds
  held: Seconds
  /** The waiting place most of its line stood in, when its line is seen elsewhere. */
  seen: StationId | null
  seenWaited: Seconds
}

/**
 * Row 6 of T4.1: for each shape the time work lost to it; a waiting place's `waited` goes to whoever serves it.
 * A hold for an answer is in no shape's totals: the ask's own wait is, where the ask stands, and goes to whoever
 * serves that place in the same way.
 */
function lostTo(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph): Map<StationId, Lost> {
  const out = new Map<StationId, Lost>()
  const entry = (id: StationId): Lost => {
    let lost = out.get(id)
    if (!lost) out.set(id, (lost = { waited: 0, closed: 0, held: 0, seen: null, seenWaited: 0 }))
    return lost
  }
  for (const [id, row] of Object.entries(run.stations ?? {})) {
    const station = graph.stations.get(id)
    if (!station) continue
    // What a join holds waits for the other parts, not for the join: nothing waits there for the shape itself,
    // and the part it waits for is being worked on.
    if (row.held > 0 && !station.joins) entry(id).held += row.held
    if (!(row.waited > 0)) continue
    const server = serverOf(run, graph, id)
    const lost = entry(server)
    lost.waited += row.waited
    lost.closed += row.waitedClosed
    if (server !== id && row.waited > lost.seenWaited) {
      lost.seen = id
      lost.seenWaited = row.waited
    }
  }
  return out
}

/** The time all the work was in the factory, added up: the sum the finding `waitsMost` sets a line against. */
function leadOf(reading: Reading): Seconds {
  let lead = 0
  for (const work of reading.reader.cases()) lead += Math.max(0, (work.ended ?? reading.end) - work.born)
  return lead
}

/** The share of its busy time a shape only waited for an answer, its place kept (T6.2); 0 where the record has no calls. */
function keptShare(run: FactoryRun, graph: FactoryGraph, at: StationId): number {
  const kept = keptPlaces(run, graph).get(at)
  const worked = run.stations[at]?.worked ?? 0
  return kept && worked > 0 ? Math.min(1, kept.waited / worked) : 0
}

/** The kind of a shape that is named, first match (T4.1), from what work lost to it. */
function kindOf(reading: Reading, at: StationId, lost: Lost | undefined): ConstraintKind {
  const { run, graph } = reading
  const waited = lost?.waited ?? 0
  const held = lost?.held ?? 0
  if (waited > 0 && waited >= held && (lost?.closed ?? 0) > waited / 2) return 'hours'
  if (held > 0 && held > waited) return 'onPurpose'
  if (keptShare(run, graph, at) >= THRESHOLDS.keepsPlace) return 'keepsPlace'
  const busy = busySince(reading, at)
  return busy !== null && busy > THRESHOLDS.busy ? 'tooFew' : 'burst'
}

/** The numbers a shape has with nothing set on it: its concept's, its family's, the defaults. */
function usualOf(station: Station): Partial<NodeFactory> {
  return { ...DEFAULT_NODE_FACTORY, ...(station.family ? FAMILY_DEFAULTS[station.family] : {}), ...(station.concept ? CONCEPT_DEFAULTS[station.concept] : {}) }
}

/**
 * True when nobody set the shape's at once, takes and hours: they are its concept's, and no change of the run
 * sets its at once or its hours. A rule is a number of its own, and that number is what the reading rests on:
 * the budget, the cap on laps, the limit on the line, and for work held on purpose the batch (how many it
 * gathers, how long it waits for them; a timer's time is its "takes"). Where somebody set it, in the drawing or
 * by a change of the run, the shape is not read from usual numbers, whatever its at once, takes and hours are.
 */
function usualNumbers(run: FactoryRun, graph: FactoryGraph, at: StationId, kind: ConstraintKind): boolean {
  const station = graph.stations.get(at)
  if (!station) return false
  const usual = usualOf(station)
  if (station.workers !== usual.workers || station.takes !== usual.takes || station.hours !== usual.hours) return false
  if (kind === 'budget' && station.budget !== usual.budget) return false
  if (kind === 'laps' && station.laps !== usual.laps) return false
  if (kind === 'limit' && station.holds !== usual.holds) return false
  if (kind === 'onPurpose' && (station.gathers !== usual.gathers || station.patience !== usual.patience)) return false
  return !shiftsOf(station, run).some(
    (shift) => shift.workers !== undefined || shift.hours !== undefined || (kind === 'budget' && shift.budget !== undefined) || (kind === 'onPurpose' && shift.gathers !== undefined),
  )
}

/** The worst moment (T4.1): the end of the slice with the most waiting where the line is seen; the end of the run when the line only grew. */
function worstMoment(reading: Reading, seen: StationId): Seconds {
  const { reader, end } = reading
  const line = reader.series('waiting', seen, SLICES)
  let worst = -1
  let top = 0
  // Of slices with as much waiting the last: a line that stays at its longest to the end has its worst moment there.
  line.forEach((waiting, slice) => {
    if (waiting > 0 && waiting >= top) {
      top = waiting
      worst = slice
    }
  })
  return worst < 0 || worst === SLICES - 1 ? end : ((worst + 1) * end) / SLICES
}

/**
 * The shape that is held for the machines a shape lends: of several that use it, the one most work came to. Null
 * for a shape nothing uses. What a shape uses and who lends it are the engine's own readings (`usesOf`, `goesTo`):
 * a use may come out of a shape inside another, and that shape is then the one that is held.
 */
function visitorOf(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph, lender: StationId): StationId | null {
  let best: StationId | null = null
  let top = -1
  for (const station of graph.stations.values()) {
    if (station.id === lender) continue
    const lends = usesOf(graph, station).some((id) => {
      const link = graph.links.get(id)
      return link !== undefined && goesTo(link) === lender
    })
    if (!lends) continue
    const arrived = run.stations[station.id]?.arrived ?? 0
    if (arrived > top) {
      top = arrived
      best = station.id
    }
  }
  return best
}

/** A shape that is named, with everything said of it. */
function named(reading: Reading, chain: ChainEnd, kind: ConstraintKind | null, second: StationId | null, limits: Constraint['limits'], lead: Seconds): Constraint {
  const { run, graph } = reading
  const lost = lostTo(run, graph).get(chain.at)
  // Where its line is seen: the shape the chain began at, else the waiting place most of its line stood in, else
  // for a shape that lends machines the shape that is held for them. What waited there is in this shape's totals.
  const seen = chain.seenAt ?? lost?.seen ?? visitorOf(run, graph, chain.at)
  const waited = lost?.waited ?? 0
  const closed = lost?.closed ?? 0
  const whole: Lost = { waited, closed, held: lost?.held ?? 0, seen, seenWaited: 0 }
  const what = kind ?? kindOf(reading, chain.at, whole)
  return {
    none: limits === 'done' ? null : 'keepsUp',
    at: chain.at,
    seenAt: seen,
    kind: what,
    rule: RULES.has(what),
    limits,
    share: lead > 0 ? Math.min(1, (whole.waited + whole.held) / lead) : 0,
    closedShare: waited > 0 ? Math.min(1, closed / waited) : 0,
    also: null,
    second,
    room: limits === 'done' ? roomAfter(reading, chain.at) : [],
    moment: worstMoment(reading, seen ?? chain.at),
    usual: usualNumbers(run, graph, chain.at, what),
  }
}

/* ------------------------------------------------------ a rule that fails work */

/**
 * The shape that holds the budget a shape is stopped by, as the one reader says it at the end of the run: a
 * shape that is stopped waits for the shape that holds the budget (T2.3, the budget's row). Null where the reader
 * names none: the shape itself is then where the rule is held.
 */
function budgetHolder(reading: Reading, at: StationId): StationId | null {
  const { run, graph, reader, end } = reading
  for (const wait of waitingAt(run, graph, reader, end).waits) if (wait.at === at && wait.cause === 'budget' && wait.end !== null) return wait.end
  return null
}

/** Row 4 of T4.1: most of the work fails. The rule that fails it, at the shape that holds the rule; `seenAt` is the verdict's shape. */
function failsBy(reading: Reading, seen: StationId, lead: Seconds): Constraint {
  const { reader } = reading
  const how = new Map<string, number>()
  for (const work of reader.cases()) if (work.fate === 'failed' && work.at === seen) how.set(work.outcome, (how.get(work.outcome) ?? 0) + 1)
  const outcome = most(how)
  let kind: ConstraintKind = 'noWayOn'
  let at = seen
  if (outcome === 'overBudget') {
    kind = 'budget'
    at = budgetHolder(reading, seen) ?? seen
  } else if (outcome === 'gaveUp') kind = 'laps'
  else if (outcome === 'turnedAway' || outcome === 'timedOut') kind = 'limit'
  const said = named(reading, { at, seenAt: at === seen ? null : seen }, kind, null, 'done', lead)
  // The verdict's shape, where most of the failed work ended, also when the shape itself holds the rule.
  return { ...said, seenAt: at === seen ? null : seen, room: [] }
}

/* ------------------------------------------------------------- held for machines */

/**
 * A factory that falls behind for want of machines: the shape that lends the
 * machines most of the work that keeps a place at a shape is held for when the run ends, where that lender was
 * busy over `THRESHOLDS.busy` of the time it was open. The reader says it: a wait at the shape whose cause is a
 * machine and whose chain ends at another shape, told with no bar. One place so kept is enough. Where nobody is
 * held for a machine at the moment the run ends, the hold is read once more at the start of the run's last 120th:
 * with times that do not vary every machine can come free at that very moment, and the work that was held for one
 * until then is told as held by nothing. Null where no place there is kept by work held for a machine, or the
 * lender had room: the line is then the shape's own.
 */
function lenderHeldFor(reading: Reading, at: StationId): StationId | null {
  const { run, graph, reader, end } = reading
  for (const time of [end, end - end / SLICES]) {
    const ends = new Map<StationId, number>()
    for (const wait of waitingAt(run, graph, reader, time, { least: 0 }).waits) {
      if (wait.at === at && wait.cause === 'machine' && wait.end !== null && wait.end !== at) ends.set(wait.end, (ends.get(wait.end) ?? 0) + wait.cases.length)
    }
    const lender = most(ends)
    if (lender === null) continue
    const busy = busySince(reading, lender)
    return busy !== null && busy > THRESHOLDS.busy ? lender : null
  }
  return null
}

/* ------------------------------------------------------------------- the rule */

/** The verdicts of a run that falls behind, whose time was up, or in which nothing finished (row 5 of T4.1). */
export const BEHIND: ReadonlySet<string> = new Set(['fallsBehind', 'timeUp', 'nothingFinished'])
/** The verdicts of a run that keeps up (row 6). */
export const KEEPS_UP: ReadonlySet<string> = new Set(['keepsUp', 'littleToSpare', 'allDone'])

/**
 * T4.1, first match. The verdict is Simulate's and is handed in, so this folder stays below Simulate's and
 * Simulate may call it.
 *
 * No bottleneck names a shape where nothing waits. A shape that only waits
 * for the other parts is followed to where the missing parts stand; where what the work at the verdict's shape
 * waits for is on its way or being worked on, the largest line that grew to the end of the run is where the rule
 * starts, and with no such line none is named (`none: 'unknown'`): the run says nothing of where work would wait.
 *
 * One record is asked several times for one answer (the scorecard, the lines of the bottleneck, the text of a
 * run): the answer is kept by the record object and said again to whoever asks with the same drawing, reader and
 * verdict, for as long as the record stands as it was. It is one object for all of them, so it is frozen with
 * what it holds: no asker changes what the next is told.
 */
export function constraintOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, verdict: { kind: string; at?: StationId }): Constraint {
  const spans = Array.isArray(run.spans) ? run.spans.length : 0
  const known = NAMED.get(run)
  if (known && known.spans === spans && Object.is(known.ended, run.ended) && known.graph === graph && known.reader === reader && known.kind === verdict.kind && known.at === verdict.at) return known.constraint
  const constraint = unchanging(firstMatch(run, graph, reader, verdict))
  NAMED.set(run, { spans, ended: run.ended, graph, reader, kind: verdict.kind, at: verdict.at, constraint })
  return constraint
}

/** The answer frozen, with the list and the second shape it holds. */
function unchanging(constraint: Constraint): Constraint {
  Object.freeze(constraint.room)
  if (constraint.also !== null) Object.freeze(constraint.also)
  return Object.freeze(constraint)
}

/** The bottleneck a record was last asked for, with what it was asked with, kept by the record object. */
const NAMED = new WeakMap<FactoryRun, { spans: number; ended: Seconds; graph: FactoryGraph; reader: RunReader; kind: string; at: StationId | undefined; constraint: Constraint }>()

/** The rows of T4.1 in their order, read from the record. */
function firstMatch(run: FactoryRun, graph: FactoryGraph, reader: RunReader, verdict: { kind: string; at?: StationId }): Constraint {
  if (run.part === 'lead') return noneNamed('lead')
  if (verdict.kind === 'nothingTakesPart' || verdict.kind === 'nothingArrives') return noneNamed('nothing')
  const reading: Reading = { run, graph, reader, end: Number.isFinite(run.ended) ? run.ended : 0 }
  const lead = leadOf(reading)

  if (verdict.kind === 'stalled') {
    if (verdict.at === undefined) return noneNamed('unknown')
    const chain = chainEnd(reading, verdict.at) ?? { at: verdict.at, seenAt: null }
    return { ...named(reading, chain, 'never', null, 'done', lead), room: [] }
  }

  if (verdict.kind === 'mostFails') return verdict.at === undefined ? noneNamed('unknown') : failsBy(reading, verdict.at, lead)

  if (BEHIND.has(verdict.kind)) {
    // (a) The end of the chain most of the work at the verdict's shape waits on.
    let first = verdict.at === undefined ? null : chainEnd(reading, verdict.at)
    if (first === null) {
      // Nothing waits there: the lines themselves say where, or nothing does.
      const line = largestLine(reading, new Set(verdict.at === undefined ? [] : [verdict.at]))
      first = line === null ? null : (chainEnd(reading, line) ?? { at: line, seenAt: null })
    }
    if (first === null) return noneNamed('unknown')
    // (b) Then on, toward done: the last full shape whose own line grew sets what gets done.
    const on = furtherOn(reading, first.at)
    if (on !== null) {
      // The kind of a shape step (b) moved on to is "too few at once" where no earlier kind matches:
      // it was busy over the bar by the reading that moved the rule there, so it is no burst.
      const said = named(reading, on, null, first.seenAt ?? first.at, 'done', lead)
      return said.kind === 'burst' ? { ...said, kind: 'tooFew' } : said
    }
    // Step (b) names nothing. Where work that keeps a place at the shape of (a) is held for a machine when the run
    // ends, its places are not what is short: one more place there gets nothing more done, one more machine does.
    // The hold is followed to the shape that lends the machines where that shape was busy over the bar, and its
    // line is seen at the shape that uses them. A second line is named beside either:
    // another shape whose line grew to the end of the run, the largest (T4.1).
    const but = new Set<StationId>([first.at])
    if (first.seenAt !== null) but.add(first.seenAt)
    const lender = lenderHeldFor(reading, first.at)
    if (lender !== null) return named(reading, { at: lender, seenAt: first.at }, null, largestLine(reading, new Set<StationId>([...but, lender])), 'done', lead)
    return named(reading, first, null, largestLine(reading, but), 'done', lead)
  }

  if (KEEPS_UP.has(verdict.kind)) {
    // No bottleneck. What is named instead is where most of the waiting is, when it is a tenth of all lead time.
    const sizes = [...lostTo(run, graph)].map(([at, lost]) => ({ at, lost, size: lost.waited + lost.held })).sort((a, b) => b.size - a.size)
    const top = sizes[0]
    if (!top || !(lead > 0) || top.size < THRESHOLDS.lineShare * lead) return noneNamed('keepsUp')
    const said = named(reading, { at: top.at, seenAt: top.lost.seen }, null, null, 'leadTime', lead)
    const beside = sizes[1]
    if (!beside || beside.size < THRESHOLDS.aboutOneSize * top.size) return said
    return { ...said, also: { at: beside.at, kind: kindOf(reading, beside.at, beside.lost), share: Math.min(1, beside.size / lead) } }
  }

  return noneNamed('unknown')
}

/* --------------------------------------------------------------- the sentences */

/**
 * The ten kinds in bare words, T4.1's own: what stands after a colon ("Most of the waiting is for Reviewer: its
 * hours.", "The bottleneck is still Reviewers: too few at once now."). The one table of these words.
 */
export const KIND_WORDS: Record<ConstraintKind, string> = {
  hours: 'its hours',
  onPurpose: 'held on purpose',
  keepsPlace: 'keeps its place',
  budget: 'the budget',
  laps: 'a cap on laps',
  limit: 'a limit on a line',
  noWayOn: 'no way on',
  tooFew: 'too few at once',
  burst: 'a burst',
  never: 'it never ends',
}

/** A kind where it is what comes first at a bottleneck: "its hours first" (T6.1), else its bare words. */
function kindFirst(kind: ConstraintKind): string {
  return kind === 'hours' ? 'its hours first' : KIND_WORDS[kind]
}

/**
 * A kind by itself, for the plate: "Its hours first.", "Too few at once.", "Held on purpose." `first`: the shape
 * is the bottleneck. On the plate "Most of the waiting" of a run that keeps up nothing comes first, and the kind
 * stands in the card's own bare words: "Its hours." (T4.2: a wait there is never said as a bottleneck).
 */
function shortKind(kind: ConstraintKind, first: boolean): string {
  const words = first ? kindFirst(kind) : KIND_WORDS[kind]
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`
}

/** The work that stands at a shape when the record ends, by piece of work, and why most of it does. */
function stuckAt(run: FactoryRun, at: StationId): { count: number; reason: StuckReason } {
  const there = countsOf(run).standing.get(at)
  if (!there) return { count: 0, reason: null }
  const cases = new Set<number>()
  for (const place of there.spans) cases.add(run.spans[place].case)
  return { count: cases.size, reason: (most(there.why) ?? null) as StuckReason }
}

/**
 * How long the shape keeps each piece of work on purpose: a timer's time (a waiting place that takes time: what
 * "Takes" says on it), the longest a batch gathers, else what the shape held on average.
 */
function keepsFor(run: FactoryRun, graph: FactoryGraph, at: StationId): Seconds {
  const station = graph.stations.get(at)
  const row = run.stations[at]
  if (station && !station.joins) {
    if (station.gathers > 0 && station.patience > 0) return station.patience
    if (station.gathers === 0 && station.role === 'wait' && station.takes > 0) return station.takes
  }
  return row && row.arrived > 0 ? row.held / row.arrived : 0
}

/** Which of the two readings of "busy" a shape is over the bar by, kept by the record object for as long as the record stands as it was. */
const REACHED = new WeakMap<FactoryRun, { spans: number; ended: Seconds; at: Map<StationId, boolean> }>()

/**
 * True where a shape was busy over `THRESHOLDS.busy` of the time it was open since work first reached it
 * (`busySince`); false where it was so only since a line first stood in front of it (the reading
 * by which step (b) moves on). The sentence writers are handed no reader: where the whole run's
 * figure does not say which, the record is read once for this one shape. A record with no spans answers as the
 * first reading.
 */
function sinceReached(run: FactoryRun, graph: FactoryGraph, at: StationId): boolean {
  const spans = Array.isArray(run.spans) ? run.spans.length : 0
  let known = REACHED.get(run)
  if (!known || known.spans !== spans || !Object.is(known.ended, run.ended)) REACHED.set(run, (known = { spans, ended: run.ended, at: new Map() }))
  let reached = known.at.get(at)
  if (reached === undefined) {
    const busy = spans > 0 ? busySince({ run, graph, reader: readRun(run, graph), end: Number.isFinite(run.ended) ? run.ended : 0 }, at) : null
    reached = busy === null || busy > THRESHOLDS.busy
    known.at.set(at, reached)
  }
  return reached
}

/** Whether the line of a shape only stands to the end of the run, kept by the record object for as long as the record stands as it was. */
const STANDS = new WeakMap<FactoryRun, { spans: number; ended: Seconds; at: Map<string, boolean> }>()

/** The waiting places whose line is for a shape: those it takes its work from, through the waiting places between them. */
function placesServedBy(run: Pick<FactoryRun, 'stations'>, graph: FactoryGraph, at: StationId): StationId[] {
  const places: StationId[] = []
  for (const station of graph.stations.values()) {
    if (station.role === 'wait' && station.id !== at && serverOf(run, graph, station.id) === at) places.push(station.id)
  }
  return places
}

/**
 * True where the line of a shape stands to the end of the run and does not grow: one or
 * more wait in the last slice of the run (`lineStands`: its last quarter; the last day of a run of whole days),
 * and the line was longer before (`lineGrew` finds an earlier slice as long), in the shape's own line and where
 * its line is seen. Where its line is seen at a shape that is no waiting place (the shape held for its machines),
 * the line stands in front of that shape too, in the waiting places it takes its work from: the work held for a
 * machine there is as many as the places it keeps, whatever arrives, and what grows is the line in front of them.
 * False where any of these lines grew to the end, and where the record shows none of them in the last slice: the
 * sentence then stays as it was. The sentence writers are handed no reader: the record is read once for this one
 * shape. A record with no spans answers false.
 */
function lineOnlyStands(run: FactoryRun, graph: FactoryGraph, at: StationId, seen: StationId | null): boolean {
  const spans = Array.isArray(run.spans) ? run.spans.length : 0
  let known = STANDS.get(run)
  if (!known || known.spans !== spans || !Object.is(known.ended, run.ended)) STANDS.set(run, (known = { spans, ended: run.ended, at: new Map() }))
  const key = `${at}|${seen ?? ''}`
  let stands = known.at.get(key)
  if (stands === undefined) {
    stands = false
    if (spans > 0) {
      const reading: Reading = { run, graph, reader: readRun(run, graph), end: Number.isFinite(run.ended) ? run.ended : 0 }
      const before = seen === null || seen === at || graph.stations.get(seen)?.role === 'wait' ? [] : placesServedBy(run, graph, seen)
      const grew = ownLineGrew(reading, at, seen) > 0 || before.some((place) => lineGrew(reading, place) > 0)
      stands = !grew && (lineStands(reading, at, seen) || before.some((place) => lineStands(reading, place, null)))
    }
    known.at.set(key, stands)
  }
  return stands
}

/** The numbers of a kind as a sentence (the second sentence of the rows of T6.1); `who`: the shape's name in place of "it". */
function kindSentence(c: Constraint, run: FactoryRun, graph: FactoryGraph, who: string | null): string {
  if (c.at === null || c.kind === null) return ''
  const row = run.stations[c.at]
  const share = row?.busy ?? 0
  const busy = formatShare(share)
  switch (c.kind) {
    case 'hours':
      return `Its hours first: ${formatShare(c.closedShare)} of the waiting for ${who ?? 'it'} fell outside them.`
    case 'onPurpose':
      return `A rule, not a shortage: ${who ?? 'it'} keeps each piece of work ${formatSpan(keepsFor(run, graph, c.at))} on purpose.`
    case 'keepsPlace': {
      const asked = keptPlaces(run, graph).get(c.at)?.asked ?? null
      const asks = asked === null ? 'while it asks' : `while it asks ${placeWords(run, graph, asked)}`
      return `${who ?? 'It'} keeps its place ${asks}: for ${formatShare(keptShare(run, graph, c.at))} of its busy time it only waits for an answer.`
    }
    case 'tooFew': {
      // The figure said is the figure the kind was read from. The kind is "too few at once" where the shape was
      // busy over `THRESHOLDS.busy` of the time it was open, counted from the moment work first reached it
      // (`busySince`). Where the whole run's figure is over that, it is the reading itself and is said; where it
      // is not, the kind was read from the time since work reached the shape, and the sentence says so, with
      // the bar that reading is over: "busy 83% of the time" would contradict "too few at once". Where it is not
      // over the bar by that reading either, step (b) moved on to the shape by the time since a line first stood
      // in front of it, and that is what is said.
      const how = share > THRESHOLDS.busy ? `busy ${busy} of the time` : `busy over ${formatShare(THRESHOLDS.busy)} of the time since work first ${sinceReached(run, graph, c.at) ? 'reached it' : 'stood in line for it'}`
      // A line is said of a bottleneck alone: where the run keeps up, no line grows to its end. A sentence says
      // what is so: where one or more wait in the last quarter and the line was longer
      // before, it "stands to the end of the run"; it "still grows" where the last quarter is its longest.
      if (c.limits !== 'done') return `${who ?? 'It'} is ${how}.`
      return `${who ?? 'It'} is ${how} and its line ${lineOnlyStands(run, graph, c.at, c.seenAt) ? 'stands to the end of the run' : 'still grows'}.`
    }
    case 'burst': {
      // A burst is busy `THRESHOLDS.busy` of the time or under: a figure that rounds up to the bar is said as under it.
      const under = share < THRESHOLDS.busy && busy === formatShare(THRESHOLDS.busy) ? `just under ${busy}` : busy
      return `${formatCount(Math.max(row?.longestLine ?? 0, c.seenAt === null ? 0 : (run.stations[c.seenAt]?.longestLine ?? 0)))} stood in line ${who === null ? 'there' : `at ${who}`} at once, though it is busy ${under} of the time.`
    }
    case 'budget': {
      // A budget is named by the zone its shape stands in, as the record's own marks name it; else by the shape.
      const zone = graph.stations.get(c.at)?.zone ?? null
      return `A rule fails the work, it does not hold it: the budget of ${placeWords(run, graph, zone ?? c.at)}.`
    }
    case 'laps':
      return `A rule fails the work, it does not hold it: the cap on laps at ${placeWords(run, graph, c.at)}.`
    case 'limit':
      return `A rule fails the work, it does not hold it: the limit on the line at ${placeWords(run, graph, c.at)}.`
    case 'noWayOn':
      return `Nothing holds the work, it fails: what fails at ${placeWords(run, graph, c.at)} has no way on.`
    case 'never': {
      const seen = c.seenAt ?? c.at
      const stuck = stuckAt(run, seen)
      const name = placeWords(run, graph, seen)
      const where = stuckWords(stuck.reason, name, stuck.count)
      const held = seen === c.at && who === null ? where.replace(` at ${name}`, ' there') : where
      return `${countOf(stuck.count, 'piece of work is', 'pieces of work are')} ${held}.`
    }
  }
}

/** A wait of the run that keeps up, in brackets: "(held on purpose, 28 h of 2.2 days)", "(its hours, 24 h, seen in Inbox)". */
function waitWords(run: FactoryRun, graph: FactoryGraph, kind: ConstraintKind, share: number, seen: StationId | null, whole: boolean): string {
  const typical = run.totals.leadTime?.typical ?? null
  const words = KIND_WORDS[kind]
  const time = typical === null ? formatShare(share) : whole ? `${formatSpan(share * typical)} of ${formatSpan(typical)}` : formatSpan(share * typical)
  return `(${words}, ${time}${seen === null ? '' : `, seen in ${placeWords(run, graph, seen)}`})`
}

/** True when a shape, or the shape it stands inside, is reached from another along the hand-offs that carry work toward done. */
function liesFurtherOn(graph: FactoryGraph, from: StationId, to: StationId): boolean {
  const goals = new Set<StationId>()
  for (let id: StationId | null = to, depth = 0; id !== null && depth < 8; depth++) {
    goals.add(id)
    id = graph.stations.get(id)?.parent ?? null
  }
  const been = new Set<StationId>([from])
  let front: StationId[] = [from]
  for (let hop = 0; hop < HOPS && front.length > 0; hop++) {
    const next: StationId[] = []
    for (const here of front) {
      for (const id of waysOn(graph, here).links) {
        const on = graph.links.get(id)?.to
        if (on === undefined || been.has(on)) continue
        if (goals.has(on)) return true
        been.add(on)
        next.push(on)
      }
    }
    front = next
  }
  return false
}

/**
 * True where the rule moved on, toward done (row 5 b of T4.1): the line that is seen is longest at the second
 * line, not at the bottleneck, and the bottleneck lies further on from it along the hand-offs. A second line
 * that stands AFTER the bottleneck is no such case: the bottleneck is then said plainly, and the finding
 * `secondLine` names the other.
 */
function setFurtherOn(c: Constraint, run: FactoryRun, graph: FactoryGraph): boolean {
  if (c.none !== null || c.at === null || c.second === null) return false
  const own = Math.max(run.stations[c.at]?.longestLine ?? 0, c.seenAt === null ? 0 : (run.stations[c.seenAt]?.longestLine ?? 0))
  return (run.stations[c.second]?.longestLine ?? 0) > own && liesFurtherOn(graph, c.second, c.at)
}

/**
 * The card's sentence about the bottleneck (T6.1). `shown`: what the trials have shown (`shownBy` of the view's
 * pure half makes it): the rule holds; or both gained, and at which other shape. An empty text where the rule
 * names none and says nothing of why (row 7 of T4.1).
 */
export function sayConstraint(c: Constraint, run: FactoryRun, graph: FactoryGraph, shown?: { rule?: boolean; both?: StationId }): string {
  if (c.none === 'lead') return 'One piece of work shows what holds it, not what holds the factory back.'
  if (c.none === 'nothing') return 'The scenario sets the limit, not the factory.'
  if (c.none === 'unknown') return ''
  if (c.none === 'keepsUp') {
    const first = 'No bottleneck: it finishes what arrives.'
    if (c.at === null || c.kind === null) return 'No bottleneck: it finishes what arrives, and no wait is a tenth of the lead time. What arrives sets the pace.'
    const name = placeWords(run, graph, c.at)
    if (c.also !== null) {
      const beside = lostTo(run, graph).get(c.also.at)?.seen ?? null
      return `${first} Two waits of about one size set how long work takes: ${name} ${waitWords(run, graph, c.kind, c.share, c.seenAt, true)} and ${placeWords(run, graph, c.also.at)} ${waitWords(run, graph, c.also.kind, c.also.share, beside, false)}.`
    }
    return `${first} What arrives sets the pace. Most of the waiting is for ${name}: ${KIND_WORDS[c.kind]}.`
  }
  if (c.at === null || c.kind === null) return ''
  const name = placeWords(run, graph, c.at)
  if (shown?.both !== undefined && shown.both !== c.at) return `Two ways through this drawing, each with its own: ${listWords([name, placeWords(run, graph, shown.both)])}.`
  if (FAILS.has(c.kind)) return kindSentence(c, run, graph, null)
  if (c.kind === 'never') return `The bottleneck is ${name}: ${lowerFirst(kindSentence(c, run, graph, null))}`
  if (setFurtherOn(c, run, graph) && c.second !== null) {
    return `The line is longest at ${placeWords(run, graph, c.second)}, where work waits to be started. What gets done is set further on, at ${name}: ${kindFirst(c.kind)}.`
  }
  // Where its line stands in a waiting place: who takes what waits there.
  const seen = c.seenAt !== null && graph.stations.get(c.seenAt)?.role === 'wait' ? ` ${name} takes what waits in ${placeWords(run, graph, c.seenAt)}.` : ''
  switch (c.kind) {
    case 'hours':
      if (shown?.rule === true) return `The bottleneck is ${name}. A rule, not a shortage: ${formatShare(c.closedShare)} of the waiting for it fell outside its hours.${seen}`
      return `The bottleneck is ${name}. ${kindSentence(c, run, graph, null)}${seen}`
    case 'tooFew':
      return `The bottleneck is ${name}: too few at once. ${kindSentence(c, run, graph, null)}${seen}`
    case 'burst':
      return `The bottleneck is ${name}: a burst. ${kindSentence(c, run, graph, null)}${seen}`
    default:
      return `The bottleneck is ${name}. ${kindSentence(c, run, graph, null)}${seen}`
  }
}

/** A sentence that goes on after a colon: its first letter small. */
function lowerFirst(text: string): string {
  return /^\d/.test(text) ? text : `${text.charAt(0).toLowerCase()}${text.slice(1)}`
}

/**
 * The kind alone (T6.1): the second sentence of the card's rows. 'named', with the shape's name in place of
 * "it", for a thing to try's why; 'short', for the plate. An empty text where no shape is named.
 */
export function sayKind(c: Constraint, run: FactoryRun, graph: FactoryGraph, form?: 'named' | 'short'): string {
  if (c.at === null || c.kind === null) return ''
  if (form === 'short') return shortKind(c.kind, c.limits === 'done')
  return kindSentence(c, run, graph, form === 'named' ? placeWords(run, graph, c.at) : null)
}

/**
 * "What gets done is set at Reviewers." (T4.4): the line above Simulate's first thing to try, where a bottleneck
 * limits what gets done in a run that falls behind (row 5 of T4.1). An empty text where none is named, and where
 * a rule fails the work or the run stalled: nothing is set there, and Simulate answers as built.
 */
export function sayFurtherOn(c: Constraint, graph: FactoryGraph): string {
  if (c.none !== null || c.at === null || c.kind === null || FAILS.has(c.kind) || c.kind === 'never') return ''
  return `What gets done is set at ${placeWords(null, graph, c.at)}.`
}

/**
 * The last line of a card in a load with a bottleneck named (T2.6, T6.3): at the bottleneck (`key`: the view's
 * chord, as the registry prints it), at another shape that holds work up, and there once a trial of that shape is
 * in the trail. Null where none is named.
 */
export function sayPace(c: Constraint, at: StationId, graph: FactoryGraph, opts: { key: string | null; tried?: { done: number; was: number } }): string | null {
  if (c.none !== null || c.at === null) return null
  if (at === c.at) return opts.key === null ? 'It sets the pace of this run. Bottleneck has what to try.' : `It sets the pace of this run. Bottleneck has what to try: ${opts.key}.`
  if (opts.tried) return `Tried: one more at once here gets ${formatCount(opts.tried.done)} done, was ${formatCount(opts.tried.was)}.`
  return `${placeWords(null, graph, c.at)} sets the pace of this run: more here is not the first thing to try.`
}

/* ------------------------------------------------------- what this cannot say */

/**
 * What these numbers cannot tell you (T6.4): the tab's foot and the last line of the agent's text; only those that hold of
 * this run and this drawing, in the chapter's order.
 *
 * The first sentence of T6.4, how many shapes run on usual numbers, is not said here: a record and a graph do
 * not tell a number somebody set from the one its concept gives (a shape with no concept, a source the drawing
 * itself makes, a number set to its usual value), and the product has one writer for that count, Simulate's
 * `numbersNobodySet(doc, graph)`, which reads the document. Whoever shows this list with the document in hand
 * puts that sentence first.
 */
export function cannotSay(run: FactoryRun, graph: FactoryGraph): string[] {
  const out: string[] = []
  const taking = [...graph.stations.values()].filter((station) => station.role !== 'none')
  if (taking.length === 0) return out

  // One luck: where a time varies, a visit can end more than one way, or something crashes or goes wrong unseen.
  const chance = taking.some((station) => station.varies > 0 || Object.keys(station.outcomes).length > 1 || station.fails > 0 || station.flaws > 0)
  if (chance && run.source !== 'recorded') out.push('One run. Different chances change this: run it again.')

  // A working day, where somebody keeps office hours: no night is in it.
  const office = taking.some((station) => station.hours === 'office')
  if (office && run.ended >= 4 * HOUR && run.ended <= 12 * HOUR) {
    out.push('This run lasts a working day: a line that forms overnight cannot show. Change "Runs for" under Load in Simulate.')
  }

  if (taking.some((station) => station.by === 'person' && !(station.costPerHour > 0))) {
    out.push('Work has no price here: what gets done is counted in pieces, and people cost nothing unless Costs an hour is set.')
  }

  if (taking.some((station) => station.workers > 0 || station.holds > 0)) {
    out.push('Every line is first come, first served, and a full line turns work away: nothing here waits because the next place is full.')
  }

  // Two ways through: a shape that hands work on, forward, to two shapes or more, one of them only.
  const forks = taking.some((station) => {
    const ways = waysOn(graph, station.id)
    return station.sends !== 'all' && ways.of === station.id && new Set(ways.links.map((id) => graph.links.get(id)?.to)).size > 1
  })
  if (forks) out.push('Where work goes two ways through the drawing, each way may have a bottleneck of its own: one is named here until a trial shows both.')

  if (run.detail === 'light') out.push('Worked out without each call: an ask that keeps its place cannot be seen here.')
  return out
}
