import type { Vec3 } from '../../model/types'
import { EDGE, GAP, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, WIDTH_OF_SHAPE } from './measures'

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
  /** Where that point is on the canvas, in pixels. */
  at: { x: number; y: number }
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
function span(points: readonly Vec3[], along: Vec3, from: Vec3 = { x: 0, y: 0, z: 0 }): { min: number; max: number } {
  const values = points.map((point) => dot(point, along) - dot(from, along))
  return { min: Math.min(...values), max: Math.max(...values) }
}

const meets = (a: ScreenBox, b: ScreenBox): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Where the small model stands and how large: `WIDTH_OF_SHAPE` times as wide on the screen as its shape's box
 * (between `LEAST_WIDTH` and `MOST_WIDTH`), `GAP` pixels over that box with its middle over the shape's, moved
 * sideways as far as keeps it inside the canvas. Where it would leave the canvas there or lie on a bar: as far
 * below the shape. Null where neither side has room, or a corner of the model would be outside the camera's
 * planes: then no model is drawn.
 *
 * It moves in the plane of the screen and keeps the drawing's own axes, so it never covers its shape and is
 * seen from the side the drawing is seen from.
 *
 * `top` is the middle of the shape's top, `corners` the corners of the shape, `model` the corners of the model
 * about its own origin, all in world units.
 */
export function placeModel(top: Vec3, corners: readonly Vec3[], model: readonly Vec3[], sight: Sight, room: Room): Placed | null {
  const { right, up, pixels } = sight
  const acrossShape = span(corners, right, top)
  const upShape = span(corners, up, top)
  const width = Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, WIDTH_OF_SHAPE * (acrossShape.max - acrossShape.min) * pixels))
  const across = span(model, right)
  const upward = span(model, up)
  const perUnit = Math.min(width / (across.max - across.min), (HEIGHT_OF_WIDTH * width) / (upward.max - upward.min))
  if (!Number.isFinite(perUnit) || perUnit <= 0) return null
  const scale = perUnit / pixels
  const reach = span(model, sight.ahead)
  if (sight.depth + reach.min * scale <= sight.near || sight.depth + reach.max * scale >= sight.far) return null

  const boxWidth = (across.max - across.min) * perUnit
  const boxHeight = (upward.max - upward.min) * perUnit
  if (boxWidth > room.width - 2 * EDGE) return null
  const middle = sight.at.x + ((acrossShape.min + acrossShape.max) / 2) * pixels
  const x = Math.min(room.width - EDGE - boxWidth, Math.max(EDGE, middle - boxWidth / 2))
  const above = sight.at.y - upShape.max * pixels - GAP - boxHeight
  const below = sight.at.y - upShape.min * pixels + GAP
  const shape = { x: sight.at.x + acrossShape.min * pixels, y: sight.at.y - upShape.max * pixels, width: (acrossShape.max - acrossShape.min) * pixels, height: (upShape.max - upShape.min) * pixels }
  for (const y of [above, below]) {
    const box = { x, y, width: boxWidth, height: boxHeight }
    if (y < EDGE || y + boxHeight > room.height - EDGE || room.bars.some((bar) => meets(box, bar))) continue
    // The model's origin, from the box's left and bottom edges, as steps along the screen from the shape's top.
    const stepRight = (x - across.min * perUnit - sight.at.x) / pixels
    const stepUp = (sight.at.y - (y + boxHeight) - upward.min * perUnit) / pixels
    return {
      position: { x: top.x + right.x * stepRight + up.x * stepUp, y: top.y + right.y * stepRight + up.y * stepUp, z: top.z + right.z * stepRight + up.z * stepUp },
      scale,
      box,
      shape,
    }
  }
  return null
}
