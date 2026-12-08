import { create } from 'zustand'
import type { Point } from '../../scene/overlay/menuTarget'
import { stageMiddle } from '../../scene/overlay/stageDom'

/**
 * Where the canvas's colour panel is open ("Choose a canvas colour…"), and the ways to open, move and close it.
 * This is all of the panel that the app loads at its start: the panel itself (./CanvasColourPanel.tsx) is a chunk
 * of its own, loaded when it is first asked for (./mount.tsx).
 */

interface CanvasColour {
  /** The point of the window the panel is open at; null while it is closed. */
  at: Point | null
}

export const useCanvasColour = create<CanvasColour>(() => ({ at: null }))

/** Opens the panel at the middle of the stage: where it stands when no click says where. Nothing without a stage. */
export function openCanvasColour(): void {
  const at = stageMiddle()
  if (at) useCanvasColour.setState({ at })
}

/** Puts the open panel where the canvas was right-clicked; a closed one stays closed. */
export function moveCanvasColour(at: Point): void {
  if (useCanvasColour.getState().at) useCanvasColour.setState({ at })
}

export function closeCanvasColour(): void {
  useCanvasColour.setState({ at: null })
}
