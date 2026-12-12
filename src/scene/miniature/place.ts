import type { Vec3 } from '../../model/types'
import { EDGE, GAP, GROWN_STEP, GROWN_TIMES, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, NAME_AIR, SETTLED_WITHIN, SETTLES, WIDTH_OF_SHAPE } from './measures'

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
  /** How wide it was asked to be at its own size, in pixels: by the rule of a model that comes, or as a zoom carried it. */
  width: number
  /** The model's box on the canvas. */
  box: ScreenBox
  /** Its shape's box on the canvas. */
  shape: ScreenBox
  /** The side of its shape it stands on. */
  side: Side
  /** Its foot: the point of the world that is drawn at the middle of the side of its box that faces its shape. */
  foot: Vec3
}

/** A model grown under the pointer: how many times its size, on the one side of its shape that it keeps. */
export interface Grown {
  times: number
  side: Side
  /** How wide it is at its own size, in pixels, where the rule of a model that comes does not say it. */
  width?: number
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

/** The middle of the side of a model's box that faces its shape. */
function footOf(side: Side, box: ScreenBox): { x: number; y: number } {
  if (side === 'above' || side === 'below') return { x: box.x + box.width / 2, y: side === 'above' ? box.y + box.height : box.y }
  return { x: side === 'right' ? box.x : box.x + box.width, y: box.y + box.height / 2 }
}

/** A point of the world moved in the plane of the screen until it is drawn at that place of the canvas. */
function movedTo(from: Vec3, place: { x: number; y: number }, sight: Sight): Vec3 {
  let point = from
  for (let move = 0; move < SETTLES; move++) {
    const now = sight.draws(point)
    point = stepped(point, sight, (place.x - now.x) / sight.pixels, (now.y - place.y) / sight.pixels)
  }
  return point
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
 * about its own origin, all in world units. `round` holds the model at every angle of its turn (./round.ts),
 * about the same origin: the size is reckoned from the model's own corners, so it is as large as at the angle
 * it comes at; its box, and with it the gap, the room on the canvas and the camera's planes, from the round.
 * `grown` asks for the place of the model grown under the pointer: that many times the size, on that side alone;
 * and for a model that stands, the one side and the width that are tried (`placeStanding`).
 */
export function placeModel(top: Vec3, corners: readonly Vec3[], model: readonly Vec3[], sight: Sight, room: Room, round: readonly Vec3[] = model, grown?: Grown): Placed | null {
  const { right, up, pixels } = sight
  const shape = drawn(corners, sight)
  const width = grown?.width ?? Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, WIDTH_OF_SHAPE * shape.width))
  const across = span(model, right)
  const upward = span(model, up)
  const perUnit = Math.min(width / (across.max - across.min), (HEIGHT_OF_WIDTH * width) / (upward.max - upward.min))
  if (!Number.isFinite(perUnit) || perUnit <= 0) return null
  const scale = ((grown?.times ?? 1) * perUnit) / pixels
  const reach = span(round, sight.ahead)
  if (sight.depth + reach.min * scale <= sight.near || sight.depth + reach.max * scale >= sight.far) return null

  const standing = (origin: Vec3): Vec3[] => round.map((corner) => ({ x: origin.x + corner.x * scale, y: origin.y + corner.y * scale, z: origin.z + corner.z * scale }))
  for (const side of grown ? [grown.side] : sidesTried(room.handles)) {
    // The model's origin starts on the shape's top and is moved along the screen by what its box is off its place.
    let position = top
    let box = drawn(standing(position), sight)
    for (let move = 0; move < SETTLES; move++) {
      const corner = cornerOn(side, box, shape, room)
      position = stepped(position, sight, (corner.x - box.x) / pixels, (box.y - corner.y) / pixels)
      box = drawn(standing(position), sight)
    }
    if (isPlace(side, box, shape, room)) return { position, scale, width, box, shape, side, foot: movedTo(position, footOf(side, box), sight) }
  }
  return null
}

/** A model that stands. */
export interface Stood {
  /** The side of its shape it stands on. */
  side: Side
  /** How wide it is against its shape on the screen, since a zoom first carried it; null before that: the rule of a model that comes. */
  ofShape: number | null
  /** Where it stood in the frame before: how wide it was asked to be, and its shape's box then. */
  before?: Pick<Placed, 'width' | 'shape'>
  /** It is in hand, or on its way back: it changes no side under the pointer. */
  inHand?: boolean
  /** The side it came on and how wide it was there, before a zoom first carried it. */
  came?: Pick<Placed, 'side' | 'width'> | null
  /** The view rests in this frame: no zoom runs. */
  rests?: boolean
}

/**
 * The widths tried for a model that a zoom carries beside a shape that wide on the screen: as wide against its
 * shape as it was, so that it grows and shrinks with it, then a `GROWN_STEP` of that less at a time, and never
 * under `LEAST_WIDTH`.
 */
function widthsCarried(ofShape: number, shapeWidth: number): number[] {
  const wanted = Math.max(LEAST_WIDTH, ofShape * shapeWidth)
  const widths: number[] = []
  for (let part = 1; wanted * part > LEAST_WIDTH; part -= GROWN_STEP) widths.push(wanted * part)
  return [...widths, LEAST_WIDTH]
}

/**
 * The widest that `place` has a place for, from `least` to `most` pixels, to within `SETTLED_WITHIN`; null where
 * it has none for `least`. Where it has one for `most` that is the one look it takes.
 */
function widest(least: number, most: number, place: (width: number) => Placed | null): Placed | null {
  let held = place(most) ?? (least < most ? place(least) : null)
  for (let over = most; held && over - held.width > SETTLED_WITHIN; ) {
    const half = (held.width + over) / 2
    const tried = place(half)
    if (tried) held = tried
    else over = half
  }
  return held
}

/**
 * Where a model that stands already is placed: on the side it stands on for as long as that side is a place,
 * else on the first of the other sides that is one, in the order of a model that comes (`sidesTried`), which is
 * its side from then on. So it does not go back over its shape when there is room again while a zoom runs or
 * it is wider than it came. In hand, one that a zoom carries is the largest of its widths (`widthsCarried`) that
 * is a place on the side.
 *
 * One that a zoom carries and that is not in hand is told the frame before. While its shape is drawn wider than
 * then it is as wide against its shape as it was (`ofShape`) where its side holds that, else as wide as its side
 * holds, and never narrower than in the frame before. While its shape is drawn narrower, or as wide, it is
 * never wider than in the frame before, nor than `ofShape` of its shape. It leaves its side only in a frame in
 * which that side no longer holds its width: then it takes the side that holds the widest model, its own first
 * among equals, and is as wide there as that side holds. So it gets narrower only where no side holds the width
 * it had, and never under `LEAST_WIDTH`. Null where no side has room.
 *
 * Once the view rests (`rests`) and it is no wider than it came (`came`), it stands again on the side it came on
 * where that side is a place for its width; else it stays, and is asked again in the next frame at rest.
 */
export function placeStanding(stood: Stood, top: Vec3, corners: readonly Vec3[], model: readonly Vec3[], sight: Sight, room: Room, round: readonly Vec3[] = model): Placed | null {
  const on = (side: Side, width?: number): Placed | null => placeModel(top, corners, model, sight, room, round, { times: 1, side, width })
  const sides = [stood.side, ...sidesTried(room.handles).filter((other) => other !== stood.side)]
  const { ofShape, before, came } = stood
  if (ofShape === null || !before || stood.inHand) {
    const widths = ofShape === null ? [undefined] : widthsCarried(ofShape, drawn(corners, sight).width)
    for (const side of sides) {
      for (const width of widths) {
        const placed = on(side, width)
        if (placed) return placed
      }
    }
    return null
  }
  const shapeWidth = drawn(corners, sight).width
  // No wider model has a place on any side (`isPlace`).
  const canvas = room.width - 2 * EDGE
  const asked = Math.min(canvas, Math.max(LEAST_WIDTH, ofShape * shapeWidth))
  const most = shapeWidth > before.shape.width ? asked : Math.min(asked, before.width)
  const kept = widest(Math.min(before.width, most), most, (width) => on(stood.side, width))
  const back = kept && stood.rests && came && came.side !== stood.side && kept.width <= came.width + SETTLED_WITHIN ? on(came.side, kept.width) : null
  if (kept) return back ?? kept
  let roomiest: Placed | null = null
  for (const side of sides) {
    const held = widest(roomiest?.width ?? LEAST_WIDTH, canvas, (width) => on(side, width))
    if (held && (!roomiest || held.width > roomiest.width)) roomiest = held
  }
  const { side, width } = roomiest ?? {}
  return side && width && width > most ? widest(LEAST_WIDTH, most, (narrower) => on(side, narrower)) : roomiest
}

/** A placed model at `size` of its size about its foot: the foot stays where it is drawn, and the rest is on the far side of it from the shape. */
export function swollen({ position, scale, foot }: Pick<Placed, 'position' | 'scale' | 'foot'>, size: number): Pick<Placed, 'position' | 'scale'> {
  const about = (footAt: number, at: number): number => footAt + (at - footAt) * size
  return { position: { x: about(foot.x, position.x), y: about(foot.y, position.y), z: about(foot.z, position.z) }, scale: scale * size }
}

/**
 * Where the model stands while it is in hand: on the side of its shape that the small model stands on, the same
 * gap off the shape, `GROWN_TIMES` the size it stands at where that is a place, else the largest size under that, in steps
 * of `GROWN_STEP`, that is one. Null where no larger size has a place: it does not grow.
 */
export function placeGrown(small: Placed, top: Vec3, corners: readonly Vec3[], model: readonly Vec3[], sight: Sight, room: Room, round: readonly Vec3[] = model): Placed | null {
  for (let times = GROWN_TIMES; times > 1 + GROWN_STEP / 2; times -= GROWN_STEP) {
    const placed = placeModel(top, corners, model, sight, room, round, { times, side: small.side, width: small.width })
    if (placed) return placed
  }
  return null
}

/** Where a model is drawn: its origin in the world, its size and its foot. */
export type DrawnAt = Pick<Placed, 'position' | 'scale' | 'foot'>

/**
 * The place `part` of the way from one place of the model to another, place, size and foot together. From the
 * small model's place to the grown one's its near side stays where it is.
 */
export function partWay(small: DrawnAt, grown: DrawnAt, part: number): DrawnAt {
  const mix = (from: number, to: number): number => from + (to - from) * part
  const mixed = (from: Vec3, to: Vec3): Vec3 => ({ x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) })
  return { position: mixed(small.position, grown.position), scale: mix(small.scale, grown.scale), foot: mixed(small.foot, grown.foot) }
}
