import type { NodeRef, ScenarioChange, ScenarioCheck, StationId } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import type { Station } from '../../engine'
import { sayExpectation, THRESHOLDS } from '../../findings'
import { expand, offerOf } from '../../simulate'
import { formatCount, formatShare, formatSpan } from '../../words'
import type { Offer, Play, PlayContext } from '../types'
import { PUT_IN_THE_CHAT } from './most'
import {
  after,
  allLead,
  alreadySo,
  ALREADY_DRAWN,
  bottleneckOf,
  feeding,
  LATE_TIMES,
  lendersOf,
  limitingOf,
  makerOf,
  nameOf,
  nobodySet,
  NONE_NAMED,
  notLimiting,
  numberAt,
  PACE_FIELDS,
  paceOf,
  refOf,
  seenOf,
  serving,
  usersOf,
  visitsAt,
} from './reads'

/**
 * The things to try under "3 Make everything else keep its pace" (ai-factory-toc.md, T5.1 and T5.3, rows 14 to
 * 20), in the order of T5.3's table: what the rest of the factory does that only makes the line longer. Each is
 * one function that offers it for this run or says why it does not fit; its numbers are `THRESHOLDS`'; its words
 * are T5.3's. `../plays.ts` gathers the five lists into `PLAYS`.
 */

const DAY = 86_400

const sameRef = (a: NodeRef | undefined, b: NodeRef): boolean => a !== undefined && a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)

/** What feeds C, and what feeds the place its line is seen in. */
function feedsOf(ctx: PlayContext, c: Station): Set<StationId> {
  return new Set<StationId>([...feeding(ctx.graph, c.id), ...feeding(ctx.graph, seenOf(ctx, c))])
}

/* -------------------------------------------------------------- 14 Start no more than it finishes */

const startLess: Play = {
  id: 'startLess',
  of: 3,
  name: 'Start no more than it finishes',
  offer(ctx) {
    const c = limitingOf(ctx)
    if (!c) return { not: notLimiting(ctx) }
    const { graph, run } = ctx
    const maker = makerOf(ctx, c)
    if (!maker) return { not: `No shape with a limit feeds ${nameOf(graph, c.id)}.` }
    const atOnce = numberAt(ctx, maker, 'workers')
    const busy = run.stations[maker.id]?.busy ?? 0
    if (!(busy > THRESHOLDS.busy) || !(atOnce > 1)) {
      return { not: `${nameOf(graph, maker.id)} is not busy over ${formatShare(THRESHOLDS.busy)} of the time with more than one at once.` }
    }
    const pace = paceOf(ctx, c)
    if (!(pace.arrived > 0) || !(pace.finished < pace.arrived)) return { not: `${nameOf(graph, c.id)} finishes what reaches it.` }
    // Its at once times what leaves C over what arrives there, rounded up: never under one.
    const fewer = Math.max(1, Math.ceil((atOnce * pace.finished) / pace.arrived))
    const changes: ScenarioChange[] = [{ target: refOf(maker), set: { workers: fewer } }]
    if (!(fewer < atOnce)) return { not: alreadySo(ctx, changes) ?? ALREADY_DRAWN }
    return {
      why: `${nameOf(graph, maker.id)} sends ${nameOf(graph, c.id)} ${pace.arrive}; ${pace.leave} leave. Fewer at once saves cost and rework. It gets no more done: the line moves.`,
      watch: `The line moves to in front of ${nameOf(graph, maker.id)}, where nothing has been spent on the work yet. If less gets done, the cut went too far.`,
      usual: nobodySet(ctx, [maker, c], PACE_FIELDS),
      at: refOf(maker),
      makes: 'whatIf',
      button: `Try: ${formatCount(fewer)} at once at ${nameOf(graph, maker.id)}`,
      changes,
    }
  },
}

/* --------------------------------------------------------------- 15 Take in what it can finish */

const takeIn: Play = {
  id: 'takeIn',
  of: 3,
  name: 'Take in what it can finish',
  offer(ctx) {
    const c = limitingOf(ctx)
    if (!c) return { not: notLimiting(ctx) }
    const { graph, scenario, whatIf } = ctx
    const context = { scenario, whatIf }
    // Which sources send by themselves, and why none does, is Simulate's reading ("Twice the work"), in its words.
    const twice = offerOf('factory.twice', graph, [], context)
    if (!twice || twice.unfit !== undefined) return { not: twice?.unfit ?? 'This diagram has no source.' }
    const pace = paceOf(ctx, c)
    if (!(pace.finished > 0)) return { not: `Nothing leaves ${nameOf(graph, c.id)} in this run: there is no pace to take work in at.` }
    if (!(pace.finished < pace.arrived)) return { not: `${nameOf(graph, c.id)} finishes what reaches it.` }
    const feeds = feedsOf(ctx, c)
    const sending: Array<{ station: Station; every: number }> = []
    for (const change of expand('factory.twice', graph, [], context)) {
      const target = change.target
      if (!('node' in target)) continue
      const station = [...graph.stations.values()].find((one) => one.nodeId === target.node && one.diagram === (target.diagram ?? null))
      if (station) sending.push({ station, every: numberAt(ctx, station, 'every') })
    }
    // The sources that feed it; where the drawing does not say which do, every source that sends.
    const feedIt = sending.filter((one) => feeds.has(one.station.id))
    const sources = feedIt.length > 0 ? feedIt : sending
    if (sources.length === 0) return { not: 'No source here sends work by itself.' }
    // The source's "Every" at C's pace: what arrives there over what leaves, times the gap in force.
    const changes: ScenarioChange[] = sources.map(({ station, every }) => ({
      target: refOf(station),
      set: { every: Math.min(FACTORY_LIMITS.seconds, Math.ceil((every * pace.arrived) / pace.finished)) },
    }))
    const so = alreadySo(ctx, changes)
    if (so !== null) return { not: so }
    const first = sources[0].station
    const every = (changes[0].set as { every: number }).every
    return {
      why: `${pace.arrive} arrive and ${pace.leave} leave. What is not taken in waits outside the drawing.`,
      watch: 'A choice of what to take in, not a fix: the work left outside is not in this run.',
      usual: nobodySet(ctx, [c], PACE_FIELDS) && nobodySet(ctx, sources.map((one) => one.station), ['every']),
      at: refOf(first),
      makes: 'whatIf',
      button: sources.length === 1 ? `Try: ${nameOf(graph, first.id)} sends every ${formatSpan(every)}` : 'Try: take in what it can finish',
      changes,
    }
  },
}

/* -------------------------------------------------------------- 16 Pass finished work on at once */

const passOn: Play = {
  id: 'passOn',
  of: 3,
  name: 'Pass finished work on at once',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph, run } = ctx
    const least = THRESHOLDS.lineShare * allLead(ctx)
    let found: { station: Station; held: number; batch: boolean } | null = null
    for (const id of after(graph, c.id)) {
      const station = graph.stations.get(id)
      const row = run.stations[id]
      if (!station || !row || !(row.held > 0) || row.held < least) continue
      const batch = numberAt(ctx, station, 'gathers') > 0
      const timer = station.role === 'wait' && numberAt(ctx, station, 'takes') > 0
      if ((batch || timer) && (found === null || row.held > found.held)) found = { station, held: row.held, batch }
    }
    if (!found) return { not: `No batch and no timer after ${nameOf(graph, c.id)} holds work for ${formatShare(THRESHOLDS.lineShare)} of the lead time.` }
    const { station, batch } = found
    const row = run.stations[station.id]
    const each = found.held / Math.max(1, row?.arrived ?? 1)
    // One by one, for ever: with nothing gathered, a time to gather left on the shape would be read as the longest a piece
    // of work may wait there before it leaves as timed out (toc-plays-a tried it: work that arrived by night was lost).
    const changes: ScenarioChange[] = [
      { target: refOf(station), set: batch ? { gathers: 0, patience: 0 } : { takes: Math.max(1, Math.round(numberAt(ctx, station, 'takes') / 2)) } },
    ]
    const so = alreadySo(ctx, changes)
    if (so !== null) return { not: so }
    return {
      why: `Work ${nameOf(graph, c.id)} has finished is held ${formatSpan(each)} at ${nameOf(graph, station.id)}.`,
      watch: 'A batch after it may be there to save a costly run: compare Cost.',
      usual: nobodySet(ctx, [station], ['gathers', 'patience', 'takes']),
      at: refOf(station),
      makes: 'whatIf',
      button: batch ? 'Try: passes on one by one' : 'Try: half the timer',
      changes,
    }
  },
}

/* ---------------------------------------------------------------- 17 Spend less where there is room */

/** The ready-made changes that halve what a shape has at once, by the name the agent copies, and how the button says each. */
const HALVES: ReadonlyArray<[preset: string, button: string]> = [
  ['computer.half', 'Try: half the machines'],
  ['check.halfRunners', 'Try: half the runners'],
]

const spendLess: Play = {
  id: 'spendLess',
  of: 3,
  name: 'Spend less where there is room',
  offer(ctx) {
    const { graph, run, scenario, whatIf } = ctx
    const none = ctx.constraint.none
    if (none !== null && none !== 'keepsUp') return { not: NONE_NAMED }
    const c = bottleneckOf(ctx)
    const seen = c ? seenOf(ctx, c) : null
    // What feeds it, and what serves those shapes and itself (their machines, the models they ask): less there slows the way to it.
    const feeds = c && seen !== null ? new Set<StationId>([...feedsOf(ctx, c), ...serving(graph, c.id), ...serving(graph, seen)]) : new Set<StationId>()
    let found: { station: Station; busy: number; hourly: number } | null = null
    for (const station of graph.stations.values()) {
      if (station.role === 'none' || station.id === c?.id || station.id === seen || feeds.has(station.id)) continue
      const busy = run.stations[station.id]?.busy
      if (busy === null || busy === undefined || !(busy < THRESHOLDS.hasRoom)) continue
      const hourly = numberAt(ctx, station, 'costPerHour') * Math.max(1, numberAt(ctx, station, 'workers'))
      if (!(hourly > 0)) continue
      // The shape with most room; of two with as much, the one that costs more by the hour.
      if (found === null || busy < found.busy || (busy === found.busy && hourly > found.hourly)) found = { station, busy, hourly }
    }
    if (!found) return { not: 'No shape that costs by the hour has room here.' }
    const { station, busy } = found
    const atOnce = numberAt(ctx, station, 'workers')
    if (!(atOnce > 1)) return { not: `${nameOf(graph, station.id)} has room, and only one at once: there is nothing to halve.` }
    const target = refOf(station)
    let changes: ScenarioChange[] = []
    let button = 'Try: half as many at once'
    for (const [preset, words] of HALVES) {
      const made = expand(preset, graph, [target], { scenario, whatIf })
      if (made.length === 0) continue
      changes = made
      button = words
      break
    }
    // No ready-made change is for this shape: the change written out, as the ready-made ones halve.
    if (changes.length === 0) changes = [{ target, set: { workers: Math.ceil(atOnce / 2) } }]
    return {
      why: `${nameOf(graph, station.id)} is busy ${formatShare(busy)} of the time. Half as many: see whether anything changes.`,
      watch: `Leave room: under ${formatShare(THRESHOLDS.busy)} busy after the change. A shape that is not the bottleneck needs room to catch up after a bad hour.`,
      usual: nobodySet(ctx, [station], ['workers', 'takes', 'costPerHour']),
      at: target,
      makes: 'whatIf',
      button,
      changes,
    }
  },
}

/* --------------------------------------------------------------------- 18 Read its line as a gauge */

const gauge: Play = {
  id: 'gauge',
  of: 3,
  name: 'Read its line as a gauge',
  offer(ctx) {
    const c = limitingOf(ctx)
    if (!c) return { not: notLimiting(ctx) }
    const { graph, scenario } = ctx
    // The wait is measured where the line stands: the waiting place in front of it, else the shape itself.
    const seen = graph.stations.get(seenOf(ctx, c)) ?? c
    const at = refOf(seen)
    const has = scenario.expects.find((check) => check.measure === 'longestWait' && (sameRef(check.at, at) || sameRef(check.at, refOf(c))))
    if (has) return { not: `This scenario already expects ${sayExpectation(has, graph)}.` }
    const check: ScenarioCheck = { measure: 'longestWait', at, is: 'under', value: DAY }
    return {
      why: `The line in front of ${nameOf(graph, c.id)} says whether the rest does too little or too much.`,
      watch: 'An expectation is asked at the end of a run only.',
      usual: nobodySet(ctx, [c], PACE_FIELDS),
      at: refOf(c),
      makes: 'expectation',
      button: 'Expect it',
      check,
    }
  },
}

/* ---------------------------------------------------------------------- 19 Machines for it first */

const machinesFirst: Play = {
  id: 'machinesFirst',
  of: 3,
  name: 'Machines for it first',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const { graph } = ctx
    // "It" is the shape that is held for the machines: the bottleneck itself where it uses some. Where the machines are
    // what holds the factory back, the rule names the shape that lends them and says where its line is seen (T5.3's own
    // example: Swarm, held for Cloud computers): "it" is then the shape that uses them where that line is seen; else the
    // one held for them longest, the shape "More machines, or warm ones" says its figures of.
    let it = c
    let lent: StationId | null = null
    if (lendersOf(graph, c).length === 0) {
      const users = usersOf(graph, c.id)
      if (users.length === 0) return { not: `${nameOf(graph, c.id)} uses no machines.` }
      const seen = seenOf(ctx, c)
      it = users.find((one) => one.id === seen) ?? users.reduce((most, one) => (visitsAt(ctx, one.id).held > visitsAt(ctx, most.id).held ? one : most))
      lent = c.id
    }
    const visits = visitsAt(ctx, it.id)
    const lender = lent ?? visits.lender
    if (!(visits.held > 0) || lender === null) return { not: `Work at ${nameOf(graph, it.id)} was never held for a machine.` }
    const others = usersOf(graph, lender).filter((one) => one.id !== it.id)
    if (others.length === 0) return { not: `Only ${nameOf(graph, it.id)} uses ${nameOf(graph, lender)}.` }
    const held = visits.held / Math.max(1, visits.visits)
    const spent = visits.spent / Math.max(1, visits.visits)
    const too = others.length === 1 ? `${nameOf(graph, others[0].id)} uses too` : `${nameOf(graph, others[0].id)} and ${formatCount(others.length - 1)} more use too`
    const offer: Offer = {
      why: `${nameOf(graph, it.id)} is held ${formatSpan(held)} of its ${formatSpan(spent)} for ${nameOf(graph, lender)}, which ${too}.`,
      watch: 'What the machines cost by the hour.',
      usual: nobodySet(ctx, [it, graph.stations.get(lender)], ['workers', 'takes']),
      at: refOf(it),
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: `Give ${nameOf(graph, it.id)} computers of its own`,
    }
    return offer
  },
}

/* --------------------------------------------------------------- 20 Oldest first, or rework first */

const oldestFirst: Play = {
  id: 'oldestFirst',
  of: 3,
  name: 'Oldest first, or rework first',
  offer(ctx) {
    const c = bottleneckOf(ctx)
    if (!c) return { not: NONE_NAMED }
    const lead = ctx.run.totals.leadTime
    if (!lead) return { not: 'Nothing was done in this run: there is no lead time to read.' }
    if (!(lead.slow >= LATE_TIMES * lead.typical)) return { not: `The slow lead time is under ${formatCount(LATE_TIMES)} times the typical one.` }
    return {
      why: 'The order of a line decides which work is late. Every line here is first come, first served: this cannot be tried here.',
      // None: it cannot be tried here, so there is no result to watch anything beside.
      watch: '',
      usual: nobodySet(ctx, [c], PACE_FIELDS),
      at: refOf(c),
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: `Which work is late at ${nameOf(ctx.graph, c.id)}, and what would taking the oldest first, or rework first, change there?`,
    }
  },
}

export const PACE: readonly Play[] = Object.freeze([startLess, takeIn, passOn, spendLess, gauge, machinesFirst, oldestFirst])
