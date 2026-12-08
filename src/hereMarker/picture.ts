import type { AutoColor, Color } from '../model/types'
import type { MarkerShape } from './choice'
import { colourOn, RIM_WHITE, rimsOn } from './colours'
import { formBox, INNER_RIM, OUTER_RIM, outlineOf } from './outline'
import type { Point, Side, Size } from './place'

/**
 * The picture of a marker as layers a painter lays one over the other, in pixels from the marker's top left
 * corner: ONE place for what is painted, in which order, colour and width, read by the stage's painter (a
 * canvas) and by the picture in Settings (an svg). A painter joins a layer's lines, closes each, rounds every
 * corner of a stroke, and fills by the even-odd rule, so that a line inside another is a hole.
 */
export interface Layer {
  lines: readonly (readonly Point[])[]
  fill: Color | null
  stroke: { colour: Color; width: number } | null
  /** True of the marker's form in its own colour: where a marker is seen through, the stage's painter keeps a band of that colour whole at this layer's edge. */
  form: boolean
}

/**
 * A marker `size` large on a canvas: the rim that stands off the canvas, the rim inside it, the form in the
 * marker's colour, then a ring's hole's own thin edge or a drop's white dot. `side`: `'up'` paints it turned,
 * its tip at the middle of the upper edge.
 */
export function pictureOf(look: { shape: MarkerShape; colour: AutoColor }, size: Size, canvas: Color, side: Side): Layer[] {
  const room = formBox(size)
  const { body, hole, dot } = outlineOf(look.shape, room.width / room.height)
  const placed = (points: readonly Point[]): Point[] => points.map(({ x, y }) => ({ x: room.x + x * room.width, y: room.y + (side === 'down' ? y : 1 - y) * room.height }))
  const edge = placed(body)
  const rims = rimsOn(canvas)
  const layers: Layer[] = [
    { lines: [edge], fill: null, stroke: { colour: rims.outer, width: 2 * (OUTER_RIM + INNER_RIM) }, form: false },
    { lines: [edge], fill: null, stroke: { colour: rims.inner, width: 2 * INNER_RIM }, form: false },
    { lines: hole ? [edge, placed(hole)] : [edge], fill: colourOn(look.colour, canvas), stroke: null, form: true },
  ]
  if (hole) layers.push({ lines: [placed(hole)], fill: null, stroke: { colour: rims.inner, width: INNER_RIM }, form: false })
  if (dot) layers.push({ lines: [placed(dot)], fill: RIM_WHITE, stroke: null, form: false })
  return layers
}
