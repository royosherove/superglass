import type { Vec3 } from '../../model/types'
import { EDGE, GAP, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, NAME_AIR, SETTLED_WITHIN, SETTLES, WIDTH_OF_SHAPE } from './measures'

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

/** A side of its shape that the model may stand on. */
export type Side = 'above' | 'right' | 'left' | 'below'

/** The canvas and what floats on it. */
export interface Room {
  width: number
  height: number
  /** What the model lies on none of: the bars of the stage, the view cube's corner, the marker of a selection. */
  taken: readonly ScreenBox[]
  /** The shape wears the handles of a selection. */
  handles: boolean
  /** The shape's own name as it is drawn, where one is shown: its box alone. */
  name: ScreenBox | null
}

export interface Placed {
  /** Where the model's own origin stands in the world. */
  position: Vec3
  scale: number
  /** The model's box on the canvas. */
  box: ScreenBox
  /** Its shape's box on the canvas. */
  shape: ScreenBox
  /** The side of its shape it stands on. */
  side: Side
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

/** A box with that many pixels more on every side. */
const grown = (box: ScreenBox, by: number): ScreenBox => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by })

/** Whether the name stands on that side of its shape: its middle is past the shape's edge there. */
function nameIsOn(side: 'right' | 'left', name: ScreenBox, shape: ScreenBox): boolean {
  const middle = name.x + name.width / 2
  return side === 'right' ? middle > shape.x + shape.width : middle < shape.x
}

/**
 * The sides in the order they are tried. The handles of a selected shape stand right and left of it, nearer
 * than the gap and under the model, where they would take a press that the eye gives to the model: beside such
 * a shape the model stands below before it stands right or left.
 */
const sidesTried = (handles: boolean): readonly Side[] => (handles ? ['above', 'below', 'right', 'left'] : ['above', 'right', 'left', 'below'])

/** As near to `wanted` as lies between the two. */
const between = (least: number, most: number, wanted: number): number => Math.min(most, Math.max(least, wanted))

/**
 * The top left corner of a model's box of that size on a side of its shape's box: `GAP` off the shape on that
 * side, its middle over or level with the shape's, moved along the side as far as keeps it `EDGE` inside the canvas.
 * Over and under the shape it stands `NAME_AIR` past the shape's name where the name reaches farther than that.
 */
function cornerOn(side: Side, box: ScreenBox, shape: ScreenBox, room: Room): { x: number; y: number } {
  const { name } = room
  const slidAcross = between(EDGE, room.width - EDGE - box.width, shape.x + shape.width / 2 - box.width / 2)
  const slidUpright = between(EDGE, room.height - EDGE - box.height, shape.y + shape.height / 2 - box.height / 2)
  if (side === 'above') return { x: slidAcross, y: Math.min(shape.y - GAP, name ? name.y - NAME_AIR : Infinity) - box.height }
  if (side === 'below') return { x: slidAcross, y: Math.max(shape.y + shape.height + GAP, name ? name.y + name.height + NAME_AIR : -Infinity) }
  return { x: side === 'right' ? shape.x + shape.width + GAP : shape.x - GAP - box.width, y: slidUpright }
}

/**
 * Whether a model's box on that side of its shape is a place: whole inside the canvas, on nothing that the room
 * says is taken, and `NAME_AIR` clear of the shape's name. Right or left of a shape whose name stands on that
 * side is no place: the model would stand a name's width off its shape.
 * Along its side the box was moved to fit, as near as the moves bring it: there its size is asked, not its edge.
 */
function isPlace(side: Side, box: ScreenBox, shape: ScreenBox, room: Room): boolean {
  if (box.width > room.width - 2 * EDGE || box.height > room.height - 2 * EDGE) return false
  const leavesCanvas = side === 'above' || side === 'below' ? box.y < EDGE || box.y + box.height > room.height - EDGE : box.x < EDGE || box.x + box.width > room.width - EDGE
  if (leavesCanvas || room.taken.some((other) => meets(box, other))) return false
  const { name } = room
  if (!name) return true
  if ((side === 'right' || side === 'left') && nameIsOn(side, name, shape)) return false
  return !meets(grown(box, NAME_AIR - SETTLED_WITHIN), name)
}

/**
 * Where the small model stands and how large: `WIDTH_OF_SHAPE` times as wide on the screen as its shape's box
 * (between `LEAST_WIDTH` and `MOST_WIDTH`), `GAP` pixels off that box and clear of the shape's name: over it where
 * that is a place, else right of it, left of it, below it (`sidesTried`, `cornerOn`, `isPlace`). Null where no side has room, or a corner of
 * the model would be outside the camera's planes: then no model is drawn.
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
  for (const side of sidesTried(room.handles)) {
    // The model's origin starts on the shape's top and is moved along the screen by what its box is off its place.
    let position = top
    let box = drawn(standing(position), sight)
    for (let move = 0; move < SETTLES; move++) {
      const corner = cornerOn(side, box, shape, room)
      position = stepped(position, sight, (corner.x - box.x) / pixels, (box.y - corner.y) / pixels)
      box = drawn(standing(position), sight)
    }
    if (isPlace(side, box, shape, room)) return { position, scale, box, shape, side }
  }
  return null
}
