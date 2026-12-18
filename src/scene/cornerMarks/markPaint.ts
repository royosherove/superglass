import { FORM_GRID, PLATE_RADIUS } from '../../cornerMark/forms'
import type { Form } from '../../cornerMark/forms'

/**
 * A mark painted into a square cell of the picture that the one object of the marks shows: the round plate
 * and the form on it. Painted in white and black only: white is the plate, black is the form, and the
 * object gives both their tones as it draws.
 */

/** The side of a cell, in pixels of the picture. */
export const CELL_PIXELS = 128
/** The plate keeps this far from the edges of its cell: a smaller copy of the picture does not run into the next cell. */
const CELL_MARGIN = 8
/** How much of the side of its cell the plate takes. */
export const PLATE_SHARE = (CELL_PIXELS - 2 * CELL_MARGIN) / CELL_PIXELS

/** What a painter needs of a canvas. */
export type MarkCanvas = Pick<CanvasRenderingContext2D, 'fillStyle' | 'clearRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'arc' | 'closePath' | 'fill'>

const PLATE = '#ffffff'
const FORM = '#000000'

/** Paints the plate and a form into the cell whose top left corner is at x, y. */
export function paintMark(canvas: MarkCanvas, form: Form, x: number, y: number): void {
  const middleX = x + CELL_PIXELS / 2
  const middleY = y + CELL_PIXELS / 2
  const scale = (CELL_PIXELS / 2 - CELL_MARGIN) / PLATE_RADIUS
  const radians = (degrees: number): number => (degrees * Math.PI) / 180

  canvas.clearRect(x, y, CELL_PIXELS, CELL_PIXELS)
  canvas.fillStyle = PLATE
  canvas.beginPath()
  canvas.arc(middleX, middleY, PLATE_RADIUS * scale, 0, Math.PI * 2)
  canvas.fill()

  canvas.fillStyle = FORM
  canvas.beginPath()
  for (const line of form) {
    let begun = false
    const to = (px: number, py: number): void => {
      if (begun) canvas.lineTo(px, py)
      else canvas.moveTo(px, py)
      begun = true
    }
    for (const step of line) {
      if ('radius' in step) {
        const reach = step.radius * scale
        to(middleX + reach * Math.cos(radians(step.from)), middleY + reach * Math.sin(radians(step.from)))
        canvas.arc(middleX, middleY, reach, radians(step.from), radians(step.to), step.to < step.from)
      } else to(middleX + (step.x - FORM_GRID / 2) * scale, middleY + (step.y - FORM_GRID / 2) * scale)
    }
    canvas.closePath()
  }
  // The lines of a form say by their direction what is ink and what is a hole: no rule of filling is chosen here.
  canvas.fill()
}
