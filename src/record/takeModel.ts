import type { ID } from '../model/types'

/**
 * The small 3D model of a take: over which shape one stood while the take was made, and whether it was in hand
 * (the track `model` of ./take.ts, which the recorder notes; ./takeStanding.ts holds the track). A model that
 * begins to shrink away stands no more. Nothing is drawn from it yet. Pure.
 */

export interface ModelNoted {
  readonly shape: ID
  /** The pointer is on the model, or has not yet left the box of the grown one. */
  readonly inHand: boolean
}

export function sameModel(a: ModelNoted, b: ModelNoted): boolean {
  return a.shape === b.shape && a.inHand === b.inHand
}
