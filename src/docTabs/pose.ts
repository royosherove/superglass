import type { CameraPose } from '../model/types'

/**
 * A camera's pose that was taken on a stage `taken` pixels tall, for a stage `now` pixels tall.
 *
 * A drawing keeps its size on the screen when its stage changes height: the camera's lens backs off or closes in
 * by the two heights' ratio (the stage's own rule at a change of size). A diagram that waits in a tab is not on
 * the stage when its height changes (the panel under the drawing opens or closes, the window is made another
 * size), so its pose is given back as if it had been: else the camera would stand that ratio further off each
 * time. A view without a lens keeps its size by itself.
 */
export function poseOnStage(pose: CameraPose, taken: number | null, now: number | null): CameraPose {
  if (pose.projection !== 'perspective' || taken === null || now === null || taken <= 0 || now <= 0 || taken === now) return pose
  const by = now / taken
  const [x, y, z] = pose.target
  const [px, py, pz] = pose.position
  return { ...pose, position: [x + (px - x) * by, y + (py - y) * by, z + (pz - z) * by] }
}
