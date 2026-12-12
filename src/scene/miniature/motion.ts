/*
 * How the small model moves, by the clock: every answer is of a time in milliseconds, so a stage that draws two
 * frames in a movement still ends it on time, and a turn keeps its pace whatever the frames are. `lessMotion` is true where the system asks for less motion and
 * where the movement began after a slow frame of the stage: then every movement is done in one frame.
 */
import { easeOut, easeOutBack } from '../liveChanges'
import { partWay } from './place'
import type { DrawnAt } from './place'
import { GO_MS, GROW_MS, POP_MS, SLOW_FRAME_MS, SPECK, TURN_MS, TURN_RESTS_MS, TURN_STEP_MS, TURN_STEP_OF_FRAME } from './measures'

/** Whether a frame of the stage that took this long was slow. */
export const slowFrame = (took: number): boolean => took > SLOW_FRAME_MS

/**
 * How large the model is `ms` after it began to come, in its own sizes: it swells from a speck, a little past
 * its size and back. Null once it is whole: it stands, and the pop needs no further frame.
 */
export function popSize(ms: number, lessMotion: boolean): number | null {
  return lessMotion || ms >= POP_MS ? null : Math.max(SPECK, easeOutBack(Math.max(0, ms) / POP_MS))
}

/** How large the model is `ms` after it began to go: it shrinks to a speck, faster toward the end. Null once it is off the stage. */
export function goSize(ms: number, lessMotion: boolean): number | null {
  if (lessMotion || ms >= GO_MS) return null
  const part = Math.max(0, ms) / GO_MS
  return Math.max(SPECK, 1 - part * part)
}

/** Whether the model turns: once it has come whole (`popSize` answers null), and never where less motion is asked. */
export const turns = (pop: number | null, lessMotion: boolean): boolean => pop === null && !lessMotion

/**
 * How long the model has turned once a step is drawn `since` milliseconds after the step before it. The time is
 * a sum: a step that comes after a gap (the page was hidden, the turn rested, a frame was late) adds no more
 * than a slow frame takes, so the model turns on from the angle it had.
 */
export const turnedAfter = (turned: number, since: number): number => turned + Math.min(Math.max(0, since), SLOW_FRAME_MS)

/**
 * The angle of a model that has turned for `turned` milliseconds, in radians about its upright axis: at an even
 * pace, clockwise as seen from above, so the angle falls (the sign of `nodeRotationY`, src/model/geometry.ts).
 */
export const turnAngle = (turned: number): number => (-2 * Math.PI * turned) / TURN_MS

/**
 * How long after a frame of the stage has ended the turn asks for its next step, where that frame took `took`
 * milliseconds of the main thread: so the turn takes a quarter of the main thread at the most.
 */
export const nextStepIn = (took: number): number => Math.max(TURN_STEP_MS - took, TURN_STEP_OF_FRAME * took)

/** Whether the turn rests: the pointer has not moved for this many milliseconds. */
export const turnRests = (sinceMoved: number): boolean => sinceMoved >= TURN_RESTS_MS

/** Whether a step is this model's last: its frame was slow, as was the frame of the step before it. */
export const lastStep = (took: number, tookBefore: number): boolean => slowFrame(took) && slowFrame(tookBefore)

/**
 * How far the model is grown toward its grown place, from 0 (small) to 1, `ms` after the pointer came onto it
 * or left it: from `from`, where it was at that moment, to `to`, slowing down, never past `to`.
 */
export function grownPart(from: number, to: number, ms: number, lessMotion: boolean): number {
  return lessMotion || ms >= GROW_MS ? to : from + (to - from) * easeOut(Math.max(0, ms) / GROW_MS)
}

/**
 * Where a model that took another side of its shape `ms` ago is drawn: on the straight way from where it was
 * drawn then (`from`) to its place in this frame (`to`), place, size and foot together, as far along as the
 * growth in hand is after that time (`grownPart`). Null once it stands at its place: the glide needs no further
 * frame. A slow frame does not end it early: a stage that draws few frames still ends it on time.
 */
export function glideAt(from: DrawnAt, to: DrawnAt, ms: number, lessMotion: boolean): DrawnAt | null {
  const part = grownPart(0, 1, ms, lessMotion)
  return part === 1 ? null : partWay(from, to, part)
}
