import { FORM_GRID, PLATE_RADIUS } from '../../cornerMark/forms'
import type { ArtElement, Artwork } from '../../art/parse'
import type { Form } from '../../cornerMark/forms'

/**
 * A mark painted into a square cell of the picture that the one object of the marks shows: the round plate
 * and the form on it. Painted in white and black only: white is the plate, black is the form, and the
 * object gives both their tones as it draws.
 *
 * A picture that a zone wears is printed into such a cell from its own paths, in its own colours, within the
 * square that a plate would take.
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

/** What a painter of a picture needs of a canvas. */
export type PictureCanvas = Pick<
  CanvasRenderingContext2D,
  'save' | 'restore' | 'translate' | 'scale' | 'clearRect' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineCap' | 'lineJoin' | 'globalAlpha' | 'fill' | 'stroke'
>

/** Makes the outline that a canvas fills and strokes, from path data where it is given. */
export type MakesOutline = (data?: string) => Path2D

const number = (value: string | undefined): number => Number(value ?? 0) || 0

/** The outline of one element of a picture, in the units of the picture. */
function outlineOf(element: ArtElement, make: MakesOutline): Path2D {
  const at = (name: string): number => number(element.geometry[name])
  if (element.tag === 'path') return make(element.geometry.d ?? '')
  const outline = make()
  if (element.tag === 'rect') {
    // One radius given stands for both, as in the picture's file.
    const rx = element.geometry.rx ?? element.geometry.ry
    const ry = element.geometry.ry ?? element.geometry.rx
    outline.roundRect(at('x'), at('y'), at('width'), at('height'), [{ x: number(rx), y: number(ry) }])
  } else if (element.tag === 'circle') outline.ellipse(at('cx'), at('cy'), at('r'), at('r'), 0, 0, Math.PI * 2)
  else if (element.tag === 'ellipse') outline.ellipse(at('cx'), at('cy'), at('rx'), at('ry'), 0, 0, Math.PI * 2)
  else if (element.tag === 'line') {
    outline.moveTo(at('x1'), at('y1'))
    outline.lineTo(at('x2'), at('y2'))
  } else {
    const points = (element.geometry.points ?? '').trim().split(/[\s,]+/).map(Number)
    for (let i = 0; i + 1 < points.length; i += 2) {
      if (i === 0) outline.moveTo(points[i], points[i + 1])
      else outline.lineTo(points[i], points[i + 1])
    }
    if (element.tag === 'polygon') outline.closePath()
  }
  return outline
}

/**
 * Prints a picture into the cell whose top left corner is at x, y: every element of it as its file draws it,
 * in the middle of the square that a plate takes, as large as that square holds it whole.
 */
export function paintPicture(canvas: PictureCanvas, art: Artwork, x: number, y: number, make: MakesOutline = (data) => new Path2D(data)): void {
  const room = CELL_PIXELS - 2 * CELL_MARGIN
  const scale = room / Math.max(art.width, art.depth, 1e-6)
  canvas.clearRect(x, y, CELL_PIXELS, CELL_PIXELS)
  canvas.save()
  canvas.translate(x + CELL_MARGIN + (room - art.width * scale) / 2, y + CELL_MARGIN + (room - art.depth * scale) / 2)
  canvas.scale(scale, scale)
  for (const element of art.elements) {
    const outline = outlineOf(element, make)
    canvas.globalAlpha = element.opacity
    if (element.fill) {
      canvas.fillStyle = element.fill
      canvas.fill(outline, element.fillRule)
    }
    if (element.stroke && element.strokeWidth > 0) {
      canvas.strokeStyle = element.stroke
      canvas.lineWidth = element.strokeWidth
      canvas.lineCap = element.lineCap
      canvas.lineJoin = element.lineJoin
      canvas.stroke(outline)
    }
  }
  canvas.restore()
}
