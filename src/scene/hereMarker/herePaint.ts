import type { Marker } from '../../hereMarker/choice'
import { rimsOn } from '../../hereMarker/colours'
import { INNER_RIM, SIZE_PX } from '../../hereMarker/outline'
import { pictureOf } from '../../hereMarker/picture'
import type { Layer } from '../../hereMarker/picture'
import { BADGE_OUT, badgeAt } from '../../hereMarker/place'
import type { Box, Side, Size } from '../../hereMarker/place'
import { countSays } from '../../hereMarker/words'
import type { Color } from '../../model/types'
import { beginPaint, plateFont } from '../factory/plate'
import type { Plate } from '../factory/plate'

/**
 * The stage's picture of the marker on what is selected: the layers of src/hereMarker/picture.ts (which the
 * picture in Settings reads too) on a plate's canvas, and at its head the badge that says how many items are
 * selected. Painted once for a look; a hop and a standing back are numbers the graphics card reads, never a
 * painting.
 */
export interface HereLook {
  marker: Pick<Marker, 'shape' | 'colour' | 'size'>
  /** The colour of the canvas the marker stands on: the drawing's. */
  canvas: Color
  side: Side
  /** How many items the marker stands for: from two on the badge says so. */
  count: number
  /** True where the marker lies on a neighbour's words or shape: it is filled thinly inside a band of its own colour, and what is behind it is read. */
  through: boolean
  /** Pixels of the plate's canvas for one pixel of the stage. */
  resolution: number
}

const BADGE_FONT = 11
/** How strongly a marker that is seen through fills its form: its two rims stay whole and say where it is. */
export const SEEN_THROUGH = 0.35
/**
 * A marker that is seen through keeps a band of its own colour this wide inside its rims, at its whole strength:
 * the colour of the selection is what the eye looks for, and a thin fill alone is pale on a busy drawing.
 * Tried beside a thin fill alone at 0.35 (a grey ghost) and at 0.6 (a dull brown that hides
 * more): the band alone is found at once, and the name behind is read through its middle.
 */
export const BAND_SEEN_THROUGH = 4

/** The plate of a marker: wider than the marker by the badge's reach at each side, so that the tip stays in its middle, and higher by it at the head. */
export function plateSize(size: Size): Size {
  return { width: size.width + 2 * BADGE_OUT, height: size.height + BADGE_OUT }
}

function lay(context: CanvasRenderingContext2D, layer: Layer, through: boolean): void {
  context.beginPath()
  for (const line of layer.lines) {
    line.forEach(({ x, y }, index) => (index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
    context.closePath()
  }
  if (layer.fill !== null) {
    context.fillStyle = layer.fill
    if (through) {
      // What is painted inside the form so far goes first (the rims' inner halves): only the thin fill stands before what is behind.
      context.globalCompositeOperation = 'destination-out'
      context.fill('evenodd')
      context.globalCompositeOperation = 'source-over'
      context.globalAlpha = SEEN_THROUGH
    }
    context.fill('evenodd')
    context.globalAlpha = 1
    if (through && layer.form) layBand(context)
  }
  if (layer.stroke !== null) {
    context.strokeStyle = layer.stroke.colour
    context.lineWidth = layer.stroke.width
    context.stroke()
  }
}

/** The band a form that is seen through keeps: the inner half of a line along the form's edge, in the colour the form was filled with. */
function layBand(context: CanvasRenderingContext2D): void {
  context.save()
  context.clip('evenodd')
  context.strokeStyle = context.fillStyle
  context.lineWidth = 2 * BAND_SEEN_THROUGH
  context.stroke()
  context.restore()
}

/** The badge: a disc in the rim's colour that stands off the canvas, edged and written in the other. */
function layBadge(context: CanvasRenderingContext2D, says: string, box: Box, canvas: Color): void {
  const { outer, inner } = rimsOn(canvas)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  context.beginPath()
  context.arc(x, y, (box.width - INNER_RIM) / 2, 0, 2 * Math.PI)
  context.fillStyle = outer
  context.fill()
  context.strokeStyle = inner
  context.lineWidth = INNER_RIM
  context.stroke()
  context.fillStyle = inner
  context.font = plateFont(700, BADGE_FONT)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(says, x, y)
}

/**
 * Paints the marker on its plate, once for a look, and says which point of the plate stands on the plate's
 * place: the tip, which is the middle of its lower edge where the marker points down and of its upper edge
 * where it points up.
 */
export function paintMarker(plate: Plate, look: HereLook): void {
  const says = countSays(look.count)
  const key = [look.marker.shape, look.marker.colour, look.marker.size, look.canvas, look.side, says, look.through, look.resolution].join('|')
  if (plate.painted === key) return
  const size = SIZE_PX[look.marker.size]
  const whole = plateSize(size)
  const context = beginPaint(plate, whole.width, whole.height, look.resolution)
  plate.uniforms.align.value.set(0.5, look.side === 'down' ? 0 : 1)
  plate.painted = key
  if (!context) return
  // The marker's own corner on its plate: the badge's reach from the left, and from the top where the head is up.
  context.translate(BADGE_OUT, look.side === 'down' ? BADGE_OUT : 0)
  context.lineJoin = 'round'
  for (const layer of pictureOf(look.marker, size, look.canvas, look.side)) lay(context, layer, look.through)
  if (says !== null) layBadge(context, says, badgeAt({ x: 0, y: 0, ...size }, look.side), look.canvas)
}
