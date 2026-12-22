import type { ArchDocument, CameraPose, Projection } from '../model/types'
import { sameRest } from './takeLooking'
import type { LookRest, TakeHead } from './takeLooking'

/**
 * A take: what was recorded on the canvas between a press on Record and Stop. It is a log, not pictures: the
 * drawing at the press and then, each with its milliseconds from the press, every state the drawing came to,
 * every pose of the camera, and every change of the way of looking: between the flat view and 3D, of the phase
 * in hand, of show only and of the layers in focus. The states are the documents
 * themselves as they stood on the stage (with the diagram that was open and the way into it), so nothing is
 * copied and nothing is worked out again when a take is played. No key, no text of a field, no element of the
 * page and no sound are in it.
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
}

/**
 * The last of a track that stood at `ms`, found by halving: the count of entries read grows with the logarithm
 * of the track's length. `looked` is told of every entry that is read.
 */
function lastAt<T>(track: ReadonlyArray<At<T>>, ms: number, looked?: () => void): T | undefined {
  let low = 0
  let high = track.length
  while (low < high) {
    const middle = (low + high) >> 1
    looked?.()
    if (track[middle].ms <= ms) low = middle + 1
    else high = middle
  }
  return low === 0 ? undefined : track[low - 1].is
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
