import { bridge } from '../bridge'

/**
 * Where the view stood when the hand last moved the pointer: the camera's world matrix and its projection, the
 * two that decide where on the screen a thing of the drawing is seen.
 *
 * The scene says what the pointer is on when the hand moves it, and again whenever something else has moved
 * the drawing under a pointer at rest (handles/hover.ts): the view that glides on after a drag is let go, a
 * zoom, a move by a key. What such a look finds, the hand never pointed at. The connection dots are offered to
 * a hand that points (controller.ts, `refreshDotHost`): a click on one adds a shape.
 */
const atHand = new Float64Array(32)
/** Where the view stood when the rig's last frame had moved it. */
const atFrame = new Float64Array(32)
/** The rig said of its last frame that the person zoomed in it. */
let zooming = false
/** Since the hand last pointed, a frame moved the view in which the person did not zoom. */
let movedOtherwise = false

/** The camera's two matrices as they stand now, the world's first; null without a scene. */
function viewNow(): number[][] | null {
  const camera = bridge.root?.camera
  if (!camera) return null
  // Asked between two frames: the world matrix is otherwise brought up to date only when a frame is drawn.
  camera.updateMatrixWorld()
  return [camera.matrixWorld.elements, camera.projectionMatrix.elements]
}

/** Whether the view stands off where it was kept. */
const standsOff = (now: number[][], kept: Float64Array): boolean => now.some((matrix, which) => matrix.some((value, i) => value !== kept[which * 16 + i]))

const keep = (now: number[][], into: Float64Array): void => now.forEach((matrix, which) => into.set(matrix, which * 16))

/** The hand moved the pointer: it points in the view as it stands now. */
export function handPoints(): void {
  const now = viewNow()
  if (!now) return
  keep(now, atHand)
  keep(now, atFrame)
  movedOtherwise = false
}

/** True when the view has moved since the hand last pointed: what is under the pointer now, the view brought there. */
export function viewMovedSinceHand(): boolean {
  const now = viewNow()
  return now !== null && standsOff(now, atHand)
}

/**
 * The rig, once in each of its frames, with the camera where the frame draws it: whether the person zoomed in
 * that frame, or the rig did no more in it than slide its focus along the line of sight, which moves nothing
 * on the screen. The rig alone knows these from any other move of the view.
 */
export function viewDrawn(zoomed: boolean): void {
  zooming = zoomed
  const now = viewNow()
  if (!now || !standsOff(now, atFrame)) return
  if (!zoomed) movedOtherwise = true
  keep(now, atFrame)
}

/** True while the person zooms the view: the rig said so of its last frame. */
export const personZooms = (): boolean => zooming

/**
 * True when the view has moved since the hand last pointed, and only in frames in which the person zoomed: the
 * thing that the hand pointed at is still the one meant, nearer or farther. A move that no frame has drawn yet
 * is no zoom.
 */
export function viewOnlyZoomedSinceHand(): boolean {
  const now = viewNow()
  return now !== null && !movedOtherwise && standsOff(now, atHand) && !standsOff(now, atFrame)
}
