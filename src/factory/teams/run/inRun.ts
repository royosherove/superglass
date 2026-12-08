import type { FactoryRun, LinkId, RunItem, Seconds, StationId, WorkKindId } from '../../../model/types'
import { comesFrom, goesTo } from '../../engine'
import type { FactoryGraph } from '../../engine'
import { isLineSpan } from '../../engine/measures'
import { teamOf } from '../team'
import type { BetweenInRun, PairInRun } from './types'

/**
 * How often work crossed from one team to another in a run, and how long it waited there. ONE pass over the
 * run's spans, remembered for the run; a count up to a moment is then one pass over the crossings. Pure.
 *
 * A CROSSING is one arrival of a piece of work at a shape of team B, by a hand-off, from a shape of team A, both
 * known and different. It is counted by the move, so that the copies of a split (new items, with no stay before)
 * count; a batch counts the pieces it stands for; an answer on its way back is no crossing. Work that goes on
 * into the diagram inside a shape takes no connector: it crosses there only where the shape inside is of another
 * team than its holder. THE WAIT of a crossing is every stretch the piece stood in line or was held (but for an
 * answer) in team B before work on it first began there; the stay at a shape with a diagram inside is no work.
 * A CALL between teams is counted apart, with the time to its answer.
 */

/** One arrival of work at a shape of another team. */
export interface Arrival {
  /** The two teams, by their keys. */
  from: string
  to: string
  /** The shape it came from, and the shape of the receiving team it arrived at. */
  cameFrom: StationId
  at: StationId
  /** The connector it took; null where it went on into the diagram inside a shape. */
  link: LinkId | null
  item: number
  case: number
  /** How many pieces of work it stands for: more than 1 for a batch. */
  pieces: number
  /** What the work was when it arrived. */
  kind: WorkKindId
  arrived: Seconds
  /** The stretches it stood before the receiving team began, each from and to. */
  stands: Array<[Seconds, Seconds]>
  /** When the receiving team began the work, or the piece went on elsewhere. Infinity while neither has happened. */
  began: Seconds
  /** When the piece left the factory. Infinity while it is in it. */
  gone: Seconds
  /** The same piece came this way before. */
  again: boolean
}

/** One call from a shape of one team to a shape of another. */
export interface Ask {
  from: string
  to: string
  cameFrom: StationId
  at: StationId
  case: number
  link: LinkId
  asked: Seconds
  /** Infinity while no answer has come. */
  answered: Seconds
}

export interface Crossings {
  arrivals: Arrival[]
  asks: Ask[]
  /** The run keeps no calls: `asks` is empty whatever was asked. */
  light: boolean
}

interface Remembered {
  /** The team of every shape it was counted with: a team is no part of a run's basis, and may change while the run stands. */
  teams: string
  basis: string
  spans: number
  items: number
  ended: Seconds
  crossings: Crossings
  /** The last count asked for: every badge of one frame asks for the same moment. */
  counted: { until: Seconds; between: BetweenInRun } | null
}

/**
 * One run is asked about with more than one reading of the drawing in the same frame (the one on the stage, the
 * one the run was worked out on, the one Observe keeps), and they differ in a shape's team right after a team
 * was changed: a count is kept for each, so that none is worked out again in every frame.
 */
const KEPT_FOR_A_RUN = 3
const remembered = new WeakMap<FactoryRun, Remembered[]>()

const teamsOfGraph = new WeakMap<FactoryGraph, string>()

/** The team of every shape of a graph as one text, made once for the graph: what a reading of a run is kept by beside the run's basis. */
export function teamsKey(graph: FactoryGraph): string {
  let key = teamsOfGraph.get(graph)
  if (key === undefined) {
    const parts: string[] = []
    for (const station of graph.stations.values()) {
      const team = teamOf(station, graph)
      if (team) parts.push(station.id, team.key)
    }
    key = parts.join('\u0000')
    teamsOfGraph.set(graph, key)
  }
  return key
}

function rememberedFor(run: FactoryRun, graph: FactoryGraph): Remembered {
  const teams = teamsKey(graph)
  const stands = (one: Remembered): boolean => one.basis === graph.basis && one.spans === run.spans.length && one.items === run.items.length && one.ended === run.ended
  const kept = remembered.get(run) ?? []
  const known = kept.find((one) => one.teams === teams && stands(one))
  if (known) return known
  const fresh: Remembered = { teams, basis: graph.basis, spans: run.spans.length, items: run.items.length, ended: run.ended, crossings: readCrossings(run, graph), counted: null }
  remembered.set(run, [fresh, ...kept.filter(stands)].slice(0, KEPT_FOR_A_RUN))
  return fresh
}

/** Every crossing and every call between teams of a run, in the order of the record. Remembered until the record grows, the factory it ran on changes or a shape is of another team. */
export function crossingsOf(run: FactoryRun, graph: FactoryGraph): Crossings {
  return rememberedFor(run, graph).crossings
}

/** What an item was at a moment (the rule of `kindAt`, src/factory/observe/looks.ts, which this folder may not import: `LOOKS` reads this folder). */
function kindAt(item: RunItem, time: Seconds): WorkKindId {
  let kind = item.kinds[0]?.[1] ?? 'task'
  for (let i = 1; i < item.kinds.length && item.kinds[i][0] <= time; i++) kind = item.kinds[i][1]
  return kind
}

const pairKey = (from: string, to: string, at: StationId): string => `${from}\u0000${to}\u0000${at}`

function readCrossings(run: FactoryRun, graph: FactoryGraph): Crossings {
  const items = new Map<number, RunItem>(run.items.map((item) => [item.id, item]))
  const teams = new Map<StationId, string | null>()
  const team = (id: StationId): string | null => {
    let key = teams.get(id)
    if (key === undefined) {
      const station = graph.stations.get(id)
      key = (station && teamOf(station, graph)?.key) ?? null
      teams.set(id, key)
    }
    return key
  }
  const arrivals: Arrival[] = []
  const asks = new Map<number, Ask>()
  /** Where each item is, the crossing it still waits at, the items that stand for a batch, and who came which way. */
  const here = new Map<number, StationId>()
  const waiting = new Map<number, Arrival>()
  const gathered = new Set<number>()
  const cameBy = new Map<string, Set<number>>()

  const settle = (arrival: Arrival, time: Seconds): void => {
    arrival.began = time
    waiting.delete(arrival.item)
  }

  const arrive = (item: RunItem, time: Seconds, from: StationId, to: StationId, link: LinkId | null): void => {
    const a = team(from)
    const b = team(to)
    here.set(item.id, to)
    const crosses = a !== null && b !== null && a !== b
    const open = waiting.get(item.id)
    // Still in the team it waits for (an inbox, then the person): the wait goes on. Anything else ends it.
    if (open && (crosses || open.to !== b)) settle(open, time)
    if (!crosses) return
    const key = pairKey(a, b, to)
    const came = cameBy.get(key) ?? new Set<number>()
    cameBy.set(key, came)
    const arrival: Arrival = {
      from: a,
      to: b,
      cameFrom: from,
      at: to,
      link,
      item: item.id,
      case: item.case,
      pieces: gathered.has(item.id) ? item.count : 1,
      kind: kindAt(item, time),
      arrived: time,
      stands: [],
      began: Infinity,
      gone: item.ended ?? Infinity,
      again: came.has(item.id),
    }
    came.add(item.id)
    arrivals.push(arrival)
    waiting.set(item.id, arrival)
  }

  for (const span of run.spans) {
    if (span.via !== undefined) continue
    const item = items.get(span.item)
    if (!item) continue
    if (span.kind === 'move') {
      const link = graph.links.get(span.at)
      if (!link) continue
      if (item.call) {
        const ask = asks.get(item.id)
        if (span.back) {
          if (ask) ask.answered = Math.min(ask.answered, span.end)
          continue
        }
        const a = team(comesFrom(link))
        const b = team(goesTo(link))
        // A call passed on by a gateway is asked once, where it first went out.
        if (!ask && a !== null && b !== null && a !== b) asks.set(item.id, { from: a, to: b, cameFrom: comesFrom(link), at: goesTo(link), case: item.case, link: span.at, asked: span.start, answered: Infinity })
        continue
      }
      if (span.back) {
        // Work a story sends against the arrow: it is where the connector starts, and crossed nothing.
        here.set(item.id, link.from)
        const open = waiting.get(item.id)
        if (open) settle(open, span.start)
        continue
      }
      const from = comesFrom(link)
      // From the shape that gathered it on, the item stands for every piece of its batch (the record's own rule: `RecordVisit.pieces`).
      if (item.count > 1 && (graph.stations.get(from)?.gathers ?? 0) > 0) gathered.add(item.id)
      arrive(item, span.end, from, goesTo(link), span.at)
      continue
    }
    if (item.call) continue
    const was = here.get(item.id)
    // The stay at a shape with a diagram inside goes on while the work is inside it: the work is where it was.
    const inside = was !== undefined && was.startsWith(`${span.at}/`)
    if (was === undefined) here.set(item.id, span.at)
    else if (was !== span.at && !inside) arrive(item, span.start, was, span.at, null)
    const open = waiting.get(item.id)
    if (!open || inside) continue
    if (team(span.at) !== open.to) settle(open, span.start)
    else if (span.kind === 'work') {
      if (graph.stations.get(span.at)?.inner === undefined) settle(open, span.start)
    } else if (isLineSpan(span)) open.stands.push([span.start, span.end])
  }
  return { arrivals, asks: [...asks.values()], light: run.detail === 'light' }
}

/** How long a crossing's piece had waited for the receiving team at a moment. */
export function waitedBy(arrival: Arrival, until: Seconds): Seconds {
  const end = Math.min(until, arrival.began)
  let waited = 0
  for (const [from, to] of arrival.stands) waited += Math.max(0, Math.min(to, end) - from)
  return waited
}

/** True while a crossing's piece stands between its arrival and the receiving team's first work. */
export function waitsAt(arrival: Arrival, moment: Seconds): boolean {
  return arrival.arrived <= moment && moment < arrival.began && moment < arrival.gone
}

/**
 * The typical value (the median) and the slow one (19 in 20) of a list, by the rule of `tookOf`
 * (src/factory/observe/shape.ts), which reads visits and not numbers.
 */
function typicalAndSlow(values: number[]): { typical: number; slow: number } {
  if (values.length === 0) return { typical: 0, slow: 0 }
  values.sort((a, b) => a - b)
  const middle = values.length >> 1
  const typical = values.length % 2 === 1 ? values[middle] : (values[middle - 1] + values[middle]) / 2
  return { typical, slow: values[Math.min(values.length - 1, Math.floor(0.95 * values.length))] }
}

interface Tally {
  pair: PairInRun
  waits: number[]
  kinds: Map<WorkKindId, number>
  answers: number[]
}

/**
 * What the crossings of a run add up to, pair by pair and receiving shape, up to a moment: of one piece of work
 * (`caseId`), else of all. The pair that waited most in all first.
 */
function count(crossings: Crossings, until: Seconds, caseId: number | null): BetweenInRun {
  const counts = (one: { case: number }, since: Seconds): boolean => since <= until && (caseId === null || one.case === caseId)
  const tallies = new Map<string, Tally>()
  const tallyOf = (from: string, to: string, at: StationId): Tally => {
    const key = pairKey(from, to, at)
    let tally = tallies.get(key)
    if (!tally) {
      const pair: PairInRun = { from, to, at, connectors: [], times: 0, cameBack: 0, typical: 0, slow: 0, waitedInAll: 0, kinds: [] }
      if (!crossings.light) pair.asks = 0
      tallies.set(key, (tally = { pair, waits: [], kinds: new Map(), answers: [] }))
    }
    return tally
  }
  for (const arrival of crossings.arrivals) {
    if (!counts(arrival, arrival.arrived)) continue
    const { pair, waits, kinds } = tallyOf(arrival.from, arrival.to, arrival.at)
    pair.times += arrival.pieces
    if (arrival.again) pair.cameBack += arrival.pieces
    if (arrival.link !== null && !pair.connectors.includes(arrival.link)) pair.connectors.push(arrival.link)
    kinds.set(arrival.kind, (kinds.get(arrival.kind) ?? 0) + arrival.pieces)
    const waited = waitedBy(arrival, until)
    for (let piece = 0; piece < arrival.pieces; piece++) waits.push(waited)
  }
  for (const ask of crossings.asks) {
    if (!counts(ask, ask.asked)) continue
    const { pair, answers } = tallyOf(ask.from, ask.to, ask.at)
    pair.asks = (pair.asks ?? 0) + 1
    if (!pair.connectors.includes(ask.link)) pair.connectors.push(ask.link)
    if (ask.answered <= until) answers.push(ask.answered - ask.asked)
  }
  const pairs = [...tallies.values()].map(({ pair, waits, kinds, answers }) => {
    pair.waitedInAll = waits.reduce((sum, wait) => sum + wait, 0)
    Object.assign(pair, typicalAndSlow(waits))
    pair.kinds = [...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([kind]) => kind)
    if (answers.length > 0) pair.answeredIn = typicalAndSlow(answers).typical
    return pair
  })
  pairs.sort((a, b) => b.waitedInAll - a.waitedInAll || b.times - a.times)
  return {
    pairs,
    crossed: pairs.reduce((sum, pair) => sum + pair.times, 0),
    waited: pairs.reduce((sum, pair) => sum + pair.waitedInAll, 0),
    light: crossings.light,
  }
}

/** The hand-offs and calls between teams of a run up to the moment `until`, the whole run when it is left out. */
export function betweenOfRun(run: FactoryRun, graph: FactoryGraph, until: Seconds = Infinity): BetweenInRun {
  const known = rememberedFor(run, graph)
  if (known.counted?.until !== until) known.counted = { until, between: count(known.crossings, until, null) }
  return known.counted.between
}

/** The same count for one piece of work alone. */
export function betweenOfCase(run: FactoryRun, graph: FactoryGraph, caseId: number, until: Seconds): BetweenInRun {
  return count(crossingsOf(run, graph), until, caseId)
}
