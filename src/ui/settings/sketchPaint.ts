import { inkFor } from '../../model/colors'
import { SKETCH_CANVAS } from './zoneWallSketch'
import type { Face, Spot } from './zoneWallSketch'

/**
 * What every small picture of Settings that plays paints alike (./GesturePicture.tsx, ./CardPicture.tsx): the
 * small drawing of its sketch and the arrow of the pointer.
 */

/** A picture is painted this many pixels a pixel of the page: clear on a screen a room looks at. */
export const SCALE = 2

/** The pointer's arrow, from its tip. */
const ARROW: readonly Spot[] = [[0, 0], [0, 12], [3.2, 9.2], [5.4, 14], [7.4, 13.1], [5.2, 8.4], [9.2, 8.4]]

/** Lays the outline through some corners, closed. */
export function trace(context: CanvasRenderingContext2D, corners: readonly Spot[]): void {
  context.beginPath()
  corners.forEach(([x, y], k) => (k ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.closePath()
}

/** The small drawing of a sketch, face by face. */
export function paintFaces(context: CanvasRenderingContext2D, faces: readonly Face[]): void {
  for (const { corners, colour } of faces) {
    context.fillStyle = colour
    trace(context, corners)
    context.fill()
  }
}

/** The arrow of the pointer, its tip at a place of the picture. */
export function paintPointer(context: CanvasRenderingContext2D, tip: Spot): void {
  context.fillStyle = inkFor(SKETCH_CANVAS)
  context.strokeStyle = SKETCH_CANVAS
  context.lineWidth = 1
  trace(context, ARROW.map(([x, y]): Spot => [tip[0] + x, tip[1] + y]))
  context.fill()
  context.stroke()
}
