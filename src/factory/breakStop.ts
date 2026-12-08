import type { FactoryRun, ID, Seconds } from '../model/types'
import { arrivalsAt, arrivalsOfBeat, nextArrival } from '../runDebug/arrivals'
import type { Arrival } from '../runDebug/arrivals'
import { pieceInHand } from '../runDebug/inHand'
import { useDoc } from '../store/docStore'
import { breakpointsNow, notePlayedOn, standsAtStop, useRunDebug } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import type { Beat } from './engine'
import { runInternals, useRun } from './runStore'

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
 */

/** The arrival the clock stopped for in the frame being worked out: it becomes the stop when the playhead stands at it (`tookBreak`). */
let pending: Arrival | null = null
/** The step the clock last asked about: a step answers once, however long the telling rests on it. Null: none yet. */
let asked: number | null = null
/** The first moment of a run that goes in time: no moment is before it. */
const RUN_BEGINS: Seconds = 0
/** The run the clock stopped at the first moment of, until the clock next plays it: that play goes on from the stop (`arrivalInFrame`). */
let stoodAtStart: FactoryRun | null = null

/** The breakpoints that stop a run now; null for none. */
function breakpoints(): ReadonlySet<ID> | null {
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
export function breaksOutOfTelling(): ID[] {
  const shapes = breakpoints()
  if (!shapes || useRun.getState().motion !== 'beats') return []
  const met = new Set(runInternals.beats().flatMap((beat) => arrivalsIn(beat).map((arrival) => arrival.shape)))
  return [...shapes].filter((id) => !met.has(id))
}

/**
 * The breakpoints that a run in time never stops at: those no work arrives at in its whole record (a shape the
 * scenario in hand sends no work to, one that only lends what a step runs on). None while the record is still
 * being worked out, where work may yet arrive, and none in a telling, which has its own (`breaksOutOfTelling`).
 */
export function breaksOutOfRun(): ID[] {
  const shapes = breakpoints()
  const { run, motion } = useRun.getState()
  if (!shapes || !run || motion !== 'time' || runInternals.isWorking()) return []
  const met = new Set(arrivalsAt(run, runInternals.graph(), shapes).map((arrival) => arrival.shape))
  return [...shapes].filter((id) => !met.has(id))
}

/** Writes the stop: the arrival, and where the playhead stands now. */
function stopFor(arrival: Arrival): void {
  const { run, motion } = useRun.getState()
  if (!run) return
  const { head } = runInternals
  const { station, shape, scope, item, does } = arrival
  useRunDebug.setState({ stopped: { run, time: head.time, beat: motion === 'beats' ? head.beat : null, station, shape, scope, case: arrival.case, item, does, why: 'breakpoint' } })
}

/**
 * The arrival at a breakpoint that a frame of a run in time stops for, playing from one moment to another: the
 * first after `from` (never AT it: the play that goes on from a stop does not stop there again).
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

/**
 * Puts the playhead at the next arrival at a breakpoint and stops there, playing nothing: in steps on the next
 * step that shows one, at rest. False, with nothing moved, when no work arrives at one after this moment.
 */
export function goToNextBreak(): boolean {
  const run = useRun.getState()
  run.ensure()
  const { head } = runInternals
  if (useRun.getState().motion === 'time') {
    const arrival = arrivalAfter(head.time, runInternals.limit())
    if (!arrival) return false
    run.pause()
    run.seek(arrival.time)
    stopFor(arrival)
    return true
  }
  const beats = runInternals.beats()
  for (let index = head.beat + 1; index < beats.length; index++) {
    const arrival = arrivalOfBeat(index)
    if (!arrival) continue
    run.pause()
    run.seekBeat(index)
    stopFor(arrival)
    return true
  }
  return false
}

/** True while the run on the stage stands at the last stop (`standsAtStop`, with the playhead's own values handed in). */
export function runStandsAtStop(): boolean {
  const { head } = runInternals
  return standsAtStop(useRun.getState().run, head.time, head.beat)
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
  const shapes = breakpoints()
  if (!shapes) return
  const { time } = flow.stats
  for (const shape of shapes) {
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
export function breaksOutOfFlow(graph: FlowGraphAsked): ID[] {
  const shapes = breakpoints()
  if (!shapes) return []
  const reached = reachedByPackets(graph)
  return [...shapes].filter((id) => !reached.has(id))
}
