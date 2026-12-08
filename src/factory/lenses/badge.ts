import type { FactoryRun, LinkId, RunSpan, Seconds, StationId } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import type { CaseSummary, FactoryGraph, Link, RunReader, Station } from '../engine/types'
import type { Badge } from '../stage'
import { teamBadge } from '../teams/run/badge'
import { formatCount, formatSpan } from '../words'
import { askedAt, ASK_KINDS } from './people'
import type { AskedAs } from './people'
import { isStore, linksInto, readsOf, writesOf } from './rules'

/**
 * What a lens prints at one shape beside its ring, with a run (docs/design/ai-factory-spec.md, 2.7 and 6.1):
 * under "Memory and context" a store says what travelled its reading and writing connectors so far ("3 reads,
 * 1 write"); under "People" a place where people are asked says how many asks arrived and how long the typical
 * one took to be answered ("3 asks, answered in 2.6 days"). Nothing with no run, under any other lens, at any
 * other shape, and before the first read, write or ask.
 *
 * WHAT IS COUNTED. A read or a write is one piece of work, or one call, setting out along a connector that
 * reads or writes the store (`rules.ts`). A call is counted once, when it goes out: its answer on the way back
 * is the same call. A piece of work that is handed into a store is a write (`writesStore`), counted when it sets
 * out towards the store; handed on from it, it is the same piece of work and is not counted a second time: along
 * a hand-off out of a store only the work that entered the factory at the store is a read (the store is a
 * source, or a scenario put the work there). A relation and a use carry nothing that travels, so they are lit
 * by the lens and never counted. An ask is an arrival at the place along any connector; at a channel that is no
 * waiting place, only a call that carries an approval request or a question (a message is seen, not answered).
 * It is answered when a person has finished working on it; at a gate, when the work goes on from the gate; in a
 * channel nobody is drawn behind, when the call comes back done: the record has it as ended, and so has the
 * trace. A person's work that the budget, a crash or an unanswered call of its own ended is no answer: the trace
 * has that row as "over budget", not as approved.
 *
 * WHAT THE RECORD MUST HOLD. The counts are read from the record: a record in light detail (a run too large to
 * keep whole, the engine's R17) holds no call, so from such a record only what was handed over would be counted.
 * A reader does not say which detail its record has; whoever holds the record does, so it is the caller's to
 * pass no run for a light one.
 *
 * WHICH CONNECTORS. `lensBadge` is given a shape and a run, and the connectors that arrive at a shape are the
 * graph's to say. `readLens` remembers the graph of every shape it reads and of the run it is given, which is
 * the order the stage asks in (6.1); `lensBadgeOn` takes the graph itself.
 *
 * SPEED. The moves of a run are indexed once for each state of its record (`cases()` is worked out once for
 * a run: another list means the record has grown), so a badge costs a few searches. A record that is still
 * growing is read again only for a moment it had not reached when it was last read. Pure: no React, no store.
 */

/* ------------------------------------------------------- the graph of a shape */

const graphOfStation = new WeakMap<Station, FactoryGraph>()
const graphOfRun = new WeakMap<RunReader, FactoryGraph>()
/** The run a reader reads: the lens "Teams" counts the hand-offs between teams from the run itself. */
const recordOfRun = new WeakMap<RunReader, FactoryRun>()
const remembered = new WeakSet<FactoryGraph>()

/** Remembers which graph these shapes and this run are of, for `lensBadge`. Costs nothing the second time. */
export function remember(graph: FactoryGraph, run: RunReader | null, record: FactoryRun | null = null): void {
  if (!remembered.has(graph)) {
    remembered.add(graph)
    for (const station of graph.stations.values()) graphOfStation.set(station, graph)
  }
  if (run) graphOfRun.set(run, graph)
  if (run && record) recordOfRun.set(run, record)
}

/* ------------------------------------------------------- what travelled, when */

interface Move {
  at: Seconds
  item: number
  /** The place of the hop among the spans of its item. */
  span: number
}

interface Asks {
  /** When each ask arrived, in order. */
  asked: number[]
  /** When each answer came, in order. */
  answered: number[]
  /** The typical time to an answer over the first n answers, at n - 1. */
  typical: number[]
}

interface Travel {
  /** The list this index was made from: the reader works it out once for each state of the record. */
  cases: readonly CaseSummary[]
  /** For each connector, what set out along it and when, in order of time. An answer on its way back is not a move of its own. */
  moves: Map<LinkId, Move[]>
  /** For each connector, when work that entered the factory where the connector starts set out along it: its first hop. In order of time. */
  first: Map<LinkId, number[]>
  /** The spans of each item in order, without the units it used. */
  spans: Map<number, RunSpan[]>
  /** What each item was when it began: the kind a call carries. */
  kinds: Map<number, string>
  /** When each item that has ended did. */
  ended: Map<number, Seconds>
  /** The items that ended as done: a call that came back with its answer. */
  done: Set<number>
  /** The asks at each place, as last worked out: for the graph whose connectors they were read along. */
  asks: WeakMap<FactoryGraph, Map<StationId, Asks>>
  /** The latest moment at which anything in this index began: the record was whole before that moment when it was read. */
  covered: Seconds
}

const travels = new WeakMap<RunReader, Travel>()

/**
 * What travelled in a run, indexed for the questions up to one moment. A record grows at its end only (the
 * engine adds a span when it begins, in order of time), so what was read of it stays true of every moment before
 * the last one it had then reached: while a run is still being worked out ahead of the playhead, it is not read
 * again for a moment that was already whole.
 */
function travelOf(run: RunReader, until: Seconds): Travel {
  const known = travels.get(run)
  if (known && until < known.covered) return known
  const cases = run.cases()
  if (known && known.cases === cases) return known
  const travel: Travel = { cases, moves: new Map(), first: new Map(), spans: new Map(), kinds: new Map(), ended: new Map(), done: new Set(), asks: new WeakMap(), covered: -Infinity }
  /** The work that entered the factory (no copy of a split, no call), until its first hop. */
  const entered = new Set<number>()
  for (const one of cases) {
    const { items, spans } = run.caseOf(one.case)
    for (const item of items) {
      travel.kinds.set(item.id, item.kinds[0]?.[1] ?? '')
      if (item.ended !== null && item.fate !== 'open') travel.ended.set(item.id, item.ended)
      if (item.fate === 'done') travel.done.add(item.id)
      if (item.parent === null) entered.add(item.id)
    }
    for (const span of spans) {
      if (span.start > travel.covered) travel.covered = span.start
      // A unit in use stands beside the item's own spans, at the shape that lends it.
      if (span.via !== undefined) continue
      let own = travel.spans.get(span.item)
      if (!own) travel.spans.set(span.item, (own = []))
      own.push(span)
      if (span.kind !== 'move' || span.back) continue
      const move: Move = { at: span.start, item: span.item, span: own.length - 1 }
      const moves = travel.moves.get(span.at)
      if (moves) moves.push(move)
      else travel.moves.set(span.at, [move])
      // The first hop of work that entered the factory: it leaves the shape it began at.
      if (entered.delete(span.item)) {
        const first = travel.first.get(span.at)
        if (first) first.push(span.start)
        else travel.first.set(span.at, [span.start])
      }
    }
  }
  for (const moves of travel.moves.values()) moves.sort((a, b) => a.at - b.at)
  for (const first of travel.first.values()) first.sort((a, b) => a - b)
  travels.set(run, travel)
  return travel
}

/** How many of a sorted list are at or before a moment. */
function upTo<T>(list: readonly T[], time: Seconds, at: (entry: T) => number): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (at(list[middle]) <= time) low = middle + 1
    else high = middle
  }
  return low
}

const moveTime = (move: Move): number => move.at
const itself = (time: number): number => time

/**
 * How many pieces of work and calls had set out along these connectors of a store by a moment. Along a connector
 * that leads on from the store, only work that entered the factory there: what was handed in, or called, was
 * counted when it set out towards the store, and is the same piece of work when it goes on.
 */
function travelled(travel: Travel, store: Station, links: readonly Link[], until: Seconds): number {
  let count = 0
  for (const link of links) {
    if (link.from === store.id) {
      const first = travel.first.get(link.id)
      if (first) count += upTo(first, until, itself)
      continue
    }
    const moves = travel.moves.get(link.id)
    if (moves) count += upTo(moves, until, moveTime)
  }
  return count
}

/* ---------------------------------------------------------------------- asks */

/**
 * How a visit ends when it is not whoever works there that ended it: the budget was spent, a call the visit made
 * got no answer (it timed out, it was turned away, it gave up), the visit crashed. These are the engine's own
 * words and no person says them: a person's work that ended so answered nothing. Whatever else a person's work
 * ends as is the answer, a rejection too.
 */
const NO_ANSWER: ReadonlySet<string> = new Set(['overBudget', 'timedOut', 'turnedAway', 'gaveUp', 'crashed'])

/**
 * When an ask that arrived at a place was answered; Infinity while it is not. At a gate: when the work went on
 * from it (its next hop), or ended there. Anywhere else: when a person finished working on it, which is where
 * the last stretch of that person's visit ends (a visit is in several stretches when it crashed and started
 * again, or let go of its worker while a call of its own was out). In a channel nobody is drawn behind no
 * person's work is in the record: there the call that asked is answered when it comes back done, which is when
 * the record has it as ended. An ask that ended with no answer (it timed out, it was turned away, the budget was
 * spent before the person was through, the call failed) stays unanswered, at an inbox and in a channel.
 */
function answeredAt(travel: Travel, move: Move, as: AskedAs): number {
  const spans = travel.spans.get(move.item) ?? []
  for (let i = move.span + 1; i < spans.length; i++) {
    const span = spans[i]
    if (as === 'gate') {
      if (span.kind === 'move') return span.start
    } else if (span.kind === 'work' && span.by === 'person') {
      // The visit: what follows at the same shape in the same lap. Its last stretch of work says how it ended.
      let last = i
      let after = i + 1
      for (; after < spans.length; after++) {
        const next = spans[after]
        if (next.kind === 'move' || next.at !== span.at || next.lap !== span.lap) break
        if (next.kind === 'work') last = after
      }
      const ended = spans[last]
      // A visit that is still under way ends where the record does, for now: it is no answer yet.
      if (after === spans.length && ended.outcome === undefined && !travel.ended.has(move.item)) return Infinity
      return ended.outcome !== undefined && NO_ANSWER.has(ended.outcome) ? Infinity : ended.end
    }
  }
  if (as === 'inbox' || (as === 'channel' && !travel.done.has(move.item))) return Infinity
  return travel.ended.get(move.item) ?? Infinity
}

function asksAt(travel: Travel, graph: FactoryGraph, place: Station, as: AskedAs): Asks {
  let ofGraph = travel.asks.get(graph)
  if (!ofGraph) travel.asks.set(graph, (ofGraph = new Map()))
  const known = ofGraph.get(place.id)
  if (known) return known
  const arrivals: Array<{ at: number; answered: number }> = []
  for (const link of linksInto(graph, place.id)) {
    if (link.role === 'link' || link.role === 'uses') continue
    for (const move of travel.moves.get(link.id) ?? []) {
      // A channel shows people what is posted to it; only a request or a question asks them.
      if (as === 'channel' && !(link.role === 'call' && ASK_KINDS.has(travel.kinds.get(move.item) ?? ''))) continue
      arrivals.push({ at: move.at, answered: answeredAt(travel, move, as) })
    }
  }
  arrivals.sort((a, b) => a.at - b.at)
  const answers = arrivals.filter((ask) => ask.answered < Infinity).sort((a, b) => a.answered - b.answered)
  // The typical time over the answers so far, for each number of answers: half took less.
  const sorted: number[] = []
  const typical: number[] = []
  for (const ask of answers) {
    const took = ask.answered - ask.at
    sorted.splice(upTo(sorted, took, itself), 0, took)
    const middle = sorted.length >> 1
    typical.push(sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2)
  }
  const asks: Asks = { asked: arrivals.map((ask) => ask.at), answered: answers.map((ask) => ask.answered), typical }
  ofGraph.set(place.id, asks)
  return asks
}

/* --------------------------------------------------------------------- badges */

const plain = (text: string): Badge => ({ text, tone: 'plain', fill: null })

const counted = (count: number, one: string, many: string): string => `${formatCount(count)} ${count === 1 ? one : many}`

function memoryBadge(graph: FactoryGraph, store: Station, run: RunReader, until: Seconds): Badge | null {
  if (!isStore(store)) return null
  const travel = travelOf(run, until)
  const reads = travelled(travel, store, readsOf(store, graph), until)
  const writes = travelled(travel, store, writesOf(store, graph), until)
  const parts: string[] = []
  if (reads > 0) parts.push(counted(reads, 'read', 'reads'))
  if (writes > 0) parts.push(counted(writes, 'write', 'writes'))
  return parts.length > 0 ? plain(parts.join(', ')) : null
}

function peopleBadge(graph: FactoryGraph, place: Station, run: RunReader, until: Seconds): Badge | null {
  const as = askedAt(place, graph)
  if (as === null) return null
  const asks = asksAt(travelOf(run, until), graph, place, as)
  const asked = upTo(asks.asked, until, itself)
  if (asked === 0) return null
  const answered = upTo(asks.answered, until, itself)
  const said = answered === 0 ? (asked === 1 ? 'not answered yet' : 'none answered yet') : `answered in ${formatSpan(asks.typical[answered - 1])}`
  return plain(`${counted(asked, 'ask', 'asks')}, ${said}`)
}

/** Under "Teams": where work arrives from another team, how often and how long it waits. A reader whose run was never remembered has no badge. */
function teamsBadge(graph: FactoryGraph, station: Station, run: RunReader, until: Seconds): Badge | null {
  const record = recordOfRun.get(run)
  if (!record) return null
  // A team is no part of a run: the stage hands the graph the run was worked out on, whose teams are those of
  // that moment. The badge reads the drawing as the lens last read it (the legend's own graph), where that graph
  // has the shape as it is given here.
  const drawn = graphOfRun.get(run)
  const now = drawn?.stations.get(station.id)
  const text = drawn && now && now.nodeId === station.nodeId && now.diagram === station.diagram ? teamBadge(drawn, now, record, until) : teamBadge(graph, station, record, until)
  return text === null ? null : plain(text)
}

/**
 * What a lens prints at one shape of a graph, up to a moment of a run: "3 reads, 1 write" at a store under
 * "Memory and context", "3 asks, answered in 2.6 days" where people are asked under "People". Null with no run,
 * for every other lens and every other shape, and where nothing has arrived yet.
 */
export function lensBadgeOn(graph: FactoryGraph, lens: FactoryLens, station: Station, run: RunReader | null, until: Seconds): Badge | null {
  if (!run) return null
  if (lens === 'memory') return memoryBadge(graph, station, run, until)
  if (lens === 'people') return peopleBadge(graph, station, run, until)
  if (lens === 'teams') return teamsBadge(graph, station, run, until)
  return null
}

/**
 * What a lens prints at one shape, when it prints anything beside the ring: "3 reads, 1 write". The connectors
 * of the shape are those of the graph `readLens` read it in; else of the graph it last read with this run, when
 * that graph has the shape as it is given here. A shape and a run no lens has read answer null (`lensBadgeOn`
 * takes the graph).
 */
export function lensBadge(lens: FactoryLens, station: Station, run: RunReader | null, until: Seconds): Badge | null {
  if (!run || (lens !== 'memory' && lens !== 'people' && lens !== 'teams')) return null
  let graph = graphOfStation.get(station)
  if (!graph) {
    // After a drag the document is read again: other objects, the same shapes. A run of one inner diagram alone names its shapes otherwise, and is not answered for from the whole document's graph.
    const ofRun = graphOfRun.get(run)
    const same = ofRun?.stations.get(station.id)
    if (same && same.nodeId === station.nodeId && same.diagram === station.diagram) graph = ofRun
  }
  return graph ? lensBadgeOn(graph, lens, station, run, until) : null
}
