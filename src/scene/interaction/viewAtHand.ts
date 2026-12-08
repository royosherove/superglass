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

/** The camera's two matrices as they stand now, the world's first; null without a scene. */
function viewNow(): number[][] | null {
  const camera = bridge.root?.camera
  if (!camera) return null
  // Asked between two frames: the world matrix is otherwise brought up to date only when a frame is drawn.
  camera.updateMatrixWorld()
  return [camera.matrixWorld.elements, camera.projectionMatrix.elements]
}

/** The hand moved the pointer: it points in the view as it stands now. */
export function handPoints(): void {
  viewNow()?.forEach((matrix, which) => atHand.set(matrix, which * 16))
}

/** True when the view has moved since the hand last pointed: what is under the pointer now, the view brought there. */
export function viewMovedSinceHand(): boolean {
  const now = viewNow()
  return now !== null && now.some((matrix, which) => matrix.some((value, i) => value !== atHand[which * 16 + i]))
}
