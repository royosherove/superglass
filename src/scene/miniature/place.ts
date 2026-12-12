import type { Vec3 } from '../../model/types'
import { EDGE, GAP, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, SETTLES, WIDTH_OF_SHAPE } from './measures'

/** A box in pixels of the canvas, from its top left corner. */
export interface ScreenBox {
  x: number
  y: number
  width: number
  height: number
}

/** How the camera sees the shape. The three directions are unit vectors in the world. */
export interface Sight {
  right: Vec3
  up: Vec3
  ahead: Vec3
  near: number
  far: number
  /** Pixels a world unit takes at the middle of the shape's top. */
  pixels: number
  /** How far that point is from the eye, along `ahead`. */
  depth: number
  /** Where the camera draws a point of the world on the canvas, in pixels. */
  draws: (point: Vec3) => { x: number; y: number }
}

/** The canvas and what floats on it. */
export interface Room {
  width: number
  height: number
  bars: readonly ScreenBox[]
}

export interface Placed {
  /** Where the model's own origin stands in the world. */
  position: Vec3
  scale: number
  /** The model's box on the canvas. */
  box: ScreenBox
  /** Its shape's box on the canvas. */
  shape: ScreenBox
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z

/** The least and the greatest of the points along a direction. */
function span(points: readonly Vec3[], along: Vec3): { min: number; max: number } {
  const values = points.map((point) => dot(point, along))
  return { min: Math.min(...values), max: Math.max(...values) }
}

/** The box round those points of the world as the camera draws them. */
function drawn(points: readonly Vec3[], sight: Sight): ScreenBox {
  const at = points.map(sight.draws)
  const left = Math.min(...at.map((one) => one.x))
  const top = Math.min(...at.map((one) => one.y))
  return { x: left, y: top, width: Math.max(...at.map((one) => one.x)) - left, height: Math.max(...at.map((one) => one.y)) - top }
}

/** A point of the world moved in the plane of the screen, that many units to the right and up. */
function stepped(from: Vec3, { right, up }: Sight, toRight: number, toUp: number): Vec3 {
  return { x: from.x + right.x * toRight + up.x * toUp, y: from.y + right.y * toRight + up.y * toUp, z: from.z + right.z * toRight + up.z * toUp }
}

const meets = (a: ScreenBox, b: ScreenBox): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Where the small model stands and how large: `WIDTH_OF_SHAPE` times as wide on the screen as its shape's box
 * (between `LEAST_WIDTH` and `MOST_WIDTH`), `GAP` pixels over that box with its middle over the shape's, moved
 * sideways as far as keeps it inside the canvas. Where it would leave the canvas there or lie on a bar: as far
 * below the shape. Null where neither side has room, or a corner of the model would be outside the camera's
 * planes: then no model is drawn.
 *
 * Both boxes are the boxes round their corners as the camera draws them, so the gap is the gap that is seen:
 * under the lens too, where a corner nearer or farther than the shape's top is drawn off the place that one
 * number of pixels a unit gives it.
 *
 * It moves in the plane of the screen and keeps the drawing's own axes, so it never covers its shape and is
 * seen from the side the drawing is seen from.
 *
 * `top` is the middle of the shape's top, `corners` the corners of the shape, `model` the corners of the model
 * about its own origin, all in world units.
 */
export function placeModel(top: Vec3, corners: readonly Vec3[], model: readonly Vec3[], sight: Sight, room: Room): Placed | null {
  const { right, up, pixels } = sight
  const shape = drawn(corners, sight)
  const width = Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, WIDTH_OF_SHAPE * shape.width))
  const across = span(model, right)
  const upward = span(model, up)
  const perUnit = Math.min(width / (across.max - across.min), (HEIGHT_OF_WIDTH * width) / (upward.max - upward.min))
  if (!Number.isFinite(perUnit) || perUnit <= 0) return null
  const scale = perUnit / pixels
  const reach = span(model, sight.ahead)
  if (sight.depth + reach.min * scale <= sight.near || sight.depth + reach.max * scale >= sight.far) return null

  const standing = (origin: Vec3): Vec3[] => model.map((corner) => ({ x: origin.x + corner.x * scale, y: origin.y + corner.y * scale, z: origin.z + corner.z * scale }))
  const middle = shape.x + shape.width / 2
  for (const above of [true, false]) {
    // The model's origin starts on the shape's top and is moved along the screen by what its box is off its place.
    let position = top
    let box = drawn(standing(position), sight)
    for (let move = 0; move < SETTLES; move++) {
      const x = Math.min(room.width - EDGE - box.width, Math.max(EDGE, middle - box.width / 2))
      const y = above ? shape.y - GAP - box.height : shape.y + shape.height + GAP
      position = stepped(position, sight, (x - box.x) / pixels, (box.y - y) / pixels)
      box = drawn(standing(position), sight)
    }
    if (box.width > room.width - 2 * EDGE) return null
    if (box.y < EDGE || box.y + box.height > room.height - EDGE || room.bars.some((bar) => meets(box, bar))) continue
    return { position, scale, box, shape }
  }
  return null
}
