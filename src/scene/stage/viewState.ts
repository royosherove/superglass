/**
 * What the camera rig tells the rest of the stage each frame.
 *
 * The rig writes this before any other frame callback runs; the layer sheets, the grid and the lights read it in
 * theirs. It is a plain mutable object rather than store state on purpose: it changes every frame while the camera
 * moves, and it has to be right in the very frame an exporter renders after placing the camera.
 */
export const stageView = {
  /** 1 = the flat 2D look, 0 = the 3D look; in between while the view is switching. */
  flat: 1,
  /** Screen pixels per world unit at the point the camera looks at. */
  scale: 1,
  /** The point the camera looks at. */
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  /** Size of the stage in CSS pixels. */
  width: 1,
  height: 1,
}
