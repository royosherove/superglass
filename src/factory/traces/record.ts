import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { callKind } from '../../model/factory'
import type { ArchDocument, FactoryRun, LinkId, RunItem, RunMark, RunSpan, RunTotals, Scenario, Seconds, StationId, WorkKindId } from '../../model/types'
import { FACTORY_LIMITS, LIMITS, RECORDED_LIMITS, RUN_FORMAT } from '../../model/validate'
import { ENGINE_VERSION, stationsOf, totalsOf } from '../engine'
import type { FactoryGraph } from '../engine'
import { limitsOf } from './limits'
import { cutTo, hashText, oneLine, refitName } from './names'
import type { Left, NoConnector, Placing, PlacingRow, ReadSpan, RecordOptions, RecordedFacts, Refusal, TraceFile, TraceListed, TraceReading, TraceReport } from './types'
import { refuse, sayFile } from './words'

/**
 * The record: a placed trace becomes a run like any other (`FactoryRun` with `source: 'recorded'`), with no field
 * of a simulated run changed (docs/traces.md). One trace is one piece of work.
 *
 *  - A span with no shape is not in the record: its tokens and cost go to the nearest placed span over it.
 *  - A span on the same shape as the nearest placed span over it is part of that visit.
 *  - A stop is a placed span with no placed span over it: the stops of a trace, in order of start, are the work
 *    spans of ONE item, with a move between two of them where a connector is drawn.
 *  - A call is a placed span whose nearest placed span over it stands on ANOTHER shape: an item of its own, as
 *    the engine writes one, with a move out and a move back where a connector is drawn.
 *  - Never made: a wait, a hold, `via`, `by`, `step`, `flawed`, the fates 'dropped' and 'merged'. A trace says
 *    when something began and ended, not what work waited for: a gap is nothing on the bar.
 *
 * Nothing here recurses over what a file controls: a chain of parents of any length is walked in loops.
 */

/** What a failed span says when the trace has no words for it. */
const NO_WORDS = 'Failed: the trace has no words for it.'

const micro = (seconds: number): Seconds => Math.round(seconds * 1e6) / 1e6

/** A span of the record before it has its id: `seq` keeps the spans of one item in the order they were made. */
interface Draft {
  item: number
  case: number
  kind: 'move' | 'work'
  at: StationId | LinkId
  start: Seconds
  end: Seconds
  seq: number
  back?: true
  outcome?: string
  lap?: number
  tokens?: number
  cost?: number
  /** For a work span: the span of the file whose visit it is. */
  of?: number
}

const EMPTY_TOTALS: RunTotals = {
  started: 0,
  done: 0,
  failed: 0,
  dropped: 0,
  open: 0,
  leadTime: null,
  time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
  escaped: 0,
  cost: 0,
  tokens: 0,
  costPerDone: null,
  peopleTime: 0,
  touches: 0,
  laps: 0,
  bottleneck: null,
}

/**
 * The connectors of a drawing by their two ends: a call's and a hand-off's, the first of each in the drawing's
 * order. `idle`: the pairs of shapes between which a connector is drawn that carries no work (it says that one
 * uses the other, or that they belong together), whichever way it points: nothing moves along it, and such a pair
 * is listed as one whose connector carries no work, never as one with no connector.
 */
function waysOf(graph: FactoryGraph): { ways: Map<string, { call?: LinkId; flow?: LinkId }>; idle: Set<string> } {
  const ways = new Map<string, { call?: LinkId; flow?: LinkId }>()
  const idle = new Set<string>()
  for (const [id, link] of graph.links) {
    if (link.role !== 'call' && link.role !== 'flow') {
      idle.add(`${link.from}\n${link.to}`)
      idle.add(`${link.to}\n${link.from}`)
      continue
    }
    const key = `${link.from}\n${link.to}`
    let way = ways.get(key)
    if (!way) ways.set(key, (way = {}))
    way[link.role] ??= id
  }
  return { ways, idle }
}

/** The instant `seconds` after an ISO moment, as ISO text in UTC. */
function instantAfter(iso: string, seconds: Seconds): string {
  const at = Date.parse(iso)
  return Number.isFinite(at) ? new Date(at + Math.round(seconds * 1000)).toISOString() : iso
}

/** An instant as a record keeps one: what `Date.toISOString` writes, with a year of four digits. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/

/**
 * The facts as the record carries them (`FactoryRun.recorded`): a copy of the report's own, within the limits of
 * a saved record (`RECORDED_LIMITS`), so that what `recordOf` makes is always a record the validator opens again.
 *
 * What is over a limit is left out and counted. A table of more names than a record lists (a name that a rule
 * places always has its row, and 2,000 more may ask) keeps the names that have a shape or the person's word
 * first, then the names that ask, in the table's order; the rest of the names with no shape go into the one row
 * with no shape, the last, and `cut.names` counts the names in that row, as it does when a file is read: "N
 * names past the limit are one row with no shape" is true of every name it counts. A name WITH a shape that
 * still finds no room (more than 1,999 of them) is never put into that row: it is left out of the table, and its
 * spans are the record's spans less those of its rows, which the report made again says (`reportOf`, 'noRow').
 * A text is within its limit as the reader keeps it; one that is not is cut. An instant that is not one is null.
 */
export function savedFacts(facts: RecordedFacts): RecordedFacts {
  const rowOf = (row: RecordedFacts['names'][number]): RecordedFacts['names'][number] => {
    const copy: RecordedFacts['names'][number] = { what: row.what, name: refitName(row.name, RECORDED_LIMITS.name), spans: row.spans, shape: row.shape, how: row.how }
    if (row.why !== undefined) copy.why = cutTo(row.why, RECORDED_LIMITS.why)
    return copy
  }
  let names: RecordedFacts['names']
  let cutNames = facts.cut.names
  if (facts.names.length <= RECORDED_LIMITS.names) names = facts.names.map(rowOf)
  else {
    // The one row with no shape is there where names were past the limit of the table, and is its last.
    const hasRest = facts.cut.names > 0
    const own = hasRest ? facts.names.slice(0, -1) : facts.names
    const rest = hasRest ? rowOf(facts.names[facts.names.length - 1]) : rowOf({ what: 'step', name: '', spans: 0, shape: null, how: 'none' })
    const room = RECORDED_LIMITS.names - 1
    const keep = new Uint8Array(own.length)
    let kept = 0
    const settled = (row: RecordedFacts['names'][number]): boolean => row.shape !== null || row.how === 'you'
    for (let i = 0; i < own.length && kept < room; i++) {
      if (!settled(own[i])) continue
      keep[i] = 1
      kept++
    }
    for (let i = 0; i < own.length && kept < room; i++) {
      if (keep[i]) continue
      keep[i] = 1
      kept++
    }
    names = []
    for (let i = 0; i < own.length; i++) {
      if (keep[i]) names.push(rowOf(own[i]))
      else if (own[i].shape === null) {
        // A name with no shape and no row of its own: one more in the row with no shape.
        cutNames++
        rest.spans += own[i].spans
      }
      // A name with a shape that found no room is in no row: it is not a name with no shape.
    }
    // The one row with no shape: where it was there, or names that ask went into it now.
    if (hasRest || rest.spans > 0) names.push(rest)
  }
  const saved: RecordedFacts = {
    startedAt: facts.startedAt !== null && INSTANT.test(facts.startedAt) && Number.isFinite(Date.parse(facts.startedAt)) ? facts.startedAt : null,
    from: facts.from,
    file: refitName(facts.file, RECORDED_LIMITS.name),
    traces: facts.traces,
    spans: facts.spans,
    placed: facts.placed,
    shapes: facts.shapes,
    tokens: { in: facts.tokens.in, out: facts.tokens.out, other: facts.tokens.other },
    names,
    noConnector: facts.noConnector.slice(0, RECORDED_LIMITS.pairs).map((pair) => ({ from: pair.from, to: pair.to, times: pair.times, as: pair.as, drawn: pair.drawn })),
    unknown: [...facts.unknown],
    cut: { spans: facts.cut.spans, names: cutNames, deep: facts.cut.deep },
  }
  if (facts.madeUp) saved.madeUp = true
  return saved
}

/** The record of a placed trace, with the report of everything the record has no field for; or why none was made. */
export function recordOf(file: TraceFile, placing: Placing, graph: FactoryGraph, doc: ArchDocument, opts?: RecordOptions): TraceReading | Refusal {
  const limits = limitsOf(opts?.limits)
  const all = file.spans
  const n = all.length
  const only = opts?.only === undefined ? null : opts.only.toLowerCase()
  const fits = placing.of.length === n
  const takesPart = (id: StationId | null): id is StationId => id !== null && (graph.stations.get(id)?.role ?? 'none') !== 'none'

  // Which spans this record is of, and the shape of each: its row's, where the drawing still has it.
  const rowShape = placing.rows.map((row) => (takesPart(row.shape) ? row.shape : null))
  const inRecord = new Uint8Array(n)
  const shape: Array<StationId | null> = new Array(n).fill(null)
  let included = 0
  let orphans = 0
  let open = 0
  for (let i = 0; i < n; i++) {
    if (only !== null && all[i].trace !== only) continue
    inRecord[i] = 1
    included++
    if (all[i].orphan) orphans++
    if (all[i].end === null) open++
    if (fits) shape[i] = rowShape[placing.of[i]] ?? null
  }
  if (only !== null && included === 0) return refuse('noSuchTrace', limits)

  // The spans in an order in which every span comes after the one over it: by how deep they lie, in loops.
  const depth = new Int32Array(n).fill(-1)
  const path: number[] = []
  let deepest = 0
  for (let i = 0; i < n; i++) {
    if (depth[i] !== -1) continue
    let at = i
    while (at !== -1 && depth[at] === -1) {
      depth[at] = -2
      path.push(at)
      at = all[at].parent
    }
    // A ring cannot be here (the reader cuts them); were one handed in, it is entered where it was met.
    let d = at === -1 || depth[at] < 0 ? -1 : depth[at]
    while (path.length > 0) {
      depth[path.pop() as number] = ++d
      if (d > deepest) deepest = d
    }
  }
  const firstAt = new Int32Array(deepest + 2)
  for (let i = 0; i < n; i++) firstAt[depth[i] + 1]++
  for (let d = 0; d <= deepest; d++) firstAt[d + 1] += firstAt[d]
  const order = new Int32Array(n)
  for (let i = 0; i < n; i++) order[firstAt[depth[i]]++] = i

  // Tokens once: a span's tokens count only where no span under it in the file carries any. The same for cost.
  const carries = (span: ReadSpan): boolean => span.in !== null || span.out !== null || span.total !== null
  const tokensBelow = new Uint8Array(n)
  const costBelow = new Uint8Array(n)
  for (let k = n - 1; k >= 0; k--) {
    const i = order[k]
    const parent = all[i].parent
    if (parent === -1 || !inRecord[i]) continue
    if (carries(all[i]) || tokensBelow[i]) tokensBelow[parent] = 1
    if (all[i].cost !== null || costBelow[i]) costBelow[parent] = 1
  }

  // The nearest placed span over each span, and the stops: placed spans with none.
  const up = new Int32Array(n).fill(-1)
  for (let k = 0; k < n; k++) {
    const i = order[k]
    const parent = all[i].parent
    if (!inRecord[i] || parent === -1) continue
    up[i] = shape[parent] !== null ? parent : up[parent]
  }
  const byStart = (a: number, b: number): number => all[a].start - all[b].start || (all[a].id < all[b].id ? -1 : all[a].id > all[b].id ? 1 : a - b)
  const stopsOf = new Map<string, number[]>()
  const traceIds: string[] = []
  for (let i = 0; i < n; i++) {
    if (!inRecord[i]) continue
    let stops = stopsOf.get(all[i].trace)
    if (!stops) {
      stopsOf.set(all[i].trace, (stops = []))
      traceIds.push(all[i].trace)
    }
    if (shape[i] !== null && up[i] === -1) stops.push(i)
  }

  /** The span that owns the visit a span's numbers go to. -1: it is not in the record. */
  const near = new Int32Array(n).fill(-1)
  /** 1: the span owns a visit, a work span of its own. */
  const owner = new Uint8Array(n)
  /** How many calls lie from the piece of work down to this visit: 0 for a stop of the main line. */
  const level = new Int32Array(n)
  /** For a call: the span whose visit made it. */
  const caller = new Int32Array(n).fill(-1)
  /** 1: a call with no way drawn: a stop that began while the stop before it was open. */
  const bare = new Uint8Array(n)
  const mainOf = new Map<string, number[]>()
  let under = 0
  let beside = 0
  let deep = 0
  let noWork = 0
  for (const [trace, stops] of stopsOf) {
    if (stops.length === 0) {
      noWork++
      continue
    }
    stops.sort(byStart)
    const main: number[] = []
    let last = -1
    for (const stop of stops) {
      const before = last === -1 ? null : all[last]
      if (before === null || (before.end !== null && all[stop].start >= before.end)) {
        // The next stop of the piece of work.
        main.push(stop)
        last = stop
        owner[stop] = 1
        near[stop] = stop
        continue
      }
      // It began while the stop before it was open: it is shown under that stop, and that is said. Its parent
      // is not in the file, or no span over it has a shape (two that ran side by side under a span with none).
      if (all[stop].orphan) under++
      else beside++
      if (shape[stop] === shape[last]) near[stop] = last
      else {
        owner[stop] = 1
        near[stop] = stop
        level[stop] = 1
        caller[stop] = last
        bare[stop] = 1
      }
    }
    mainOf.set(trace, main)
  }
  for (let k = 0; k < n; k++) {
    const i = order[k]
    if (!inRecord[i] || (shape[i] !== null && up[i] === -1)) continue
    const parent = all[i].parent
    const above = parent === -1 ? -1 : near[parent]
    if (shape[i] === null || above === -1) {
      // No shape: its numbers go to the nearest placed span over it, where there is one.
      near[i] = above
    } else if (shape[i] === shape[up[i]]) {
      // On the same shape as the nearest placed span over it: part of that visit. (Its OWN nearest placed
      // span, not the visit that one was added to: under a call too deep to be shown the two differ.)
      near[i] = above
    } else if (level[above] + 1 > limits.shown) {
      // A call under more calls than are shown is added to the call above it, counted.
      near[i] = above
      deep++
    } else {
      owner[i] = 1
      near[i] = i
      level[i] = level[above] + 1
      caller[i] = above
    }
  }

  // The pieces of work, by their first start; a trace of which nothing is placed is none.
  const works = [...mainOf.entries()].sort((a, b) => all[a[1][0]].start - all[b[1][0]].start || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  // The record's 0: the file's own; for one trace alone, the first start of a span that is IN the record (one
  // that owns a visit). A span that is part of a visit and began before it has no span of its own: it sets no 0.
  let offset = 0
  if (only !== null) {
    offset = Infinity
    for (let i = 0; i < n; i++) if (inRecord[i] && owner[i] && all[i].start < offset) offset = all[i].start
    if (!Number.isFinite(offset)) offset = 0
  }
  const at = (seconds: Seconds): Seconds => micro(seconds - offset)

  // What each visit carries, and the three sums of tokens: in, out, and counts that came as a total alone.
  const tokensAt = new Float64Array(n)
  const costAt = new Float64Array(n)
  const hasTokens = new Uint8Array(n)
  const hasCost = new Uint8Array(n)
  const tokens = { in: 0, out: 0, other: 0 }
  /** What spans with no shape say, with no placed span over them to carry it: never in the record, and said. */
  let lostTokens = 0
  let lostCost = 0
  const saidSo = { tokens: false, cost: false }
  let ended = 0
  let placed = 0
  let added = 0
  const shapes = new Set<StationId>()
  for (let i = 0; i < n; i++) {
    if (!inRecord[i]) continue
    const span = all[i]
    if (shape[i] !== null) {
      placed++
      if (span.added) added++
      shapes.add(shape[i] as StationId)
      ended = Math.max(ended, at(span.start), span.end === null ? 0 : at(span.end))
    }
    const visit = near[i]
    if (carries(span) && !tokensBelow[i]) {
      saidSo.tokens = true
      const count = (span.in ?? 0) + (span.out ?? 0) + (span.total ?? 0)
      if (visit === -1) lostTokens += count
      else {
        tokensAt[visit] += count
        hasTokens[visit] = 1
        tokens.in += span.in ?? 0
        tokens.out += span.out ?? 0
        tokens.other += span.total ?? 0
      }
    }
    if (span.cost !== null && !costBelow[i]) {
      saidSo.cost = true
      if (visit === -1) lostCost += span.cost
      else {
        costAt[visit] += span.cost
        hasCost[visit] = 1
      }
    }
  }

  // The rows of the table as they are of this record, and what the file was cut by.
  const rows = rowsOf(placing, fits, inRecord, only !== null, rowShape)
  const more = rows.find((row) => row.more !== undefined)?.more ?? 0
  const cutSpans = file.left.find((one) => one.what === 'limit')?.count ?? 0

  // The runs the file holds.
  const listed = new Map<string, { spans: number; first: number; last: number; open: boolean }>()
  for (let i = 0; i < n; i++) {
    if (!inRecord[i]) continue
    const span = all[i]
    const one = listed.get(span.trace)
    if (!one) listed.set(span.trace, { spans: 1, first: span.start, last: span.end ?? span.start, open: span.end === null })
    else {
      one.spans++
      one.first = Math.min(one.first, span.start)
      one.last = Math.max(one.last, span.end ?? span.start)
      if (span.end === null) one.open = true
    }
  }

  const pairs = new Map<string, NoConnector>()
  // The pairs that are listed: never more than a record lists, so that the report and the record list the same
  // and what is past the limit is said once (`left`).
  const pairsListed = Math.min(limits.pairs, RECORDED_LIMITS.pairs)
  const { ways, idle } = waysOf(graph)
  const facts = (noConnector: NoConnector[], known: { tokens: boolean; cost: boolean }): RecordedFacts => {
    const recorded: RecordedFacts = {
      startedAt: instantAfter(file.startedAt, offset),
      from: file.from,
      file: file.name,
      traces: listed.size,
      spans: included,
      placed,
      shapes: shapes.size,
      tokens,
      names: rows.map((row) => {
        const name: RecordedFacts['names'][number] = { what: row.what, name: row.name, spans: row.spans, shape: row.shape, how: row.how }
        if (row.why !== undefined) name.why = row.why
        return name
      }),
      noConnector,
      unknown: [...(known.cost ? [] : ['cost' as const]), ...(known.tokens ? [] : ['tokens' as const])],
      cut: { spans: cutSpans, names: more, deep },
    }
    if (file.madeUp) recorded.madeUp = true
    return recorded
  }
  const leftOf = (pairsCut: number): Left[] => {
    const left: Left[] = []
    for (const one of file.left) {
      if (only === null) left.push(one.what === 'parent' ? { ...one, under } : { ...one })
      // Of one run alone: what is counted span by span is counted for its spans.
      else if (one.what === 'parent') {
        if (orphans > 0) left.push({ what: 'parent', count: orphans, under })
      } else if (one.what === 'noEnd') {
        if (open > 0) left.push({ what: 'noEnd', count: open })
      } else left.push({ ...one })
    }
    if (beside > 0) left.push({ what: 'under', count: beside })
    if (lostTokens > 0) left.push({ what: 'tokensNoShape', count: lostTokens })
    if (lostCost > 0) left.push({ what: 'costNoShape', count: lostCost })
    if (deep > 0) left.push({ what: 'deep', count: deep, limit: limits.shown })
    if (more > 0) left.push({ what: 'names', count: more, limit: limits.names })
    if (pairsCut > 0) left.push({ what: 'pairs', count: pairsCut, limit: pairsListed })
    if (noWork > 0) left.push({ what: 'noWork', count: noWork })
    return left
  }
  // The runs of the file in the order they began (ties by the trace's id), however the file lists them.
  const begins = (id: string): number => (listed.get(id) as { first: number }).first
  traceIds.sort((a, b) => begins(a) - begins(b) || (a < b ? -1 : a > b ? 1 : 0))
  const tracesOf = (caseOf: ReadonlyMap<string, number>): TraceListed[] =>
    traceIds.slice(0, limits.traces).map((id) => {
      const one = listed.get(id) as { spans: number; first: number; last: number; open: boolean }
      const main = mainOf.get(id)
      return { id, name: main ? all[main[0]].name : '', start: Math.max(0, at(one.first)), length: one.open ? null : micro(one.last - one.first), spans: one.spans, item: caseOf.get(id) ?? null }
    })

  // How long the file's own spans go on, placed or not.
  let firstStart = Infinity
  let lastEnd = 0
  for (const one of listed.values()) {
    firstStart = Math.min(firstStart, one.first)
    lastEnd = Math.max(lastEnd, one.last)
  }
  const length = Number.isFinite(firstStart) ? micro(lastEnd - firstStart) : 0

  if (works.length === 0) {
    // Nothing of the file is placed: no record, and the table with its counts so that the door can ask.
    const report: TraceReport = {
      recorded: facts([], saidSo),
      rows,
      said: {},
      left: leftOf(0),
      traces: tracesOf(new Map()),
      ended: 0,
      cost: 0,
      length,
      added: 0,
    }
    return refuse('nothingPlaced', limits, report)
  }

  // What a call into a shape carries: `callKind` of the shape called, but never `trace`. Observe gives a call
  // that carries a trace no row and hands its spans to its caller: a real span placed there would be shown nowhere.
  const flat = flattenToRoot(doc)
  const diagrams = subDiagramsOf(flat)
  const kinds = new Map<StationId, WorkKindId>()
  const callKindOf = (id: StationId): WorkKindId => {
    let kind = kinds.get(id)
    if (kind === undefined) {
      const station = graph.stations.get(id)
      const content = station ? (station.diagram === null ? flat : diagrams[station.diagram]) : undefined
      const node = station && content ? content.nodes[station.nodeId] : undefined
      kind = node && content ? callKind(content, node) : 'tool-call'
      if (kind === 'trace') kind = 'tool-call'
      kinds.set(id, kind)
    }
    return kind
  }
  /** Whether a shape lies inside another: in its diagram, or deeper. */
  const inside = (inner: StationId, outer: StationId): boolean => {
    let parent = graph.stations.get(inner)?.parent ?? null
    for (let hops = 0; parent !== null && hops < 64; hops++) {
      if (parent === outer) return true
      parent = graph.stations.get(parent)?.parent ?? null
    }
    return false
  }
  const noWay = (from: StationId, to: StationId, as: NoConnector['as']): void => {
    const other = ways.has(`${to}\n${from}`)
    const key = `${from}\n${to}\n${as}`
    const pair = pairs.get(key)
    if (pair) pair.times++
    // Which case it is: a connector that carries work runs the other way; else one IS drawn between the two
    // and carries no work (nobody may say of such a pair that no connector is drawn there); else none is drawn.
    else pairs.set(key, { from, to, times: 1, as, drawn: other ? 'other-way' : idle.has(`${from}\n${to}`) ? 'no-work' : 'none' })
  }

  /** True for a span whose failure the record keeps: it stands on a shape, on a visit of the record. */
  const failedHere = (i: number): boolean => inRecord[i] === 1 && shape[i] !== null && near[i] !== -1 && all[i].failed
  /** The visits at which something failed: the visit's own span, or a span that stands on it with no visit of its own. */
  const failedAt = new Set<number>()
  for (let i = 0; i < n; i++) if (failedHere(i)) failedAt.add(near[i])

  // Items: a piece of work, then its calls by their start (ties by the span's id as text), a caller before its
  // calls: the engine's readers search a caller's calls by `born` over their order of id.
  const callsOf = new Map<number, number[]>()
  for (let i = 0; i < n; i++) {
    if (!owner[i] || caller[i] === -1) continue
    const calls = callsOf.get(caller[i])
    if (calls) calls.push(i)
    else callsOf.set(caller[i], [i])
  }
  const items: RunItem[] = []
  const drafts: Draft[] = []
  const itemOf = new Int32Array(n).fill(-1)
  const caseOf = new Map<string, number>()
  let seq = 0
  const work = (item: RunItem, span: number, lap: number): void => {
    const read = all[span]
    const draft: Draft = { item: item.id, case: item.case, kind: 'work', at: shape[span] as StationId, start: at(read.start), end: read.end === null ? ended : at(read.end), seq: seq++, lap, of: span }
    // A visit that never ended has no outcome yet.
    if (read.end !== null) draft.outcome = failedAt.has(span) ? 'failed' : 'done'
    if (hasTokens[span]) {
      draft.tokens = tokensAt[span]
      item.tokens += tokensAt[span]
    }
    if (hasCost[span]) {
      draft.cost = costAt[span]
      item.cost += costAt[span]
    }
    drafts.push(draft)
  }
  const move = (item: RunItem, link: LinkId, time: Seconds, back: boolean): void => {
    const draft: Draft = { item: item.id, case: item.case, kind: 'move', at: link, start: time, end: time, seq: seq++ }
    if (back) draft.back = true
    drafts.push(draft)
  }
  /** The span a piece of work is named by: its first, or, where that one was added to the file's own (it names no request), the first it calls that was not. */
  const namedBy = (first: number): number => {
    let at = first
    while (all[at].added === true) {
      const under = [...(callsOf.get(at) ?? [])].sort(byStart)[0]
      if (under === undefined) return first
      at = under
    }
    return at
  }
  for (const [trace, main] of works) {
    // The piece of work: its stops are the work spans of one item.
    const first = all[main[0]]
    const named = all[namedBy(main[0])]
    const open = main.some((stop) => all[stop].end === null)
    const born = at(first.start)
    const makes = graph.stations.get(shape[main[0]] as StationId)?.makes || 'request'
    const short = oneLine(first.trace.slice(-64)).slice(-8).trim()
    const room = Math.min(limits.name, LIMITS.name)
    let last = 0
    for (const stop of main) last = Math.max(last, at(all[stop].end ?? all[stop].start))
    const piece: RunItem = {
      id: items.length,
      case: items.length,
      parent: null,
      call: false,
      kinds: [[born, makes]],
      born,
      ended: open ? null : last,
      fate: open ? 'open' : first.failed ? 'failed' : 'done',
      into: null,
      outcome: !open && first.failed ? 'failed' : 'done',
      count: 1,
      label: short === '' ? refitName(named.name, room) : `${refitName(named.name, room - short.length - 1)} ${short}`,
      cost: 0,
      tokens: 0,
    }
    items.push(piece)
    caseOf.set(trace, piece.id)
    const laps = new Map<StationId, number>()
    let before = -1
    const pending: number[] = []
    for (const stop of main) {
      itemOf[stop] = piece.id
      const here = shape[stop] as StationId
      if (before !== -1 && shape[before] !== here) {
        // From one stop to the next: a move where a connector is drawn there, a hand-off's first.
        const way = ways.get(`${shape[before]}\n${here}`)
        const link = way?.flow ?? way?.call
        if (link !== undefined) move(piece, link, at(all[stop].start), false)
        else noWay(shape[before] as StationId, here, 'hand-off')
      }
      const lap = (laps.get(here) ?? 0) + 1
      laps.set(here, lap)
      work(piece, stop, lap)
      before = stop
      for (const call of callsOf.get(stop) ?? []) pending.push(call)
    }
    // Its calls, and theirs: a stack, never recursion.
    pending.sort(byStart).reverse()
    while (pending.length > 0) {
      const span = pending.pop() as number
      const read = all[span]
      const from = shape[caller[span]] as StationId
      const to = shape[span] as StationId
      const parent = items[itemOf[caller[span]]]
      const made = at(read.start)
      const item: RunItem = {
        id: items.length,
        case: piece.id,
        parent: parent.id,
        call: true,
        kinds: [[made, callKindOf(to)]],
        born: made,
        ended: read.end === null ? null : at(read.end),
        fate: read.end === null ? 'open' : read.failed ? 'failed' : 'done',
        into: null,
        outcome: read.end !== null && read.failed ? 'failed' : 'done',
        count: 1,
        cost: 0,
        tokens: 0,
      }
      items.push(item)
      itemOf[span] = item.id
      // A move out and back where a connector is drawn from the caller's shape to this one, a call's first.
      const way = bare[span] ? undefined : ways.get(`${from}\n${to}`)
      const link = way?.call ?? way?.flow
      if (link !== undefined) move(item, link, made, false)
      else if (!bare[span] && !inside(to, from)) noWay(from, to, 'call')
      work(item, span, 1)
      if (link !== undefined && read.end !== null) move(item, link, at(read.end), true)
      const calls = callsOf.get(span)
      if (calls) for (const call of [...calls].sort(byStart).reverse()) pending.push(call)
    }
  }

  // Spans by start; among spans of one start those of an earlier item first, and the spans of one item in the
  // order they were made: a move before the work it brings, the answer's move after.
  drafts.sort((a, b) => a.start - b.start || a.item - b.item || a.seq - b.seq)
  const said: Record<number, string> = {}
  const spans: RunSpan[] = drafts.map((draft, id) => {
    const span: RunSpan = { id, item: draft.item, case: draft.case, kind: draft.kind, at: draft.at, start: draft.start, end: draft.end }
    if (draft.back) span.back = true
    if (draft.outcome !== undefined) span.outcome = draft.outcome
    if (draft.lap !== undefined) span.lap = draft.lap
    if (draft.cost !== undefined) span.cost = draft.cost
    if (draft.tokens !== undefined) span.tokens = draft.tokens
    if (draft.of !== undefined) said[id] = all[draft.of].said
    return span
  })

  // A failed span leaves a mark, with its own words.
  const failures: Array<{ mark: RunMark; span: number }> = []
  for (let i = 0; i < n; i++) {
    const visit = near[i]
    if (!failedHere(i)) continue
    // Within the record: a part of a visit may have failed before the visit's own span begins.
    const time = Math.max(0, Math.min(ended, at(all[i].end ?? all[i].start)))
    failures.push({ mark: { time, kind: 'problem', at: shape[visit] as StationId, item: itemOf[visit], say: cutTo(all[i].words, FACTORY_LIMITS.text) || NO_WORDS }, span: i })
  }
  // By their moment, then their item; two of one moment and one item by when their span began, its id and their
  // words: never by the order the file lists its spans in.
  const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
  failures.sort(
    (a, b) => a.mark.time - b.mark.time || (a.mark.item ?? 0) - (b.mark.item ?? 0) || all[a.span].start - all[b.span].start || text(all[a.span].id, all[b.span].id) || text(a.mark.say, b.mark.say),
  )
  const marks: RunMark[] = failures.map((one) => one.mark)

  const noConnector = [...pairs.values()]
  // Cost and tokens are "not in the trace" where no span of it says any; what only a span with no shape says
  // is in the trace, is not in the record, and is said (`left`).
  const recorded = facts(noConnector.slice(0, pairsListed), saidSo)
  const report: TraceReport = {
    recorded,
    rows,
    said,
    left: leftOf(Math.max(0, noConnector.length - pairsListed)),
    traces: tracesOf(caseOf),
    ended,
    cost: 0,
    length,
    added,
  }

  const hash = hashText(`${file.hash}|${placing.hash}|${only ?? ''}`)
  const names: Record<string, string> = {}
  for (const [id, station] of graph.stations) names[id] = station.label
  for (const [id, link] of graph.links) names[id] = link.label
  const run: FactoryRun = {
    format: RUN_FORMAT,
    version: 1,
    id: `r_${hash}`,
    source: 'recorded',
    scenario: scenarioOf(file, recorded, report, hash, works.length),
    seed: 0,
    asDrawn: false,
    basis: graph.basis,
    engine: ENGINE_VERSION,
    part: 'load',
    names,
    ended,
    stopped: cutSpans > 0 ? 'tooBig' : 'finished',
    items,
    spans,
    marks,
    totals: EMPTY_TOTALS,
    stations: {},
    checks: [],
    // The record carries its own facts, so that a saved recorded run says of itself what this report says.
    recorded: savedFacts(recorded),
  }
  // The engine's own counting, so that a recorded run is measured as a simulated one is.
  run.totals = totalsOf(run, graph)
  run.stations = stationsOf(run, graph)
  report.cost = run.totals.cost
  return { run, report }
}

/** The rows of the table as they are of one record: all of them, or for one trace alone those that have a span of it. */
function rowsOf(placing: Placing, fits: boolean, inRecord: Uint8Array, narrowed: boolean, rowShape: ReadonlyArray<StationId | null>): PlacingRow[] {
  // A row whose shape the drawing no longer has is a row with no shape.
  const whole = placing.rows.map((row, index) => (row.shape !== null && rowShape[index] === null ? { ...row, shape: null, how: 'none' as const, guess: false } : row))
  if (!narrowed || !fits) return whole
  const counts = new Int32Array(whole.length)
  for (let i = 0; i < inRecord.length; i++) if (inRecord[i]) counts[placing.of[i]]++
  const rows: PlacingRow[] = []
  whole.forEach((row, index) => {
    if (counts[index] > 0) rows.push({ ...row, spans: counts[index] })
  })
  return rows
}

/**
 * The scenario of a recorded run: the record's own, never one of the document's, with every field written (the
 * validator calls a missing one a repair, and refuses a run whose scenario needed one). Its clock is the weekday
 * and the hour of the record's 0 IN UTC, so that one file is one record everywhere.
 */
function scenarioOf(file: TraceFile, recorded: RecordedFacts, report: Pick<TraceReport, 'recorded' | 'length' | 'left'>, hash: string, works: number): Scenario {
  const zero = new Date(recorded.startedAt ?? file.startedAt)
  const known = Number.isFinite(zero.getTime())
  return {
    id: `recorded:${hash}`,
    name: file.title,
    about: cutTo(sayFile(report), FACTORY_LIMITS.text),
    load: works === 1 ? 'one' : 'stream',
    starts: [],
    steps: [],
    changes: [],
    expects: [],
    clock: {
      // The clock's day 0 is Monday, JavaScript's is Sunday. The hour may have a fraction.
      day: known ? (zero.getUTCDay() + 6) % 7 : 0,
      hour: known ? zero.getUTCHours() + zero.getUTCMinutes() / 60 + (zero.getUTCSeconds() + zero.getUTCMilliseconds() / 1000) / 3600 : 0,
      lasts: 0,
      seed: 0,
    },
  }
}
