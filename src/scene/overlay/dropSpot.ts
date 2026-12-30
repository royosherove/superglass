import { create } from 'zustand'
import { snap } from '../../model/geometry'
import { layerById, layerElevation } from '../../model/layers'
import type { ID, Vec2 } from '../../model/types'
import { MODEL_LIMITS } from '../../solid/model/limits'
import { drawnApart } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { layerOfPlace } from '../../store/partOfPage'
import { useUI } from '../../store/uiStore'
import { screenToPlane } from '../bridge'
import { mayStand } from './dropFiles'

/**
 * Where files that are held over the stage will stand: the point of the active layer under the pointer, which
 * the stage marks with a square (src/scene/interaction/view/DropSpot.tsx). The drop asks the same function for
 * its point, so a shape lands where the square was shown, and keeps the square until the first of the files
 * stands in it. The place is the window's alone: it is in no drawing, so nothing saves it, and the stage draws
 * it for no export.
 */

/**
 * The square's base: as wide and deep as a body stands when nobody gave it a size (`USUAL` of
 * src/solid/solid.ts, which a 3D model is fitted into). What the held file holds is not known before it is let
 * go, so the square is this size whatever the file.
 */
export const DROP_SPOT = { width: 120, depth: 120 }

/** The place shown for held files, or null while none is shown. */
export const useDropSpot = create<{ at: Vec2 | null }>()(() => ({ at: null }))

/** Shows the place at `at`, or takes it away. A hover says the same point many times a second: only a place that differs from the one shown is written. */
export function showDropSpot(at: Vec2 | null): void {
  const shown = useDropSpot.getState().at
  if (at?.x !== shown?.x || at?.z !== shown?.z) useDropSpot.setState({ at })
}

/**
 * The point of the active layer under a point of the window, on the grid where the drawing snaps to one. Null
 * where the pointer's ray does not meet the layer (the camera is level with it, say) and while there is no stage.
 */
export function dropSpotAt(clientX: number, clientY: number): Vec2 | null {
  const { doc } = useDoc.getState()
  const hit = screenToPlane(clientX, clientY, layerElevation(doc, useUI.getState().activeLayerId))
  if (!hit) return null
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  return { x: snap(hit.x, grid), z: snap(hit.z, grid) }
}

/** The place that is shown for files of these types that are held at a point of the window; null where none is. */
function placeShownAt(clientX: number, clientY: number, types: readonly string[]): Vec2 | null {
  if (!showsAPlace(types)) return null
  const at = dropSpotAt(clientX, clientY)
  // Where the flat view lays the layers apart the files land on the layer of the place, whichever is in hand.
  return at && takesShapes(layerOfPlace(at)) ? at : null
}

/** Whether a layer takes new shapes: asked quietly, a hover says nothing. */
function takesShapes(id: ID): boolean {
  const layer = layerById(useDoc.getState().doc, id)
  return layer !== undefined && layer.visible && !layer.locked
}

/**
 * Whether held files of these types are shown a place. Not while the stage takes no drop or is drawn for others
 * (presenting, an export, one diagram swapped for another), not where the active layer takes no shapes and is the
 * only one they could land on, and not where no held file may stand as a shape.
 */
export function showsAPlace(types: readonly string[]): boolean {
  const ui = useUI.getState()
  if (ui.presenting || ui.exporting || ui.diagramTransition !== null) return false
  return (takesShapes(ui.activeLayerId) || drawnApart(useDoc.getState().doc)) && mayStand(types, ui.appMode === 'factory')
}

/**
 * How long the place is kept for files that were let go and have not come to stand: three times as long as a 3D
 * model may be read for, so a reading that its own clock stops says why before the square goes. A file whose
 * bytes never come, or an upload that hangs, would else hold the square for ever.
 */
export const KEPT_AT_MOST_MS = 3 * MODEL_LIMITS.secondsToRead * 1000

/** The drop that keeps the place now. Files that are held take the place over, and so does a later drop. */
let keeper: object | null = null

/**
 * Keeps the place shown for files that were let go at this point of the window, until what they become stands in
 * it. Answers what takes the place away again: asked when the first of the files stands or was told why it does
 * not. The place goes by itself after `KEPT_AT_MOST_MS`.
 */
export function keepDropSpot(clientX: number, clientY: number, types: readonly string[]): () => void {
  const at = placeShownAt(clientX, clientY, types)
  showDropSpot(at)
  if (!at) return () => {}
  const mine = {}
  keeper = mine
  const letGo = (): void => {
    clearTimeout(clock)
    if (keeper !== mine) return
    keeper = null
    showDropSpot(null)
  }
  const clock = setTimeout(letGo, KEPT_AT_MOST_MS)
  return letGo
}

/** The pointer that holds files, as a hover's events tell it. */
export interface HeldFilesFollower {
  /** Files of these types are held at this point of the window. */
  at(clientX: number, clientY: number, types: readonly string[]): void
  /** The files are held no longer: the place goes, and a frame that was asked for shows nothing. */
  stop(): void
}

/**
 * Follows the pointer while files are held over the stage. Each event only says where the pointer is; the place
 * is found and shown once a frame at the most, since a hover is many events a second and each place asks the
 * stage for one ray.
 */
export function followHeldFiles(): HeldFilesFollower {
  let last: { x: number; y: number; types: readonly string[] } | null = null
  let frame = 0
  const show = (): void => {
    frame = 0
    if (last) showDropSpot(placeShownAt(last.x, last.y, last.types))
  }
  return {
    at(x, y, types) {
      keeper = null
      last = { x, y, types }
      if (frame === 0) frame = requestAnimationFrame(show)
    },
    stop() {
      keeper = null
      last = null
      if (frame !== 0) cancelAnimationFrame(frame)
      frame = 0
      showDropSpot(null)
    },
  }
}
