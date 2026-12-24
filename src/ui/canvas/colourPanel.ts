import { create } from 'zustand'
import type { Point } from '../../scene/overlay/menuTarget'
import { stageMiddle } from '../../scene/overlay/stageDom'

/**
 * Where the canvas's two colour panels are open ("Choose a canvas colour…" and "Grid colour…"), and the ways to
 * open, move and close them. This is all of the panels that the app loads at its start: each panel itself
 * (./CanvasColourPanel.tsx, ./GridColourPanel.tsx) is a chunk of its own, loaded when it is first asked for
 * (./mount.tsx). One of the two is open at a time: opening one closes the other.
 */

interface PanelPlace {
  /** The point of the window the panel is open at; null while it is closed. */
  at: Point | null
}

export const useCanvasColour = create<PanelPlace>(() => ({ at: null }))
export const useGridColour = create<PanelPlace>(() => ({ at: null }))

/** Opens the panel at the middle of the stage: where it stands when no click says where. Nothing without a stage. */
export function openCanvasColour(): void {
  const at = stageMiddle()
  if (!at) return
  closeGridColour()
  useCanvasColour.setState({ at })
}

/** Puts the open panel where the canvas was right-clicked; a closed one stays closed. */
export function moveCanvasColour(at: Point): void {
  if (useCanvasColour.getState().at) useCanvasColour.setState({ at })
}

export function closeCanvasColour(): void {
  useCanvasColour.setState({ at: null })
}

/** Opens the panel of the grid's colour at the middle of the stage. Nothing without a stage. */
export function openGridColour(): void {
  const at = stageMiddle()
  if (!at) return
  closeCanvasColour()
  useGridColour.setState({ at })
}

/** Puts the open panel of the grid's colour where the canvas was right-clicked; a closed one stays closed. */
export function moveGridColour(at: Point): void {
  if (useGridColour.getState().at) useGridColour.setState({ at })
}

export function closeGridColour(): void {
  useGridColour.setState({ at: null })
}

/** Closes whichever of the two is open: for what opens with no press beside a panel to close it. */
export function closeColourPanels(): void {
  closeCanvasColour()
  closeGridColour()
}
