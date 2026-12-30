import { spotSaid } from '../model/diagrams'
import type { Spot } from '../model/diagrams'
import type { FactoryRun, ID, Seconds } from '../model/types'
import { arrivalsAt, arrivalsOfBeat, arrivalsThatStop, nextArrival, spotAt } from '../runDebug/arrivals'
import type { Arrival } from '../runDebug/arrivals'
import { pieceInHand } from '../runDebug/inHand'
import { useDoc } from '../store/docStore'
import { breakpointsHere, breakpointsNow, notePlayedOn, standsAtStop, useRunDebug } from '../store/runDebug'
import type { RunStop } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import type { Beat } from './engine'
import { runInternals, stageScope, useRun } from './runStore'

/**
 * What the clock of a run asks of the breakpoints (src/store/runDebug.ts): ONE place for each of the two ways a
 * playhead moves. `advancePlayback` asks `clampToBreak` where the playhead moves in time, `stopsAtBeat` at the
 * head of a step's rest, and `tookBreak` once the playhead stands where the frame put it.
 *
 * The clock decides nothing else: it writes the stop (`useRunDebug.stopped`), and what happens at a stop is
 * whoever reads that field's (src/ui/breakpoints/onStop.ts).
 *
 * WHOSE ARRIVAL STOPS A RUN. Every piece of work's; with a piece the person follows, that piece's alone. A
 * piece that a stop took in hand does not narrow the stops (`byStop`). In steps the piece is the one in hand
 * (`pieceInHand`: the followed one, else the scenario's own).
 *
 * NEVER while a picture or a film is made; a step by hand, a seek and the scrubber stop nowhere either, since
 * none of them is the clock. BEFORE A ROOM the stops hold: a breakpoint that was prepared stops what is
 * presented, and the keys that go on from it and clear them all are heard there (src/commands/presentKeys.ts).
 *
 * BASIC'S DATA FLOW keeps no record to read ahead in: its clock asks after each step it played
 * (`pauseFlowAtBreak`).
 *
 * WHICH STOP THE RUN STANDS AT, and how many there are, is `breakNumber`'s: it asks the same breakpoints and
 * the same piece of work as the clock does, and stops nothing.
 *
 * THE JUMP TO THE NEXT BREAKPOINT (`jumpToNextBreak`) plays nothing: it puts the run at the next stop ahead and,
 * where the run stands at its end, at the first stop of the run, and it answers which it did (`JumpToBreak`).
 *
 * THE STOP THAT A BREAKPOINT LAST MADE is remembered, in memory alone (`lastBreak`): a run that was stepped or
 * sought since, or whose stage shows another diagram, can be put back at it (`canGoBackToBreak`,
 * `goBackToBreak`), and the stop is then written again by the same one writer.
 */

/** The arrival the clock stopped for in the frame being worked out: it becomes the stop when the playhead stands at it (`tookBreak`). */
let pending: Arrival | null = null
/** The step the clock last asked about: a step answers once, however long the telling rests on it. Null: none yet. */
let asked: number | null = null
/** The first moment of a run that goes in time: no moment is before it. */
const RUN_BEGINS: Seconds = 0
/** The run the clock stopped at the first moment of, until the clock next plays it: that play goes on from the stop (`arrivalInFrame`). */
let stoodAtStart: FactoryRun | null = null

/** A stop that a breakpoint made, as far as it takes to make it again: its run, how that run went, the arrival, and the step the playhead stood on. */
interface BreakMade {
  run: FactoryRun
  motion: 'beats' | 'time'
  arrival: Arrival
  beat: number
}

/** The stop that a breakpoint last made, whatever was stepped, sought or dragged since (`stopFor`). In memory alone: a reload forgets it. Null: none yet. */
let lastBreak: BreakMade | null = null

/** The breakpoints that stop a run now; null for none. */
function breakpoints(): ReadonlySet<Spot> | null {
  if (useUI.getState().exporting) return null
  const shapes = breakpointsNow(useDoc.getState().doc)
  return shapes.size > 0 ? shapes : null
}

/** The piece of work whose arrivals alone stop the run; undefined for every piece's. */
function onlyPiece(): number | undefined {
  const { followCase, motion, part, run } = useRun.getState()
  if (motion === 'beats') return pieceInHand(followCase, part, run) ?? undefined
  return followCase === null || followCase === useRunDebug.getState().byStop ? undefined : followCase
}

/** The first arrival at a breakpoint after a moment and not past another, in a run that goes in time. */
function arrivalAfter(after: Seconds, upTo: Seconds): Arrival | undefined {
  const shapes = breakpoints()
  const { run } = useRun.getState()
  if (!shapes || !run) return undefined
  return nextArrival(arrivalsAt(run, runInternals.graph(), shapes), after, upTo, { case: onlyPiece() })
}

/** The arrivals at a breakpoint that a step of the telling shows, of the piece of work in hand. */
function arrivalsIn(beat: Beat | undefined): readonly Arrival[] {
  const shapes = breakpoints()
  const { run } = useRun.getState()
  if (!shapes || !run || !beat) return []
  const only = onlyPiece()
  return arrivalsOfBeat(run, runInternals.graph(), beat, shapes).filter((arrival) => only === undefined || arrival.case === only)
}

/** The first arrival at a breakpoint that a step of the telling shows. */
function arrivalOfBeat(index: number): Arrival | undefined {
  return arrivalsIn(runInternals.beats()[index])[0]
}

/**
 * The breakpoints that no step of the telling in hand stops at: one inside a diagram the story does not go
 * into, one on the shape its work begins at, one where its work never arrives. None in a run that goes in
 * time, where every arrival of the record counts.
 */
export function breaksOutOfTelling(): Spot[] {
  const shapes = breakpoints()
  if (!shapes || useRun.getState().motion !== 'beats') return []
  const met = new Set(runInternals.beats().flatMap((beat) => arrivalsIn(beat).map((arrival) => spotAt(runInternals.graph(), arrival.station))))
  return [...shapes].filter((spot) => !met.has(spot))
}

/**
 * The breakpoints that a run in time never stops at: those no work arrives at in its whole record (a shape the
 * scenario in hand sends no work to, one that only lends what a step runs on). None while the record is still
 * being worked out, where work may yet arrive, and none in a telling, which has its own (`breaksOutOfTelling`).
 */
export function breaksOutOfRun(): Spot[] {
  const shapes = breakpoints()
  const { run, motion } = useRun.getState()
  if (!shapes || !run || motion !== 'time' || runInternals.isWorking()) return []
  const graph = runInternals.graph()
  const met = new Set(arrivalsAt(run, graph, shapes).map((arrival) => spotAt(graph, arrival.station)))
  return [...shapes].filter((spot) => !met.has(spot))
}

/** Writes the stop: the arrival, and where the playhead stands now. */
function stopFor(arrival: Arrival): void {
  const { run, motion } = useRun.getState()
  if (!run) return
  const { head } = runInternals
  const { station, shape, scope, item, does } = arrival
  lastBreak = { run, motion, arrival, beat: head.beat }
  useRunDebug.setState({ stopped: { run, time: head.time, beat: motion === 'beats' ? head.beat : null, station, shape, scope, case: arrival.case, item, does, why: 'breakpoint' } })
}

/**
 * The arrival at a breakpoint that a frame of a run in time stops for, playing from one moment to another, and
 * that the jump lands on (`goToNextBreak`): the first after `from` (never AT it: the play that goes on from a
 * stop does not stop there again).
 *
 * BUT THE RUN'S FIRST MOMENT IS AFTER NOTHING: work that is at a breakpoint as the run
 * begins stops the clock there, ONCE, for the first such piece, as a later moment's stop names its first. The
 * next frame the clock plays is the play that goes on from that stop: it sets off as from any other, so Play
 * at a stop always moves the clock. A run that is played again from its start stops there again.
 */
function arrivalInFrame(from: Seconds, to: Seconds): Arrival | undefined {
  if (!(to > from)) return undefined
  const { run } = useRun.getState()
  const goesOn = stoodAtStart !== null && stoodAtStart === run
  stoodAtStart = null
  const arrival = arrivalAfter(from === RUN_BEGINS && !goesOn ? Number.NEGATIVE_INFINITY : from, to)
  if (arrival && arrival.time === from) stoodAtStart = run
  return arrival
}

/**
 * In time: the moment the playhead may go to in this frame. `to`, unless work arrives at a breakpoint after
 * `from` and up to `to` (`arrivalInFrame`): then that arrival's moment, so that the playhead never passes one,
 * at any speed. The store is told where the frame plays from and to: a run that goes on from a stop keeps that
 * stop's picture (`glideSince`).
 */
export function clampToBreak(from: Seconds, to: Seconds): Seconds {
  const arrival = arrivalInFrame(from, to)
  if (arrival) pending = arrival
  const moment = arrival ? arrival.time : to
  notePlayedOn(useRun.getState().run, from, moment)
  return moment
}

/**
 * In steps: true when the telling stops on this step, whose work has arrived at a breakpoint. It answers ONCE
 * for each step the clock comes to, so the play that goes on from a stop rests and leaves as ever; a telling
 * that comes back to the step is asked again.
 */
export function stopsAtBeat(beat: number): boolean {
  if (beat === asked) return false
  asked = beat
  const arrival = arrivalOfBeat(beat)
  if (!arrival) return false
  pending = arrival
  return true
}

/** True, once, when the clock stopped for a breakpoint in the frame being worked out: the third reason a run stops playing by itself. */
export function tookBreak(): boolean {
  const arrival = pending
  pending = null
  if (!arrival) return false
  stopFor(arrival)
  return true
}

/**
 * Play begins. A step whose work had already arrived (it is at rest) stops nothing, as in time an arrival AT
 * the playhead's moment stops nothing (but at the run's first moment, once: `arrivalInFrame`): so "go on" from
 * a stop, and Play on a step that was reached by hand, play on. A step that is still gliding in is asked when
 * its work has arrived.
 */
export function notePlayBegins(): void {
  const { head } = runInternals
  asked = head.progress >= 1 ? head.beat : null
}

/** A stop for the jump to put the run at: the arrival and, in a telling, the step that shows it; null for the step in a run that goes in time. */
interface StopAhead {
  arrival: Arrival
  beat: number | null
}

/**
 * The stop that the jump lands on. Ahead of the playhead: in time what a frame of the clock asks, from the
 * playhead to the run's end (`arrivalInFrame`), so at the run's first moment the stop of work that is there,
 * once, as Play makes it; in steps the next step that shows an arrival. `fromStart`: the first stop of the run
 * as a play from its start makes it, work that is at a breakpoint in the run's first moment and the first step
 * of a telling among them.
 */
function stopAhead(fromStart: boolean): StopAhead | undefined {
  const { head } = runInternals
  if (useRun.getState().motion === 'time') {
    const arrival = fromStart ? arrivalAfter(Number.NEGATIVE_INFINITY, runInternals.limit()) : arrivalInFrame(head.time, runInternals.limit())
    return arrival && { arrival, beat: null }
  }
  const beats = runInternals.beats()
  for (let beat = fromStart ? 0 : head.beat + 1; beat < beats.length; beat++) {
    const arrival = arrivalOfBeat(beat)
    if (arrival) return { arrival, beat }
  }
  return undefined
}

/**
 * What the jump to the next breakpoint did. `landed`: the run stands at the next stop ahead. `startedOver`: the
 * run stood at its end and stands at its first stop now. `noneAhead`: nothing moved, since no work arrives at a
 * breakpoint after this moment. `never`: nothing moved, since work never arrives at any breakpoint that stops
 * a run now (`workNeverArrives`). What is said for each is `JUMP_SAYS` of src/runDebug/words.ts; for `never`
 * it is the sentence of each such breakpoint, which names its shape (src/ui/breakpoints/onStop.ts).
 */
export type JumpToBreak = 'landed' | 'startedOver' | 'noneAhead' | 'never'

/**
 * True where work never arrives at any breakpoint that stops a run now: each of them is one that no step of
 * the telling in hand stops at (`breaksOutOfTelling`) or, in a run that goes in time, one that no work arrives
 * at in the whole record (`breaksOutOfRun`, which names none while the record is still being worked out).
 */
function workNeverArrives(): boolean {
  const shapes = breakpoints()
  if (!shapes) return false
  const out = useRun.getState().motion === 'beats' ? breaksOutOfTelling() : breaksOutOfRun()
  return out.length === shapes.size
}

/**
 * Puts the playhead at the next arrival at a breakpoint and stops there, playing nothing: in steps on the next
 * step that shows one, at rest. The stop is written by the one writer of a stop, so what happens at a stop
 * happens.
 *
 * WHERE THE RUN STANDS AT ITS END (`standsAtEnd` of the run store, which Play asks too) the jump starts over,
 * as Play does there: it lands on the first stop of the run. A run that already stands at that stop, the one
 * stop of a run that ends on it, is left as it is; a run that was brought to that moment by hand lands on it
 * and has not started over. Everywhere else nothing moves when no work arrives at a breakpoint after this
 * moment; where work never arrives at any breakpoint that is set, from the end too, it answers that.
 */
export function jumpToNextBreak(): JumpToBreak {
  const run = useRun.getState()
  run.ensure()
  const over = runInternals.standsAtEnd()
  const stop = stopAhead(over)
  if (!stop) return workNeverArrives() ? 'never' : 'noneAhead'
  const { head } = runInternals
  const sameMoment = over && (stop.beat === null ? stop.arrival.time === head.time : stop.beat === head.beat)
  if (sameMoment && useRunDebug.getState().stopped?.why === 'breakpoint' && runStandsAtStop()) return 'noneAhead'
  run.pause()
  if (stop.beat === null) {
    run.seek(stop.arrival.time)
    // A run taken from its start is left at its first stop as the clock leaves it there (`arrivalInFrame`).
    if (over) stoodAtStart = stop.arrival.time === RUN_BEGINS ? useRun.getState().run : null
  } else run.seekBeat(stop.beat)
  stopFor(stop.arrival)
  return over && !sameMoment ? 'startedOver' : 'landed'
}

/** The jump to the next breakpoint, for who asks only whether the run stands at a stop that it landed on (`jumpToNextBreak`). */
export function goToNextBreak(): boolean {
  const did = jumpToNextBreak()
  return did === 'landed' || did === 'startedOver'
}

/**
 * Puts the run back at the stop that a breakpoint last made in it, playing nothing: the playhead at that
 * stop's moment, in steps on its step, at rest, and the stop written again as the clock wrote it, so that
 * what happens at a stop happens again. False, with nothing moved and nothing written, where there is none to
 * go back to (`canGoBackToBreak`).
 *
 * A stop of the run's first moment is left as the clock left it: the play that goes on from it moves the
 * clock and does not stop there again (`arrivalInFrame`).
 */
export function goBackToBreak(): boolean {
  const last = breakToGoBackTo()
  if (typeof last === 'string') return false
  const run = useRun.getState()
  run.pause()
  if (last.motion === 'beats') run.seekBeat(last.beat)
  else {
    run.seek(last.arrival.time)
    if (last.arrival.time === RUN_BEGINS) stoodAtStart = last.run
  }
  stopFor(last.arrival)
  return true
}

/** True while the run on the stage stands at the last stop (`standsAtStop`, with the playhead's own values handed in). */
export function runStandsAtStop(): boolean {
  const { head } = runInternals
  return standsAtStop(useRun.getState().run, head.time, head.beat)
}

/**
 * The stop to go back to: the last that a breakpoint made, where it is of the run on the stage, that run goes
 * as it went then (in time, or in steps), the breakpoint of its shape still stops a run, and the person is off
 * it. In steps the step is asked again, as the clock asks it: the list of steps may have been made anew since,
 * and the step must still show that work arriving at that shape. Where one of these fails, which (`NoBreakToGoBackTo`).
 *
 * OFF THE STOP: a debugger's step wrote its own stop over it (a breakpoint's stop is written by `stopFor`
 * alone, which remembers it in the same breath), or the playhead has moved, or the stage shows another diagram
 * than the one of its shape. It asks one step and walks no list.
 */
function breakToGoBackTo(): BreakMade | NoBreakToGoBackTo {
  const { run, motion } = useRun.getState()
  const last = lastBreak
  if (!last || last.run !== run || last.motion !== motion) return 'none'
  if (!breakpoints()?.has(spotAt(runInternals.graph(), last.arrival.station) ?? '')) return useUI.getState().exporting ? 'none' : 'cleared'
  const { arrival } = last
  if (motion === 'beats') {
    const shown = arrivalOfBeat(last.beat)
    if (!shown || shown.station !== arrival.station || shown.case !== arrival.case || shown.item !== arrival.item) return 'otherSteps'
  }
  const atIt = useRunDebug.getState().stopped?.why === 'breakpoint' && runStandsAtStop() && runInternals.pictureScope(stageScope()) === arrival.scope
  return atIt ? 'atIt' : last
}

/**
 * Why there is no stop to go back to. `none`: none is remembered for the run on the stage as it goes now (no
 * run, no stop yet, another run, or a run that went in time at the stop and goes in steps now, or the other way
 * round, or a picture or a film is being made, when no breakpoint stops a run). `cleared`: the breakpoint of the stop is cleared. `otherSteps`: in steps, the step of the stop
 * no longer shows that work arriving there. `atIt`: the run stands at the stop, its diagram on the stage.
 */
export type NoBreakToGoBackTo = 'none' | 'cleared' | 'otherSteps' | 'atIt'

/** True while the run on the stage has left the stop that a breakpoint last made in it and can be put back there (`breakToGoBackTo`). */
export function canGoBackToBreak(): boolean {
  return whyNoBreakToGoBackTo() === null
}

/** Why the run on the stage cannot be put back at a stop of a breakpoint; null while it can (`breakToGoBackTo`). */
export function whyNoBreakToGoBackTo(): NoBreakToGoBackTo | null {
  const last = breakToGoBackTo()
  return typeof last === 'string' ? last : null
}

/** Which of the stops at a breakpoint a run stands at, counted from 1, and how many it makes: null while its record is still being worked out. */
export interface BreakNumber {
  which: number
  of: number | null
}

/** A stop that the clock makes for a breakpoint: the arrival that names it and, in a telling, the step that stops. */
interface Halt {
  arrival: Arrival
  beat: number | null
}

/** The stops that the clock makes as things stand now, in their order: in time the arrivals that stop the run, in a telling the steps that do, each named for its first arrival. */
function haltsNow(list: readonly Arrival[], beats: readonly Beat[] | null, only: number | undefined): Halt[] {
  if (!beats) return arrivalsThatStop(list, { case: only }).map((arrival) => ({ arrival, beat: null }))
  return beats.flatMap((_, beat) => {
    const arrival = arrivalOfBeat(beat)
    return arrival ? [{ arrival, beat }] : []
  })
}

/** What `breakNumber` last read of a run, and what it answered then. */
interface Counted {
  list: readonly Arrival[]
  arrivals: number
  beats: readonly Beat[] | null
  only: number | undefined
  stop: RunStop
  working: boolean
  said: BreakNumber | null
}

/** By the run, and held by nothing else: a run that has left the stage takes what was counted with it. */
const counted = new WeakMap<FactoryRun, Counted>()

/**
 * Which stop at a breakpoint the run on the stage stands at, and how many there are. The stops are those the
 * clock makes as things stand now, of the breakpoints and the piece of work that it asks: in time one for each
 * moment at which work arrives (`arrivalsThatStop`), in a telling the steps that stop (`arrivalOfBeat`). The
 * stop in hand is one of them where the clock would make that very stop: the same moment, in a telling the
 * same step, with the same shape and the same piece of work named.
 *
 * NULL, NEVER A GUESS, where it is not: with no run or no stop; once the run was played on, stepped or moved;
 * for a stop that a debugger's step wrote; while a picture or a film is made; with no breakpoint set, or the
 * stop's own cleared; where the person follows another piece of work than the stop names. Basic's data flow
 * keeps no record and has no count.
 *
 * ASKED AGAIN, it hands back what it answered and walks no list, for as long as nothing that it reads has
 * turned: the arrivals at the breakpoints, the steps of the telling, the piece, the stop, and whether the
 * record is still being worked out.
 */
export function breakNumber(): BreakNumber | null {
  const { run, motion } = useRun.getState()
  const stop = useRunDebug.getState().stopped
  const shapes = breakpoints()
  if (!run || !stop || stop.why !== 'breakpoint' || !shapes || !runStandsAtStop()) return null
  const list = arrivalsAt(run, runInternals.graph(), shapes)
  const beats = motion === 'beats' ? runInternals.beats() : null
  const only = onlyPiece()
  const working = runInternals.isWorking()
  const last = counted.get(run)
  if (last && last.list === list && last.arrivals === list.length && last.beats === beats && last.only === only && last.stop === stop && last.working === working) return last.said
  const halts = haltsNow(list, beats, only)
  const among = halts.findIndex(({ arrival, beat }) => beat === stop.beat && arrival.station === stop.station && arrival.item === stop.item && (beat !== null || arrival.time === stop.time))
  const said = among < 0 ? null : { which: among + 1, of: working ? null : halts.length }
  counted.set(run, { list, arrivals: list.length, beats, only, stop, working, said })
  return said
}

/** Basic's data flow, as far as a breakpoint asks: its engine's reader of arrivals, and its clock. */
interface FlowAsked {
  arrivedAt(shape: ID): Seconds | undefined
  readonly stats: { readonly time: Seconds }
}

/**
 * Basic's data flow, after a step it played (`advanceFlow` of src/sim/simStore.ts). Where a packet reached a
 * shape that has a breakpoint in that step (the first such shape, where the step reached several), the flow is
 * paused, by its own `pause`, and the stop is written, in that order: whoever acts on the stop finds the flow
 * standing. The shapes a step reached are those whose last arrival reads the clock as it stands after it.
 */
export function pauseFlowAtBreak(flow: FlowAsked, pause: () => void): void {
  if (!breakpoints()) return
  const { time } = flow.stats
  for (const shape of breakpointsHere(useDoc.getState().doc)) {
    if (flow.arrivedAt(shape) !== time) continue
    pause()
    useRunDebug.setState({ flowStopped: { shape, time } })
    return
  }
}

/** Basic's flow graph, as far as "can a packet arrive here" asks: the shapes that send by themselves, and where each shape's connectors lead. */
interface FlowGraphAsked {
  readonly sources: readonly ID[]
  readonly nodes: ReadonlyMap<ID, { readonly out: readonly ID[] }>
  readonly edges: ReadonlyMap<ID, { readonly to: ID }>
}

/** The shapes a packet of the flow can arrive at: every one a connector leads to, along the connectors, from a shape that sends. */
function reachedByPackets({ sources, nodes, edges }: FlowGraphAsked): ReadonlySet<ID> {
  const reached = new Set<ID>()
  const sent = new Set<ID>()
  const sending = [...sources]
  for (let from = sending.pop(); from !== undefined; from = sending.pop()) {
    if (sent.has(from)) continue
    sent.add(from)
    for (const connector of nodes.get(from)?.out ?? []) {
      const to = edges.get(connector)?.to
      if (to === undefined) continue
      reached.add(to)
      sending.push(to)
    }
  }
  return reached
}

/**
 * The breakpoints that Basic's data flow never pauses at, as the flow stands: one on a shape that no packet can
 * arrive at. The flow begins there, or no connector that carries it leads there from a shape that sends, or the
 * shape is in a diagram that is not open (the flow plays the open one). The flow's own packets are what is
 * asked: one that a script sends along a connector may still arrive at such a shape.
 */
export function breaksOutOfFlow(graph: FlowGraphAsked): Spot[] {
  const shapes = breakpoints()
  if (!shapes) return []
  const reached = reachedByPackets(graph)
  const open = useDoc.getState().doc.openDiagramId ?? null
  return [...shapes].filter((spot) => {
    const { diagramId, nodeId } = spotSaid(spot)
    return diagramId !== open || !reached.has(nodeId)
  })
}
