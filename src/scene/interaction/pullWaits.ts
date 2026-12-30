import type { ID, Vec2 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import type { PlacingSpec } from '../../store/uiStore'
import { addConnectedCopy, addConnectedPick, layerLetGoOn } from './create'
import type { DotSide } from './dots'
import { useVisuals } from './visuals'

/**
 * A new connector that was pulled out of a connection dot and let go on empty space waits here for the shape it
 * will lead to. The list of shapes opens beside the place (src/ui/CommandPalette.tsx) and the connector stays
 * drawn as it was let go for as long as that list stands. A pick lands its shape there, joined by the connector;
 * closing the list makes nothing.
 */

/** A pull that was let go on empty space. */
export interface WaitingPull {
  /** The shape the connector was pulled out of. */
  sourceId: ID
  /** The side whose dot was pulled. */
  side: DotSide
  /** Where the new shape goes, on the page: on the source's layer, or on the one in whose part of the page it lies (`layerLetGoOn`). */
  at: Vec2
  /** Where the pointer let go, on the page: the list opens beside it. */
  page: { x: number; y: number }
  /** Where the pull began on the page, at the dot: the list stands on the far side of `page` from it. */
  from: { x: number; y: number }
}

let waiting: WaitingPull | null = null

/** The pull that waits for its shape; null when none does. */
export function waitingPull(): WaitingPull | null {
  return waiting
}

/** Keeps the pull, drawn as it is, and opens the list of shapes for it. */
export function askWhichShape(pull: WaitingPull): void {
  waiting = pull
  useUI.getState().openDialog('palette')
}

// The pull waits no longer than its list stands: closed by a pick or without one, the drawn connector goes.
useUI.subscribe((ui) => {
  if (!waiting || ui.dialog === 'palette') return
  waiting = null
  useVisuals.setState({ connection: null, pulled: null })
})

/** The list's first row: a shape like the source where the pull was let go, as letting go alone once made it. */
export function landSameAgain(pull: WaitingPull): ID | null {
  return addConnectedCopy(pull.sourceId, pull.side, pull.at, layerLetGoOn(pull.sourceId, pull.at))
}

/** Any other row: the shape that was picked, where the pull was let go, joined by the pulled connector. */
export function landPicked(pull: WaitingPull, spec: PlacingSpec): ID | null {
  return addConnectedPick(pull.sourceId, pull.side, pull.at, spec)
}
