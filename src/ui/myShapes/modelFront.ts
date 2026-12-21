/**
 * The front of a stored 3D model on a tile of My shapes, as the stage holds it: asked of the stage by the model's
 * hash, never read from the model's form, so a tile brings nothing of the reader of models. A plain model's
 * pixels are white and shaded: they are multiplied by the shape's fill, as the flat view tints them.
 */
import { FILE_LIMITS } from '../../files/limits'
import { parseHex } from '../../model/colors'
import type { Color } from '../../model/types'
import { modelsHere } from '../../scene/nodes/stageModels'
import type { ModelPictured } from '../../scene/nodes/stageModels'
import type { ModelPicture } from '../../solid/model'
import { modelOf } from './bodies'
import type { OwnShape } from './bodies'

/** The longest side of a model's picture on a tile, in pixels: twice the tile's side, sharp on a dense screen. */
export const FRONT_SIDE = 144
/** The sides a kept small picture is drawn at, the largest first. */
const SIDES = [FRONT_SIDE, FRONT_SIDE / 2, FRONT_SIDE / 4, FRONT_SIDE / 8] as const

/** The pixels of a model's flat picture in a fill: each colour multiplied by the fill's, see-through as it was. With no fill, the picture's own. */
export function paintedIn(picture: ModelPicture, fill: Color | undefined): Uint8ClampedArray {
  if (fill === undefined) return picture.rgba
  const { r, g, b } = parseHex(fill)
  const painted = new Uint8ClampedArray(picture.rgba)
  for (let at = 0; at < painted.length; at += 4) {
    painted[at] = (painted[at] * r) / 255
    painted[at + 1] = (painted[at + 1] * g) / 255
    painted[at + 2] = (painted[at + 2] * b) / 255
  }
  return painted
}

/** The fill that paints a model's picture: the shape's for a plain model, none for one that has its own colours. */
export const fillFor = (here: ModelPictured, shape: OwnShape): Color | undefined => (here.body.plain ? shape.fill : undefined)

/** The picture as the address of a PNG, `side` pixels a side at the most; null where the page draws on no canvas. */
export function frontDrawn({ picture }: ModelPictured, fill: Color | undefined, side: number): string | null {
  const whole = document.createElement('canvas')
  whole.width = picture.width
  whole.height = picture.height
  const pixels = whole.getContext('2d')
  if (!pixels) return null
  pixels.putImageData(new ImageData(paintedIn(picture, fill) as Uint8ClampedArray<ArrayBuffer>, picture.width, picture.height), 0, 0)
  const scale = Math.min(1, side / Math.max(picture.width, picture.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(picture.width * scale))
  small.height = Math.max(1, Math.round(picture.height * scale))
  const context = small.getContext('2d')
  if (!context) return null
  context.drawImage(whole, 0, 0, small.width, small.height)
  return small.toDataURL('image/png')
}

/**
 * A small picture that a file's card may bear: `draw` at each side, the largest first, until the address is
 * within the bound of a small picture. None where nothing is drawn or the smallest is still past it.
 */
export function smallFront(draw: (side: number) => string | null): string | undefined {
  for (const side of SIDES) {
    const address = draw(side)
    if (address === null) return undefined
    if (address.length <= FILE_LIMITS.preview) return address
  }
  return undefined
}

/**
 * The shape as it is kept: a model takes the small picture of its front along on its card, where the stage has
 * the picture and the card bears none. Any other shape, and a model with no picture in hand, is as it was.
 */
export function withFront(shape: OwnShape): OwnShape {
  const model = modelOf(shape.body)
  if (!model || model.preview) return shape
  const here = modelsHere.by(model.hash)
  const preview = here ? smallFront((side) => frontDrawn(here, fillFor(here, shape), side)) : undefined
  return preview ? { ...shape, body: { file: { ...model, preview } } } : shape
}
