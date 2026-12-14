import { flushSync } from '@react-three/fiber'
import type { Object3D } from 'three'
import type { ID } from '../model/types'
import { useUI } from '../store/uiStore'
import type { PixelSize } from './capture'

/**
 * A picture of chosen shapes alone: the shapes, the connectors and the loops between them, and nothing else of
 * the drawing. What its size is, and how the stage is drawn for it and left as it was found.
 */

/** The part of such a picture's longer side that is left free on each of its four sides. */
export const ALONE_MARGIN = 0.05

/** The least such a picture measures on its longer side, in pixels: enough to read on a slide. */
export const ALONE_LEAST_SIDE = 1200

/** The group of the scene that holds the sheets, the names of the layers and the grid (scene/LayerSheets.tsx). */
export const SHEETS_GROUP = 'layer-sheets'

/**
 * The size of a picture of what stands on the stage in a box of `onStage` pixels, drawn `scale` times as large:
 * the box with the same margin on its four sides, grown where it would be too small to read on a slide. Pure.
 */
export function aloneSize(onStage: PixelSize, scale: number): PixelSize {
  const width = onStage.width * scale
  const height = onStage.height * scale
  const longer = Math.max(width, height) / (1 - 2 * ALONE_MARGIN)
  const margin = longer * ALONE_MARGIN
  const grown = Math.max(1, ALONE_LEAST_SIDE / longer)
  return { width: (width + 2 * margin) * grown, height: (height + 2 * margin) * grown }
}

/**
 * Draws with the chosen shapes alone on the stage, and leaves the stage as it was found before it returns.
 *
 * What is not chosen goes out by the one rule of "show only" (store/selectors.ts): the set is laid in the
 * store, held as a story holds its own, of which nothing speaks. Shapes that go out of sight cannot stay
 * selected, pointed at or edited (store/sync.ts), so those go back with the set: the very values that were found.
 * The sheets, the names of the layers and the grid are one group of the scene, left out for the drawing.
 *
 * Nothing is awaited between the laying and the putting back. So no frame of the page and no timer ever sees
 * the chosen set: no bar, no status line and no screen reader says it, and no other window or server is told.
 */
export function drawnAlone(only: readonly ID[], scene: Object3D, draw: () => void): void {
  const { shownNodeIds, shownBy, selection, hoveredNodeId, hoveredEdgeId, editing, pickedHomeLoopId } = useUI.getState()
  const sheets = scene.getObjectByName(SHEETS_GROUP)
  const sheetsShown = sheets?.visible ?? true
  try {
    flushSync(() => useUI.setState({ shownNodeIds: [...only], shownBy: 'story' }))
    if (sheets) sheets.visible = false
    draw()
  } finally {
    if (sheets) sheets.visible = sheetsShown
    flushSync(() => useUI.setState({ shownNodeIds, shownBy, selection, hoveredNodeId, hoveredEdgeId, editing, pickedHomeLoopId }))
  }
}
