import { EDGE, RED } from '../breakpoints/breakPaint'
import { PENNANT } from './flagStands'

/**
 * The picture of the flag on a shape that somebody else changed: the pennant of the page (`PENNANT`), in the
 * red of the marks of the stage. The cloth and the pole are red with the dark edge round them, so that the
 * flag stands off a red shape, a pale canvas and a dark one alike.
 * Told by its form from a stop sign, which has eight sides and two bars, and from a start or an end flag.
 */

/** How wide the line of the edge is, in units of the pennant's box: half of it lies outside what it goes round. */
const EDGE_WIDE = 1

/** Paints the pennant on a context whose unit is one unit of the pennant's box. */
export function paintPennant(context: CanvasRenderingContext2D): void {
  const { pole, cloth } = PENNANT
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(pole.x, pole.top)
  context.lineTo(pole.x, pole.foot)
  context.strokeStyle = EDGE
  context.lineWidth = pole.thick + EDGE_WIDE
  context.stroke()
  context.strokeStyle = RED
  context.lineWidth = pole.thick
  context.stroke()
  context.strokeStyle = EDGE
  context.beginPath()
  cloth.forEach((corner, at) => (at === 0 ? context.moveTo(corner.x, corner.y) : context.lineTo(corner.x, corner.y)))
  context.closePath()
  context.fillStyle = RED
  context.fill()
  context.lineWidth = EDGE_WIDE
  context.stroke()
}
