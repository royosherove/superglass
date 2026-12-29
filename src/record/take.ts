import type { ArchDocument, CameraPose, ID, Projection, Selection } from '../model/types'
import type { LayerStrength } from '../scene/layerDive'
import type { FlowSnapshot } from '../sim/engine'
import type { Hover } from '../store/canvasToolsHidden'
import type { CardNoted } from './takeCard'
import { sameRest } from './takeLooking'
import type { LookRest, TakeHead } from './takeLooking'
import type { ModelNoted } from './takeModel'

/**
 * A take: what was recorded on the canvas between a press on Record and Stop. It is a log, not pictures: the
 * drawing at the press and then, each with its milliseconds from the press, every state the drawing came to,
 * every pose of the camera, and every change of the way of looking: between the flat view and 3D, of the phase
 * in hand, of show only and of the layers in focus. The states are the documents
 * themselves as they stood on the stage (with the diagram that was open and the way into it), so nothing is
 * copied and nothing is worked out again when a take is played. No key, no text of a field, no element of the
 * page and no sound are in it.
 *
 * Of the pointer a take holds where a hand moved it over the canvas and whether a button was down: what a film
 * may show as a drawn arrow (./pointerMark.ts). Nothing of it changes what the stage shows.
 *
 * Of the data flow a take holds what drives it and no packet of its time: the run as it stood at the press,
 * whether it played, and what was asked of it since. The simulation gives the same packets for the same run
 * and the same asks (../sim/engine.ts), so a replay and every film show them as they flowed.
 *
 * Of the commands a take holds which were chosen while it ran: the id of each with its time, and whether a key
 * ran it (./takeCommands.ts). It holds no title, not the key, and nothing of the menu or the bar it was chosen
 * in. A take that is kept writes them as a track of its own (./takeWritten.ts).
 *
 * Of what a hand points at a take holds which shape and which connector were under the pointer, which loop was
 * picked and which loop the resting pointer lit: their ids at each change, or none (./takeHover.ts). It holds
 * no name, no text and no place.
 *
 * Pure: `stateAt` is the one place that says what a take shows at a time.
 */

/** A take ends by itself after this long. */
export const TAKE_MOST_MS = 10 * 60 * 1000
/** At the most this many states of the drawing, and this many poses of the camera, are taken in a second. */
export const TAKE_RATE = 30
/** The least time between two states, and between two poses, of one take. */
export const TAKE_GAP_MS = 1000 / TAKE_RATE

/**
 * How the stage is looked at: flat from above or in 3D, the projection of the 3D view, and the rest of looking
 * (./takeLooking.ts). A take that was made before the rest was noted has none: it is played without it.
 */
export interface TakeLook {
  readonly flat: boolean
  readonly projection: Projection
  readonly rest?: LookRest
}

/** At the most this many controls of the data flow are in one take: ten for each second of the longest take. */
export const TAKE_CONTROLS_MOST = (TAKE_MOST_MS / 1000) * 10

/**
 * One thing that was asked of the data flow: Play, Pause, Stop, or a burst. A burst names the shapes it was
 * sent from (none: every shape that sends) and whether it was sent while the flow stood, to travel alone.
 */
export type FlowControl = { readonly kind: 'play' | 'pause' | 'stop' } | { readonly kind: 'burst'; readonly from: readonly ID[]; readonly alone: boolean }

/** What drives the data flow of a take. The speed of the flow is a setting of the drawing: the states hold it. */
export interface TakeFlow {
  /** The run as the simulation handed it out at the press; null where nothing had flowed yet. */
  readonly run: FlowSnapshot | null
  /** Whether the flow played at the press. */
  readonly playing: boolean
  /** In the order of their time. */
  readonly controls: ReadonlyArray<At<FlowControl>>
}

/**
 * Where the pointer was over the canvas: two shares of the box of the stage, from its left edge and from its
 * top, each from 0 to 1, and whether a button was down.
 */
export interface PointerPlace {
  readonly x: number
  readonly y: number
  readonly down: boolean
}

/** At the most this many entries of the pointer are in one take: `TAKE_RATE` a second, and one at the press. */
export const TAKE_POINTER_MOST = (TAKE_MOST_MS / 1000) * TAKE_RATE + 1

/** A command that was chosen: its id as the registry of commands holds it, and whether a key ran it. */
export interface TakeCommand {
  readonly id: string
  readonly byKey: boolean
}

/** The flow of a take that holds none: nothing flows. */
export const STILL_FLOW: TakeFlow = { run: null, playing: false, controls: [] }

/** What stood from `ms` after the press. */
export interface At<T> {
  readonly ms: number
  readonly is: T
}

export interface Take {
  /** The theme and whether names were readable at the press. None in a take that was made before they were noted. */
  readonly head?: TakeHead
  /** The drawing at the press. */
  readonly drawing: ArchDocument
  /** The camera at the press; null where the stage had none. */
  readonly pose: CameraPose | null
  /** The way of looking at the press. */
  readonly look: TakeLook
  /** Each in the order of its time. */
  readonly states: ReadonlyArray<At<ArchDocument>>
  readonly poses: ReadonlyArray<At<CameraPose>>
  readonly looks: ReadonlyArray<At<TakeLook>>
  /** What drove the data flow. None in a take that was made before it was noted: its flow stands still. */
  readonly flow?: TakeFlow
  /**
   * Where a hand moved the pointer over the canvas, in the order of its time, in whole milliseconds; null from
   * where it left the canvas. None in a take in which no hand moved over the canvas, and in one that was made
   * before the pointer was noted.
   */
  readonly pointer?: ReadonlyArray<At<PointerPlace | null>>
  /**
   * What was selected, in the order of its time, in whole milliseconds: the shapes and the connectors, as the
   * store held them. None in a take in which nothing was ever selected, and in one that was made before the
   * selection was noted (./takeSelected.ts reads it).
   */
  readonly selection?: ReadonlyArray<At<Selection>>
  /**
   * The commands that were chosen, in the order of their time, in whole milliseconds (./takeCommands.ts reads
   * it). None in a take in which no command was chosen, and in one that was made before they were noted.
   */
  readonly commands?: ReadonlyArray<At<TakeCommand>>
  /**
   * The shape, the connector and the band of a Sankey under the pointer, the picked loop and the loop that the
   * resting pointer lit, in the order of their time, in whole milliseconds (./takeHover.ts reads it). None in a take in which nothing
   * came under the pointer and no loop was picked or lit, and in one that was made before they were noted.
   */
  readonly hover?: ReadonlyArray<At<Hover>>
  /**
   * The layer in hand at the press and at each change, in the order of their time, in whole milliseconds
   * (./takeLayer.ts reads it). None in a take that was made before it was noted.
   */
  readonly layer?: ReadonlyArray<At<ID>>
  /**
   * The card that stood, how, and the neighbour that was pointed at in it, in the order of their time, in whole
   * milliseconds; null from where no card stood (./takeCard.ts). One entry of nothing where something came under
   * the pointer and no card ever stood. None in a take in which nothing did, and in one that was made before it
   * was noted.
   */
  readonly card?: ReadonlyArray<At<CardNoted | null>>
  /**
   * The shape over which the small 3D model stood and whether it was in hand, in the order of their time, in whole
   * milliseconds; null from where none stood (./takeModel.ts). One entry of nothing, and none, as the card's.
   */
  readonly model?: ReadonlyArray<At<ModelNoted | null>>
  /**
   * How strong each layer was drawn, at the press and at each change, in the order of their time, in whole
   * milliseconds: the layers that were not simply whole (./takeStrength.ts reads it). None in a take that a script
   * made, in one that met a bound of the track, and in one that was made before it was noted.
   */
  readonly strengths?: ReadonlyArray<At<readonly LayerStrength[]>>
  /** From the press to Stop, in milliseconds. */
  readonly length: number
  /** It ended by itself at `TAKE_MOST_MS`. */
  readonly full: boolean
}

/** What a take shows at one time. */
export interface TakeMoment {
  readonly state: ArchDocument
  readonly pose: CameraPose | null
  readonly look: TakeLook
  readonly flow: FlowMoment
}

/** The data flow of a take at one time: whether it plays, and how many of the take's controls it was given by then. */
export interface FlowMoment {
  readonly playing: boolean
  readonly given: number
}

/**
 * How many entries of a track stood at `ms`, found by halving: the count of entries read grows with the
 * logarithm of the track's length. `looked` is told of every entry that is read.
 */
export function countAt<T>(track: ReadonlyArray<At<T>>, ms: number, looked?: () => void): number {
  let low = 0
  let high = track.length
  while (low < high) {
    const middle = (low + high) >> 1
    looked?.()
    if (track[middle].ms <= ms) low = middle + 1
    else high = middle
  }
  return low
}

/** The last of a track that stood at `ms`. */
function lastAt<T>(track: ReadonlyArray<At<T>>, ms: number, looked?: () => void): T | undefined {
  const count = countAt(track, ms, looked)
  return count === 0 ? undefined : track[count - 1].is
}

/** Whether the flow plays after a control. A burst leaves it as it found it: playing, unless the burst travelled alone. */
export function playsAfter(control: FlowControl): boolean {
  return control.kind === 'burst' ? !control.alone : control.kind === 'play'
}

/** The flow `ms` after the press: its last control says whether it plays, and before the first the press does. */
function flowAt(flow: TakeFlow, ms: number, looked?: () => void): FlowMoment {
  const given = countAt(flow.controls, ms, looked)
  return { playing: given === 0 ? flow.playing : playsAfter(flow.controls[given - 1].is), given }
}

/**
 * What the take shows `ms` after the press: before its first change what stood at the press, between two changes
 * the earlier one, after its last change the last. `looked` is told of every entry of the take that is read.
 */
export function stateAt(take: Take, ms: number, looked?: () => void): TakeMoment {
  return {
    state: lastAt(take.states, ms, looked) ?? take.drawing,
    pose: lastAt(take.poses, ms, looked) ?? take.pose,
    look: lastAt(take.looks, ms, looked) ?? take.look,
    flow: flowAt(take.flow ?? STILL_FLOW, ms, looked),
  }
}

export function samePose(a: CameraPose, b: CameraPose): boolean {
  return a.projection === b.projection && a.zoom === b.zoom && a.position.every((value, at) => value === b.position[at]) && a.target.every((value, at) => value === b.target[at])
}

export function sameLook(a: TakeLook, b: TakeLook): boolean {
  return a.flat === b.flat && a.projection === b.projection && sameRest(a.rest, b.rest)
}

/** A length of time as a take says it: minutes and two digits of seconds, "0:12". */
export function timeSaid(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
