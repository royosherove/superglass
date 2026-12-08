import type { StationId } from '../../../model/types'
import type { LookCallout, LookContext, LookInfo, LookTable } from '../../observe/looks'
import { formatClock } from '../../words/format'
import { teamOf } from '../team'
import { NO_TEAM_ANYWHERE } from '../words'
import { betweenOfCase, betweenOfRun, crossingsOf, waitedBy, waitsAt } from './inRun'
import type { Arrival, Ask } from './inRun'
import {
  asksSays,
  CALLS_BETWEEN,
  calloutSays,
  countSays,
  crossedSays,
  handedPairs,
  LOOK_COLUMNS,
  LOOK_EMPTY,
  LOOK_NAME,
  morePairs,
  moreWaiting,
  namesOf,
  NO_CALLS_KEPT,
  TABLE_ROWS,
  tableCells,
  WAITING_NOW,
  waitingSays,
} from './runWords'
import type { BetweenInRun } from './types'

/**
 * Observe's look "Hand-offs between teams": the stage wears the lens Teams, the crossings so far are lit, a
 * plate at each receiving shape counts up as the run plays, and the side tab holds one row a pair of teams and
 * the shape the work arrives at. It reads the piece of work in hand, else all. Pure: it is handed the three
 * things of Observe's looks it needs (types alone cross between this file and src/factory/observe/looks.ts).
 */
export interface LooksOwn {
  /** The piece of work in hand; null for all work. */
  inHand: (ctx: LookContext) => number | null
  /** True for a shape of the diagram the callouts are wanted for. */
  onStage: (ctx: LookContext, station: StationId) => boolean
  /** The name of a piece of work as the list says it. */
  nameOfWork: (ctx: LookContext, caseId: number) => string | undefined
  /** The most callouts a look puts on the stage. */
  callouts: number
}

const arrivalKey = (item: number, at: StationId, time: number): string => `${item}\u0000${at}\u0000${time}`

const arrivalKeys = new WeakMap<readonly Arrival[], Set<string>>()

/** The arrivals across teams of a run, by item, shape and moment: what a row of the trace is held against. */
function keysOf(arrivals: readonly Arrival[]): Set<string> {
  let keys = arrivalKeys.get(arrivals)
  if (!keys) arrivalKeys.set(arrivals, (keys = new Set(arrivals.map((arrival) => arrivalKey(arrival.item, arrival.at, arrival.arrived)))))
  return keys
}

export function betweenLook(own: LooksOwn): Omit<LookInfo, 'id'> {
  const counted = (ctx: LookContext): BetweenInRun => {
    const caseId = own.inHand(ctx)
    return caseId === null ? betweenOfRun(ctx.run, ctx.graph, ctx.until) : betweenOfCase(ctx.run, ctx.graph, caseId, ctx.until)
  }
  const inHand = <T extends Arrival | Ask>(ctx: LookContext, all: readonly T[], since: (one: T) => number): T[] => {
    const caseId = own.inHand(ctx)
    return all.filter((one) => since(one) <= ctx.until && (caseId === null || one.case === caseId))
  }

  const callouts = (ctx: LookContext): LookCallout[] => {
    const names = namesOf(ctx.graph)
    const seen = new Set<StationId>()
    return handedPairs(counted(ctx))
      .toSorted((a, b) => b.typical - a.typical)
      // One plate a shape: of the team whose work waits longest there, as the lens's badge says it.
      .filter((pair) => own.onStage(ctx, pair.at) && !seen.has(pair.at) && seen.add(pair.at))
      .slice(0, own.callouts)
      .map((pair) => ({ station: pair.at, ...calloutSays(pair, names), tone: 'plain' as const }))
  }

  const table = (ctx: LookContext): LookTable => {
    const { graph, run } = ctx
    const nothing = { facts: [], columns: [], rows: [], lists: [] }
    if (![...graph.stations.values()].some((station) => teamOf(station, graph) !== null)) return { title: LOOK_NAME, say: NO_TEAM_ANYWHERE, ...nothing }
    const between = counted(ctx)
    const names = namesOf(graph)
    const pairs = handedPairs(between)
    const rows: Array<LookTable['rows'][number]> = pairs.slice(0, TABLE_ROWS).map((pair) => ({ station: pair.at, name: names.shape(pair.at), cells: tableCells(pair, graph, names) }))
    if (pairs.length > TABLE_ROWS) rows.push({ station: null, name: morePairs(pairs.length - TABLE_ROWS), cells: [] })

    const crossings = crossingsOf(run, graph)
    const standing = inHand(ctx, crossings.arrivals, (arrival) => arrival.arrived)
      .filter((arrival) => waitsAt(arrival, ctx.until))
      .map((arrival) => ({ arrival, waited: waitedBy(arrival, ctx.until) }))
      .toSorted((a, b) => b.waited - a.waited)
    const waiting = standing.slice(0, own.callouts).map(({ arrival, waited }) => waitingSays(own.nameOfWork(ctx, arrival.case) ?? 'A piece of work', arrival.at, arrival.to, waited, names))
    if (standing.length > waiting.length) waiting.push(moreWaiting(standing.length - waiting.length))
    const asked = between.pairs.filter((pair) => (pair.asks ?? 0) > 0).map((pair) => asksSays(pair, names))
    const lists: Array<LookTable['lists'][number]> = []
    if (waiting.length > 0) lists.push({ title: `${WAITING_NOW}, ${formatClock(run, Math.min(ctx.until, run.ended))}`, lines: waiting, lead: true })
    if (between.light) lists.push({ title: CALLS_BETWEEN, lines: [NO_CALLS_KEPT] })
    else if (asked.length > 0) lists.push({ title: CALLS_BETWEEN, lines: asked })
    const of = { soFar: ctx.until < run.ended, piece: own.inHand(ctx) !== null }
    return { title: LOOK_NAME, say: crossedSays(between, of), count: countSays(between), facts: [], columns: rows.length > 0 ? LOOK_COLUMNS : [], rows, lists }
  }

  return {
    name: LOOK_NAME,
    overlay: 'teams',
    empty: LOOK_EMPTY,
    keepsRow: (row, ctx) => row.station !== null && keysOf(crossingsOf(ctx.run, ctx.graph).arrivals).has(arrivalKey(row.item, row.station, row.start)),
    keepsWork: (work) => work.has.crossed === true,
    lights(ctx) {
      const crossings = crossingsOf(ctx.run, ctx.graph)
      const arrivals = inHand(ctx, crossings.arrivals, (arrival) => arrival.arrived)
      const asks = inHand(ctx, crossings.asks, (ask) => ask.asked)
      const stations = new Set<StationId>()
      const links = new Set<string>()
      for (const one of [...arrivals, ...asks]) {
        stations.add(one.cameFrom).add(one.at)
        if (one.link !== null) links.add(one.link)
      }
      return { stations: [...stations], links: [...links] }
    },
    callouts,
    table,
  }
}
