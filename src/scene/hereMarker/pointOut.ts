import type { ID } from '../../model/types'
import { invalidate } from '../bridge'

/**
 * The one door by which another part of the app marks a shape with the marker of what is selected: the small
 * map on a shape's card points out the neighbour the pointer rests on (src/ui/neighbours), so that a person
 * sees where that shape is on the drawing. A shape pointed out bears the marker before a shape a going has
 * just shown and before the selection (src/hereMarker/place.ts `bearerOf`); the selection stays as it is, and
 * `pointOut(null)` gives the marker back to it.
 *
 * Held here and in no store: it is of this window's moment, as the pointer's place is. Nothing of it is saved
 * or undone, and no agent sees it.
 */
let pointed: ID | null = null

/** Points a shape out, or (null) at none any more. The stage is drawn once more: nothing else asks a frame for it. */
export function pointOut(id: ID | null): void {
  if (id === pointed) return
  pointed = id
  invalidate()
}

/** The shape pointed out now. */
export const pointedOut = (): ID | null => pointed
