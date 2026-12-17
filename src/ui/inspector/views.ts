import type { CameraPose, ID, SavedView } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'

/** Saved views: camera placements the user can come back to. */

/**
 * The view a saved camera belongs to. A saved view stores only the camera, so this is read off the pose:
 * straight down through an orthographic lens is what the 2D view looks like; anything else is 3D.
 */
export function poseViewMode(pose: CameraPose): ViewMode {
  if (pose.projection !== 'orthographic') return '3d'
  const dx = pose.position[0] - pose.target[0]
  const dy = pose.position[1] - pose.target[1]
  const dz = pose.position[2] - pose.target[2]
  return dy > 0 && Math.hypot(dx, dz) <= dy * 1e-3 ? '2d' : '3d'
}

/** "View 3": the lowest number not already used, so deleting and saving never produces two views with one name. */
export function nextViewName(views: readonly SavedView[]): string {
  const taken = new Set(views.map((v) => v.name.trim().toLowerCase()))
  for (let n = views.length + 1; ; n++) {
    const candidate = `View ${n}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

/** Saves where the camera is now. Returns the new view's id, or null while the scene is still starting or where the drawing took no view more. */
export function saveCurrentView(): ID | null {
  const camera = bridge.camera
  if (!camera) return null
  const { doc, saveView } = useDoc.getState()
  const id = saveView(nextViewName(doc.views), camera.getPose())
  return stands(id) ? id : null
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

/**
 * Takes the camera to a saved view, switching between the 2D and the 3D view when the view was saved in the other one:
 * flown, or at once where `animate` is false (a diagram that comes onto the stage in its start view).
 * Returns false while the scene is still starting.
 */
export async function goToView(view: SavedView, { animate = true }: { animate?: boolean } = {}): Promise<boolean> {
  if (!bridge.camera) return false
  const ui = useUI.getState()
  const mode = poseViewMode(view.pose)
  if (ui.viewMode !== mode) {
    ui.setViewMode(mode)
    // The camera rig answers a change of mode with a move of its own. Asking for the saved pose one frame
    // later makes the saved pose the destination, whether the rig heard about the mode at once or on render.
    await nextFrame()
  }
  // The pose carries its projection; the camera applies it (and publishes it) as part of the move.
  await bridge.camera?.setPose(view.pose, { animate })
  return true
}
