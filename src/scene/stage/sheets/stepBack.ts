import type { ID } from '../../../model/types'
import { DIMMED_OPACITY } from '../../nodes/constants'
import { stageView } from '../viewState'
import { wallClock } from './wallClock'

/**
 * The other layers step back for a moment when a layer is asked for in the flat view, so that a whole
 * factory can be built from the keyboard, across its layers as well.
 *
 * In the flat view the layers lie on one another and no sheet lights up, so `[` and `]` changed nothing on the
 * stage. Now every layer but the one in hand goes to the share of itself that a layer out of focus is drawn at,
 * stays there and comes back: it says where the next shape will go AND which shapes stand there already.
 *
 * The curve is pure; the one step that is running is kept here, as ./pulse.ts keeps its pulse, and the dive
 * reads it for every layer in every frame (`presenceOpacity` of scene/layerDive.ts). It lowers how strongly a
 * layer's content is drawn and nothing else: no layer becomes a ghost by it, so the signs, badges and names of
 * the others stay and their shapes answer the pointer. Times `stageView.flat`: in 3D the layer's sheet speaks
 * and nothing steps back.
 */

/** The step, in milliseconds: the others go back, stay there, and come again. */
export const STEP_BACK = { goes: 150, stays: 900, returns: 300 } as const

/** How long the whole step lasts, in milliseconds. */
export const STEP_BACK_MS = STEP_BACK.goes + STEP_BACK.stays + STEP_BACK.returns

/**
 * How far the others have stepped back `elapsed` milliseconds after the step began: 0 (not at all) up to 1 (all
 * the way) and back to 0. Pure. `atOnce`, for a person who asked for reduced motion: all the way from the first
 * moment to the last, there and back with nothing in between.
 */
export function stepBackDepth(elapsed: number, atOnce = false): number {
  if (!(elapsed >= 0) || elapsed >= STEP_BACK_MS) return 0
  if (atOnce) return 1
  if (elapsed < STEP_BACK.goes) return elapsed / STEP_BACK.goes
  return Math.min(1, (STEP_BACK_MS - elapsed) / STEP_BACK.returns)
}

/** The step that is running, if any: the layer the others step back for, when it began, and whether it is at once. */
let running: { layerId: ID; at: number; atOnce: boolean } | null = null

/** The others begin to step back for this layer (a step before it, if it was still running, is over). */
export function startStepBack(layerId: ID, atOnce: boolean, now: number = wallClock()): void {
  running = { layerId, at: now, atOnce }
}

/** Ends the step that is running, at once: every layer is drawn whole. */
export function endStepBack(): void {
  running = null
}

/**
 * Ends the step that is running unless it is for this layer, the one in hand. The others step back for the layer
 * in hand and for no other: once another layer is in hand by a way that asked for no step (the selection led
 * there, the layer in hand went away, another drawing came onto the stage), the layer that stepped back may be
 * the very one in hand, so every layer is drawn whole at once.
 */
export function keepStepBackFor(layerInHand: ID): void {
  if (running?.layerId !== layerInHand) running = null
}

/** The step that is running at this time, or null: one whose time is up is over. */
function stepAt(now: number): typeof running {
  if (running && now - running.at >= STEP_BACK_MS) running = null
  return running
}

/** True while a step is running: whoever draws the stage keeps frames coming. Cheap: call it every frame. */
export function isSteppingBack(now: number = wallClock()): boolean {
  return stepAt(now) !== null
}

/**
 * The share of itself that a layer's content is drawn at right now: 1 with no step running, for the layer the
 * others step back for, and in 3D; down to the share of a layer out of focus for every other layer in the flat
 * view. Cheap: call it every frame.
 */
export function stepBackShare(layerId: ID, now?: number): number {
  if (running === null || running.layerId === layerId) return 1
  const at = now ?? wallClock()
  const step = stepAt(at)
  return step ? 1 - (1 - DIMMED_OPACITY) * stepBackDepth(at - step.at, step.atOnce) * stageView.flat : 1
}
