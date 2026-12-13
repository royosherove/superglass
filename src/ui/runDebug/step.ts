import { revealNodes } from '../../commands/context'
import { getCommand, onCommandRan, runCommand, shortcutLabel } from '../../commands/registry'
import { factoryGraph, playhead, runBeats, runReader, stageScope, useRun } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import type { Beat, FactoryGraph } from '../../factory/engine'
import { showDiagram } from '../../factory/runStore'
import { capital, shapeName } from '../../factory/story/captions'
import type { FactoryRun, StationId } from '../../model/types'
import { pieceInHand } from '../../runDebug/inHand'
import { standsAt, stopFor } from '../../runDebug/moves'
import type { Move, Place } from '../../runDebug/moves'
import { steppingOf, stopsOfBeats } from '../../runDebug/stops'
import type { Stop } from '../../runDebug/stops'
import { workInSentence } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { playFirstOrInStory, playStartsNoRunHere } from '../factory/picture/actions'
import { say, unsay } from './said'
import { cardComesWithAStep } from './shown'
import { beginsHere, goesInByHops, isDone, NO_PIECE, NOTHING_TO_STEP_OUT_OF, playFirst, runEndsHere, storyDoesNotTell } from './words'

/**
 * Stepping a piece of work through the run on the stage, as a debugger steps through code: what the four step
 * commands do, and why one cannot be done. It reads the stores, asks the one list of stops (src/runDebug/
 * stops.ts) and the one place a move is decided (moves.ts), and moves the playhead through what the run store
 * exports. No view decides a step a second time.
 *
 * IN TIME a step lands at once: the playhead is put at the stop's moment and the stop is written to
 * `useRunDebug.stopped` with the reason 'step', so that the picture is the record's and the work stands AT its
 * shape, and the stage goes to the stop's diagram. IN STEPS the playhead goes to the stop's step and the stage
 * goes by itself; a step forward is seen gliding in where the step before it is told in the same diagram.
 */

/** The piece of work in hand (`pieceInHand`: one answer for the ring, the breakpoints and the card); null for none. */
export function pieceNow(): number | null {
  const { followCase, part, run } = useRun.getState()
  return pieceInHand(followCase, part, run)
}

/** The stops of the telling's steps as they were last read: the same list until the steps, the record or the graph are others. */
let told: { beats: readonly Beat[]; run: FactoryRun; graph: FactoryGraph; stops: readonly Stop[] } | null = null

function stopsOfTelling(run: FactoryRun, graph: FactoryGraph): readonly Stop[] {
  const beats = runBeats()
  if (!told || told.beats !== beats || told.run !== run || told.graph !== graph) told = { beats, run, graph, stops: stopsOfBeats(beats, run, graph) }
  return told.stops
}

/** The stop a step in time wrote while the stage was in another diagram: until the stage shows that diagram, the next step is taken from there. */
let onItsWay: RunStop | null = null

/** The diagram the run is stepped in: the one on the stage, or the one the last step asked for while the stage is still on its way to it. */
function scopeNow(): StationId {
  const here = stageScope()
  if (onItsWay !== null && (here === onItsWay.scope || useRunDebug.getState().stopped !== onItsWay || !runStandsAtStop())) onItsWay = null
  return onItsWay?.scope ?? here
}

/** What a step reads at this moment: the piece of work in hand, its stops, and where the run stands among them. */
interface SteppingNow {
  piece: number
  stops: readonly Stop[]
  place: Place
}

/** The stepping of the piece of work in hand; null with no run, and with no piece in hand. */
export function steppingNow(): SteppingNow | null {
  const { run, motion, beat } = useRun.getState()
  const reader = runReader()
  const piece = pieceNow()
  if (!run || !reader || piece === null) return null
  const graph = factoryGraph()
  // A step of the telling is shown in its own diagram, and the stage goes there by itself.
  if (motion === 'beats') return { piece, stops: stopsOfTelling(run, graph), place: { at: beat, scope: runBeats()[beat]?.scope ?? stageScope() } }
  return { piece, stops: steppingOf(run, graph, reader, piece).stops, place: { at: playhead().time, scope: scopeNow() } }
}

/** True where a step can take a piece of work in hand by itself: a run of many pieces has one on its record (`run.follow` chooses which). */
export function canTakeOne(): boolean {
  return useRun.getState().part === 'load' && (runReader()?.cases().length ?? 0) > 0
}

/** A piece of work as a sentence calls it: by its label, or as its kind is written with its number ("pull request 12"). */
function workSaid(piece: number): string {
  const reader = runReader()
  const listed = reader?.cases().find((work) => work.case === piece)
  const labelled = (reader?.caseOf(piece).items.find((item) => item.id === piece)?.label?.trim() ?? '') !== ''
  return workInSentence(listed?.name ?? 'this piece of work', listed?.number ?? 0, labelled, factoryGraph().kinds.values())
}

/** The shape the run stands at whose diagram the telling does not go into from here; null where Step into goes on as told. */
function untoldInside({ stops, place }: SteppingNow, next: Stop): StationId | null {
  if (useRun.getState().motion !== 'beats') return null
  const at = standsAt(stops, place)
  if (!at || factoryGraph().stations.get(at.station)?.inner === undefined) return null
  return next.scope === at.station || next.scope.startsWith(`${at.station}/`) ? null : at.station
}

/** True in Story, whose telling a step never leaves: the other view of one piece of work, Build, follows the piece in. */
function keepsToTheTelling(): boolean {
  return useUI.getState().factoryView === 'story'
}

/** Why there is nothing more to step to after the last stop: the piece is done, or the record stops while it is still open. */
function nothingMore({ piece, stops, place }: SteppingNow): string {
  const last = stops.at(-1)
  if (!last) return NO_PIECE
  // The record says whether it ended: the steps of a telling have no stop for the end, and stand on its last shape.
  const ended = runReader()?.cases().find((work) => work.case === piece)?.ended ?? null
  if (ended !== null) return isDone(capital(workSaid(piece)))
  const at = standsAt(stops, place) ?? last
  return runEndsHere(workSaid(piece), shapeName(factoryGraph().stations.get(at.station)))
}

/** No run is on the stage: the key that plays one, or on a picture, where that key starts none, where its stories play. */
export function playFirstNow(): string {
  return playFirstOrInStory(playFirst(shortcutLabel('run.toggle')))
}

/** The steps that go on, as "Next step" does: on a picture with no run they are not grey, and their press says where its stories play. */
const GOES_ON: readonly Move[] = ['over', 'into']

/**
 * Why a step cannot be made right now, or undefined when it can: the ONE reading of it, for the command, the
 * card's button and the list of commands. With a run and no piece of work in hand the step takes one in hand
 * first (`step`), so nothing is in its way but a stage that is on the main diagram for Step out.
 */
export function whyNot(move: Move): string | undefined {
  if (!useRun.getState().run || !runReader()) return GOES_ON.includes(move) && playStartsNoRunHere() ? undefined : playFirstNow()
  if (move === 'out' && scopeNow() === '') return NOTHING_TO_STEP_OUT_OF
  const now = steppingNow()
  if (!now) return canTakeOne() ? undefined : NO_PIECE
  const next = stopFor(move, now.stops, now.place)
  if (next === null) return move === 'back' ? beginsHere(workSaid(now.piece)) : nothingMore(now)
  if (move !== 'into' || !keepsToTheTelling()) return undefined
  const untold = untoldInside(now, next)
  return untold === null ? undefined : storyDoesNotTell(shapeName(factoryGraph().stations.get(untold)))
}

/** The steps made so far: what waits for the stage to arrive belongs to the last one alone. */
let stepsMade = 0

/** Runs `act` once the stage shows a diagram (at once when it does), unless another step was made meanwhile. */
function whenStageShows(scope: StationId, act: () => void): void {
  const mine = ++stepsMade
  const there = (): boolean => stageScope() === scope && useUI.getState().diagramTransition === null
  if (there()) {
    act()
    return
  }
  const offs: Array<() => void> = []
  const look = (): void => {
    if (mine === stepsMade && !there()) return
    offs.forEach((off) => off())
    if (mine === stepsMade) act()
  }
  offs.push(useUI.subscribe(look), useDoc.subscribe(look))
}

/** In time: the playhead at the stop's moment, the stop written so that the work stands at its shape, the stage on its way to the stop's diagram. */
function landOnMoment(stop: Stop, piece: number): void {
  useRun.getState().seek(stop.at)
  const { run } = useRun.getState()
  const shape = factoryGraph().stations.get(stop.station)?.nodeId
  if (!run || shape === undefined) return
  const written: RunStop = { run, time: playhead().time, beat: null, station: stop.station, shape, scope: stop.scope, case: piece, item: piece, does: stop.what === 'ends' ? 'ends' : 'stays', why: 'step' }
  useRunDebug.setState({ stopped: written })
  if (stop.scope !== stageScope()) onItsWay = written
  showDiagram(stop.scope)
}

/**
 * In steps: the playhead on the stop's step. Forward, the step's own glide shows the work travelling in: from
 * the step before, where that one is told in the same diagram (through another diagram the stage would go in
 * and out again for a step that passes it). Back, and wherever less motion is asked, it lands at once.
 */
function landOnStep(stop: Stop): void {
  const state = useRun.getState()
  const before = stop.at - 1
  const seen = stop.at > state.beat && (before === state.beat || runBeats()[before]?.scope === stop.scope)
  if (!seen) {
    state.seekBeat(stop.at)
    return
  }
  if (before !== state.beat) state.seekBeat(before)
  state.stepForward()
}

/**
 * Does a step: the run pauses and stands at the stop. Then the stop's shape is in view: where the camera is
 * held it goes there by its hold; where the person has let it go, by the least move, and the hold stays off.
 */
function stepTo(stop: Stop, piece: number): void {
  const state = useRun.getState()
  state.pause()
  cardComesWithAStep()
  if (state.motion === 'beats') landOnStep(stop)
  else landOnMoment(stop, piece)
  const shape = factoryGraph().stations.get(stop.station)?.nodeId
  if (shape === undefined) return
  whenStageShows(stop.scope, () => {
    if (!useRun.getState().cameraHeld) revealNodes([shape])
  })
}

/** The scenario's own piece that Step into took in hand to go into a shape; null once it was let go again. */
let wentInWith: number | null = null

/**
 * Takes the scenario's own piece in hand so that its steps become its hops and a step goes into the shape,
 * the camera left as it is, and says so with the way back: "Back to the start" lets it go again.
 */
function followIn(piece: number, shape: StationId): void {
  const state = useRun.getState()
  const told = runBeats()[state.beat]
  // Its own hops, read before it is followed: the playhead goes to the moment of the one that brought the work
  // to the shape first. Following keeps the moment, so it lands there, and the stage goes to no other diagram
  // on the way (the telling's moment at a step told after the arrival is the one the work LEAVES the shape at).
  const hops = state.run ? (runReader()?.beats({ case: piece }) ?? []) : []
  const arrival = state.run ? arrivalToldBy(stopsOfBeats(hops, state.run, factoryGraph()), hops, shape, told?.start ?? state.time, told?.end ?? state.time) : undefined
  if (arrival) state.seek(hops[arrival.at].start)
  state.follow(piece, { camera: state.cameraHeld })
  wentInWith = piece
  cardComesWithAStep()
  // Several hops share the moment the work arrives: the playhead stands on the one that brings it to the shape, so that the next is the first shape inside.
  if (arrival) state.seekBeat(arrival.at)
  say(goesInByHops(workSaid(piece), shapeName(factoryGraph().stations.get(shape)), getCommand('run.restart')?.title ?? ''))
}

/**
 * The hop that brought the work to a shape, of the hops of a piece of work with their stops, for a step of the
 * telling that lasted from `start` to `end`: the one made in that step; where the step is told at the shape
 * after the work arrived there (a caption that moves nothing), the last one before it. So the press goes into
 * the visit the telling shows, also on a second lap.
 */
function arrivalToldBy(stops: readonly Stop[], hops: readonly Beat[], shape: StationId, start: number, end: number): Stop | undefined {
  const arrivals = stops.filter((stop) => stop.station === shape).map((stop) => ({ stop, at: hops[stop.at]?.start ?? -Infinity }))
  return (arrivals.find(({ at }) => at >= start && at <= end) ?? arrivals.findLast(({ at }) => at < start))?.stop
}

onCommandRan((id) => {
  if (id !== 'run.restart' || wentInWith === null) return
  if (useRun.getState().followCase === wentInWith) useRun.getState().follow(null)
  wentInWith = null
})

/** Says why a step was not made: a command's reason is written without a full stop, a message ends with one. */
function sayWhyNot(why: string): void {
  say(`${why}.`)
}

/**
 * What a step command runs. With no piece of work in hand it takes one in hand first, by `run.follow` and its
 * own choice (under the pointer, else the scenario's own, else the first). Step into at a shape whose inside
 * the telling's steps do not show, in Build: the scenario's own piece is followed, its steps become its hops,
 * and it goes in. Where there is nothing to step to after all, it says why.
 */
export function step(move: Move): void {
  unsay()
  const inTheWay = whyNot(move)
  if (inTheWay !== undefined) {
    sayWhyNot(inTheWay)
    return
  }
  if (pieceNow() === null) runCommand('run.follow')
  let now = steppingNow()
  let stop = now && stopFor(move, now.stops, now.place)
  const untold = now && stop && move === 'into' ? untoldInside(now, stop) : null
  // Only where the piece is not followed yet: its own hops are the steps already, and where they pass a shape's inside the step goes on.
  if (now && untold !== null && useRun.getState().followCase !== now.piece) {
    followIn(now.piece, untold)
    now = steppingNow()
    stop = now && stopFor(move, now.stops, now.place)
  }
  if (now && stop) stepTo(stop, now.piece)
  else sayWhyNot(whyNot(move) ?? NO_PIECE)
}
