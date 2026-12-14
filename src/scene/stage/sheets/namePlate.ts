import { rectUnion } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { TAB, tabGrowth } from './tabSlide'

/**
 * Where the plate of a layer's name hangs for a camera: the one rule that the stage, the fit and the frame of a
 * picture read (NameTab.tsx, ../rig/framing.ts, export/capture.ts). Pure, and it keeps nothing: the
 * same camera gives the same plate, whatever way it came there.
 *
 * The plate faces the camera at every angle: its name runs along the camera's own right and its letters rise
 * along the camera's own up. So, looked at straight from above, it lies flat as print; as the camera comes down it
 * tilts by the same angle; level it hangs upright; from below it leans on toward the reader.
 *
 * It hangs from the rim of its own sheet, outside it, at the corner nearest the reader on the left: the
 * south-west one seen from the south, the south-east one from the east, the north-east one from the north, the
 * north-west one from the west. Seen square to a side its head, the upper edge as the reader sees it, lies along
 * the edge from that corner on. Seen from further round that edge falls to the right on the screen, and a level
 * name beside it would lie over the sheet: the plate moves back along its own line until its end is at the
 * corner (`LEAVE`), where all of it is left of every sheet of the stack and on no shape. Half way to the next side
 * it glides along the rim to the next corner (`GLIDE`). Each of these is a matter of the angle alone, so a slow
 * hand sees a slow move and a still hand a still name.
 *
 * The names of layers whose sheets lie on one plane (a stack with no space between its layers) would hang on each
 * other: they stand as a column (`nameColumns`), each plate under the one before, down the line of its letters.
 */

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** The camera's own right and up, as unit vectors of the space the sheet lies in: across the screen and up it. */
export interface ScreenAxes {
  right: Vec3
  up: Vec3
}

/** A place on the rim of a sheet, on the plane of its layer: where a plate hangs. */
export interface RimPlace {
  head: { x: number; z: number }
  /** The way the rim runs on from there (a unit vector), and how far it runs before its next corner. */
  along: { x: number; z: number }
  left: number
}

export interface NamePlate extends RimPlace, ScreenAxes {
  /** How many times its drawn size the plate is, so that its name can be read from where the camera stands. */
  growth: number
  /** How far before its place on the rim the name begins, along its own line, in world units: all of its width once its end is at that place. */
  back: number
  /** How far past its place on the rim the widest name of its column reaches, along that line, in world units: nothing once its end is at that place. */
  beyond: number
  /**
   * How far under its place on the rim the head of the plate hangs, down the screen, in world units: as far as
   * the edge falls over the part of a name that is beyond that place, so that none of a name is over the sheet.
   */
  drop: number
}

/** The name of a layer as the columns are laid: the sheet of its layer, how high that layer stands, and how wide the name is before it grows. */
export interface SheetName {
  rect: Rect2
  y: number
  width: number
}

/** Where a name hangs among the names of its plane. All in the units of a plate before it grows. */
export interface NameColumn {
  /** The box the plate hangs from the rim of: the sheet of its layer, or the box around the sheets of every layer of its plane. */
  rect: Rect2
  /** How wide the widest name of its column is: the column hangs under its place and slides along its edge as one, by that name. */
  widest: number
  /** How far under the first plate of its column the plate hangs. */
  down: number
  /** How far under the first plate the last one hangs. */
  tall: number
}

/**
 * Where each name hangs among the names of its plane: `names` in the order of the layers, the lowest first. A
 * name alone on its plane hangs from its own sheet. The names of one plane stand as a column at one corner, that
 * of the box around their sheets: the name of the top layer first, each further one a plate's height and a gap
 * under the one before, so that no plate meets another and the column is no wider than its widest name.
 */
export function nameColumns(names: readonly SheetName[]): NameColumn[] {
  const planes = new Map<number, { rect: Rect2; widest: number; names: number }>()
  for (const { rect, y, width } of names) {
    const plane = planes.get(y)
    planes.set(y, plane ? { rect: rectUnion(plane.rect, rect), widest: Math.max(plane.widest, width), names: plane.names + 1 } : { rect, widest: width, names: 1 })
  }
  const pitch = TAB.height + TAB.gap
  const laid = new Map<number, number>()
  return names.map(({ y }) => {
    const { rect, widest, names: inColumn } = planes.get(y)!
    const below = laid.get(y) ?? 0
    laid.set(y, below + 1)
    return { rect, widest, down: (inColumn - 1 - below) * pitch, tall: (inColumn - 1) * pitch }
  })
}

/**
 * The least that the fit of the stage keeps of its size where it backs off to bring the names of the layers whole
 * into the picture: it gives them a tenth, and no more. A name that needs more ends at the edge of the stage: the
 * drawing keeps its size, and the name, which is as large on the screen at every zoom, is a pan away. The fit of
 * the stage reads it (../rig/framing.ts). The fit of a still does not: a picture cannot be panned, so a still backs
 * off as far as its names need (`stillFit` of export/capture.ts).
 */
export const NAMES_BACK_OFF = 0.9

const QUARTER = 90
/** A name seen this many degrees round from square to its edge, or further, has its end at its place on the rim. */
const LEAVE = 15
/** A plate goes on to the next corner over this many degrees of the camera's turn, from half way to the next side on. */
const GLIDE = 10

const RADIANS = Math.PI / 180
const part = (value: number): number => Math.min(Math.max(value, 0), 1)

/** How far round the drawing the camera is, in degrees from the south: 90 from the east, 180 from the north, 270 from the west. */
export function turnRound(right: Vec3): number {
  const degrees = Math.atan2(-right.z, right.x) / RADIANS
  return ((degrees % 360) + 360) % 360
}

/** The four edges of a sheet in the order the camera goes round them, each from its first corner: south, east, north, west. */
function rimOf(rect: Rect2): { x: number; z: number; alongX: number; alongZ: number; length: number }[] {
  const wide = rect.maxX - rect.minX
  const deep = rect.maxZ - rect.minZ
  return [
    { x: rect.minX, z: rect.maxZ, alongX: 1, alongZ: 0, length: wide },
    { x: rect.maxX, z: rect.maxZ, alongX: 0, alongZ: -1, length: deep },
    { x: rect.maxX, z: rect.minZ, alongX: -1, alongZ: 0, length: wide },
    { x: rect.minX, z: rect.minZ, alongX: 0, alongZ: 1, length: deep },
  ]
}

/**
 * The plate of a name on the sheet `rect` for a camera with these screen axes. `wide` is how wide the name is
 * before it grows, `widest` how wide the widest name of its column is (`nameColumns`: its own where it hangs
 * alone). `pixelsAt` says how many screen pixels a world unit covers at a place on the rim: the plate grows until
 * its letters are readable there.
 */
export function namePlate(axes: ScreenAxes, rect: Rect2, wide: number, pixelsAt: (place: RimPlace) => number, widest = wide): NamePlate {
  const quarters = turnRound(axes.right) / QUARTER
  const side = Math.floor(quarters)
  const past = (quarters - side) * QUARTER
  const glided = part((past - QUARTER / 2) / GLIDE)
  // Past the glide the plate hangs at the next corner, at the start of the edge that leads on from there.
  const next = glided === 1
  const edge = rimOf(rect)[(side + (next ? 1 : 0)) % 4]
  const gone = next ? 0 : glided
  const place: RimPlace = {
    head: { x: edge.x + edge.alongX * edge.length * gone, z: edge.z + edge.alongZ * edge.length * gone },
    along: { x: edge.alongX, z: edge.alongZ },
    left: edge.length * (1 - gone),
  }
  const growth = tabGrowth(pixelsAt(place))
  // How far round from square to that edge the camera is: past square, the edge falls to the right on the screen.
  const slant = next ? past - QUARTER : past
  // How much of a name is before its place: each name of a column by its own width, so that each ends at the corner.
  const moved = part(slant / LEAVE) * (1 - gone)
  const back = wide * growth * moved
  const beyond = Math.max(wide, widest) * growth * (1 - moved)
  // Looked down on, an edge falls by as much of its run as the sine of how steeply the camera looks down.
  const lookingDown = Math.max(0, axes.right.z * axes.up.x - axes.right.x * axes.up.z)
  const drop = lookingDown * Math.max(0, Math.min(beyond * Math.tan(slant * RADIANS), place.left * Math.sin(slant * RADIANS)))
  return { ...place, right: axes.right, up: axes.up, growth, back, beyond, drop }
}

/**
 * The four corners of a plate that is `width` wide before it grows, on a layer at the height `y`: the two of its
 * lower edge, where the name begins and where it ends, then the two of its head above them. `down` is how far
 * under the first plate of its column the plate hangs (`nameColumns`), down the line of its letters.
 */
export function plateCorners(plate: NamePlate, y: number, width: number, down = 0): Vec3[] {
  const { head, right, up, growth, back, drop } = plate
  const corners: Vec3[] = []
  for (const across of [-drop - (down + TAB.height) * growth, -drop - down * growth]) {
    for (const along of [-back, width * growth - back]) {
      corners.push({ x: head.x + right.x * along + up.x * across, y: y + right.y * along + up.y * across, z: head.z + right.z * along + up.z * across })
    }
  }
  return corners
}
