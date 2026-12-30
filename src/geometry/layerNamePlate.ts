import { CUT, CUT_KEEPS } from '../model/accountId'
import { rectUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { widestOf } from '../model/letters'
import type { Vec2 } from '../model/types'
import { roughTabWidth, TAB, tabGrowth } from './layerNameTab'
import { outlineExit } from './outline'

/**
 * Where the plate of a layer's name hangs for a camera: the one rule that the stage, the fit and the frame of a
 * picture read (scene/stage/sheets/NameTab.tsx, scene/stage/rig/framing.ts, export/capture.ts), and what reckons a
 * picture without a window (api/fittedScale.ts). Pure, and it keeps nothing: the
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
 * On a sheet with an outline of its own (every one but the square: scene/stage/sheets/sheetBox.ts,
 * `nameRim`) the plate hangs from the rim, not from the box around it: its place is where the line from the middle of the sheet through its place on the box leaves the rim,
 * and it hangs under that place by as much as the rim falls, on the screen, over the stretch of the name and of
 * the button at its end (`rimFall`). So its head touches the rim, or lies a little under it where the button
 * needs the room, and none of it is over the sheet, from every side. A name is drawn no wider there than the
 * rim goes on falling (`room`, `rimReach`): a longer one ends with the mark of a cut where the rim turns up, so
 * that its plate stays under the side of its own sheet.
 *
 * The names of layers whose sheets lie on one plane (a stack with no space between its layers) would hang on each
 * other: they stand as a column (`nameColumns`), each plate under the one before, down the line of its letters.
 * The layers of one storey lie on one plane by what they are: there the names of sheets that lie beside each
 * other, touching or no further apart than the widest step of a grid (`BESIDE`), stand as a column at the corner
 * of the box around those sheets, left of them all. So the two halves of a split layer, whose sheets lie a step
 * apart, have their names together where no shape of either stands before one of them. A sheet that lies
 * further from its mates keeps its name at its own rim. Such a name is left of its own sheet alone: it may lie
 * over the sheet of a mate that the camera sees in front of it.
 *
 * A column draws so many names and no more (`NAMES_IN_COLUMN`). Where it leaves names out, one more plate hangs
 * under its lowest name and says how many (`NameColumn.more`, `moreNamesSays`): the column is as tall and as wide
 * with it, and the fit and the frame count its corners as they count those of a name (`platesOf`).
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
  /**
   * How wide a name may be drawn there, in the units of a plate before it grows: on a rim of its own, as wide as
   * the rim goes on falling from its place (`rimReach`), and the least of a cut name where that is less; any width
   * on the box of a sheet. `back`, `beyond`, `drop` and the corners of the plate are those of the name as drawn.
   */
  room: number
}

/**
 * Where a name that is drawn may go in a picture, as its group says it (`userData.way`): its place on the edge of
 * its sheet, the rest of that edge from there, both on the plane of the sheet, and how many times its usual size
 * the drawing says it is.
 */
export interface NameWay {
  x: number
  z: number
  edgeX: number
  edgeZ: number
  own: number
}

/** The name of a layer as the columns are laid: the sheet of its layer, how high that layer stands, and how wide the name is before it grows. */
export interface SheetName {
  rect: Rect2
  y: number
  width: number
  /** The rim of that sheet where its name hangs from one (scene/stage/sheets/sheetBox.ts, `nameRim`). */
  rim?: readonly Vec2[] | null
  /** The number of the storey of its layer (model/storey.ts, `storeyPlaces`). Left out, its plane is laid as one column. */
  floor?: number
  /** The layer in hand, where the caller knows one: its name is never left out of its column. */
  inHand?: boolean
}

/** Where a name hangs among the names of its plane. All in the units of a plate before it grows. */
export interface NameColumn {
  /** The box the plate hangs from the rim of: the sheet of its layer, or the box around the sheets of every layer of its column. */
  rect: Rect2
  /** How wide the widest name of its column is: the column hangs under its place and slides along its edge as one, by that name. */
  widest: number
  /** How far under the first plate of its column the plate hangs. */
  down: number
  /** How far under the first plate the last one hangs: the lowest name, or the plate that counts the names left out. */
  tall: number
  /** The rim that the plate hangs from: that of its own sheet, for a name alone in its column whose sheet has such a rim. */
  rim?: readonly Vec2[]
  /** No plate is drawn for this name: its column holds more names than it draws (`NAMES_IN_COLUMN`). */
  leftOut?: true
  /** How large the letters of the name are in the drawing, in world units, where it says so (`DocSettings.layerFontSize`). */
  size?: number
  /** How many names its column leaves out, on the one name whose plate hangs lowest: the plate that says so hangs under that plate, at `tall`. */
  more?: number
}

/**
 * The most plates that a column draws. A column grows down the screen by a plate for each name, and a picture
 * is fitted around its names: a few names are a margin, a few hundred would be the picture. Twelve plates are
 * about a third of the height of a window at the size a name is read at, and no drawing that ships has more
 * than eight layers, so every column of those is drawn whole.
 */
export const NAMES_IN_COLUMN = 12

/** The name of the group of the plate that counts on the stage (scene/stage/sheets/MoreNames.tsx): no `sheet-tab`, so whoever walks the names of the layers meets no layer there. */
export const MORE_NAMES = 'sheet-more'

/** What the last plate of a column says of the names that the column leaves out. */
export function moreNamesSays(count: number): string {
  return count === 1 ? '1 more layer' : `${count} more layers`
}

/**
 * The plates that a name brings into a picture, each by how wide it is before it grows and how far under the
 * first plate of its column it hangs: its own, `width` wide, and with the lowest name of a column that leaves
 * names out the plate that counts them, as wide as its words are reckoned before they are measured.
 */
export function platesOf(column: NameColumn, width: number): { width: number; down: number }[] {
  const own = { width, down: column.down }
  return column.more ? [own, { width: roughTabWidth(moreNamesSays(column.more)), down: column.tall }] : [own]
}

/**
 * How far apart two sheets of one storey may lie, in the units of the drawing, and still have their names in one
 * column: the widest step that a grid may have (model/validate.ts, `gridSize`). Sheets that are laid side by
 * side lie a step of the grid apart at the most, so on every grid their names stand together; the rule is
 * handed no grid, and asks none.
 */
export const BESIDE = 200

/** Whether two sheets lie beside each other: they share a point, or the gap between them is no wider than `BESIDE` on either axis. */
const beside = (a: Rect2, b: Rect2): boolean => a.minX - b.maxX <= BESIDE && b.minX - a.maxX <= BESIDE && a.minZ - b.maxZ <= BESIDE && b.minZ - a.maxZ <= BESIDE

/**
 * The names of one plane as the columns they stand in, each a list of places in `names`, the lowest layer first.
 * Layers of several storeys on one plane (a stack with no space between its layers), and names that say no
 * storey, are one column. The layers of one storey are parted by where their sheets lie: sheets that lie beside
 * each other (`beside`), straight or through a chain of others, are one column, and a sheet that lies beside
 * none is a column of its own. Each pair of sheets is asked once.
 */
function columnsOf(names: readonly SheetName[], plane: readonly number[]): number[][] {
  const floor = names[plane[0]].floor
  if (floor === undefined || plane.some((at) => names[at].floor !== floor)) return [[...plane]]
  // Each sheet starts as a group of its own; two groups with sheets that lie beside each other become one, under the lower layer.
  const group = plane.map((_, place) => place)
  const lead = (place: number): number => {
    while (group[place] !== place) place = group[place]
    return place
  }
  plane.forEach((at, place) => {
    for (let earlier = 0; earlier < place; earlier++) {
      if (!beside(names[at].rect, names[plane[earlier]].rect)) continue
      const [low, high] = [lead(earlier), lead(place)].sort((a, b) => a - b)
      group[high] = low
    }
  })
  const columns = new Map<number, number[]>()
  plane.forEach((at, place) => {
    const first = lead(place)
    const column = columns.get(first)
    if (column) column.push(at)
    else columns.set(first, [at])
  })
  return [...columns.values()]
}

/**
 * The names of a column that are drawn, the lowest layer first: all of a column of no more than
 * `NAMES_IN_COLUMN`; of a longer one those of its highest layers, and that of the layer in hand in the place of
 * the lowest of them where it is not among them.
 */
function drawnOf(names: readonly SheetName[], column: readonly number[]): readonly number[] {
  if (column.length <= NAMES_IN_COLUMN) return column
  const highest = column.slice(-NAMES_IN_COLUMN)
  const inHand = column.find((at) => names[at].inHand)
  return inHand === undefined || highest.includes(inHand) ? highest : [inHand, ...highest.slice(1)]
}

/**
 * Where each name hangs among the names of its plane: `names` in the order of the layers, the lowest first. A
 * name alone in its column hangs from its own sheet. The names of a column (`columnsOf`) stand at one corner, that
 * of the box around their sheets: the name of the top layer first, each further one a plate's height and a gap
 * under the one before, so that no plate meets another and the column is no wider than its widest name. A column
 * hangs from the box around its sheets, whatever their outlines. It is as tall and as wide as the names that it
 * draws (`drawnOf`); a name that it leaves out says so (`leftOut`) and has no plate. A column that leaves names
 * out is one plate and one gap taller, and as wide as the words of that plate where they are the widest: its
 * lowest name says how many are left out (`more`). `size`: how large the drawing says the names of its layers are.
 */
export function nameColumns(names: readonly SheetName[], size?: number): NameColumn[] {
  const planes = new Map<number, number[]>()
  names.forEach(({ y }, at) => {
    const plane = planes.get(y)
    if (plane) plane.push(at)
    else planes.set(y, [at])
  })
  const pitch = TAB.height + TAB.gap
  const laid: NameColumn[] = []
  for (const plane of planes.values()) {
    for (const column of columnsOf(names, plane)) {
      const rect = column.map((at) => names[at].rect).reduce(rectUnion)
      const drawn = drawnOf(names, column)
      const more = column.length - drawn.length
      const widest = Math.max(...drawn.map((at) => names[at].width), ...(more ? [roughTabWidth(moreNamesSays(more))] : []))
      const rim = column.length === 1 ? names[column[0]].rim : null
      // How far under the first plate the lowest name hangs; the plate that counts hangs one step under it.
      const lowest = (drawn.length - 1) * pitch
      const tall = lowest + (more ? pitch : 0)
      for (const at of column) laid[at] = { rect, widest, down: 0, tall, leftOut: true }
      drawn.forEach((at, below) => {
        laid[at] = { rect, widest, down: lowest - below * pitch, tall, ...(rim ? { rim } : {}), ...(more && below === 0 ? { more } : {}), ...(size === undefined ? {} : { size }) }
      })
    }
  }
  return laid
}

/**
 * The least that the fit of the stage keeps of its size where it backs off to bring the names of the layers whole
 * into the picture: it gives them a tenth, and no more. A name that needs more ends at the edge of the stage: the
 * drawing keeps its size, and the name, which is as large on the screen at every zoom, is a pan away. The fit of
 * the stage reads it (scene/stage/rig/framing.ts). The fit of a still does not: a picture cannot be panned, so a still backs
 * off as far as its names need (`stillFit` of export/capture.ts).
 */
export const NAMES_BACK_OFF = 0.9

const QUARTER = 90
/** A name seen this many degrees round from square to its edge, or further, has its end at its place on the rim. */
const LEAVE = 15
/** A plate goes on to the next corner over this many degrees of the camera's turn, from half way to the next side on. */
const GLIDE = 10

/**
 * How far past the end of a plate that hangs from a rim the rim is kept clear, in the units of a plate before it
 * grows: the room of the button that stands at the end of the plate (scene/stage/sheets/tabButtons.ts), so that it lies on the
 * sheet as little as the plate does.
 */
const PAST_PLATE = TAB.height * 1.25

/**
 * The least room of a name on a rim, in the units of a plate before it grows: that of the fewest letters that a
 * cut line keeps and of its mark, each as wide as a letter is drawn at the most, with the pads of the plate. So
 * the letters that a cut keeps always have their room, and a name no wider than this is never cut.
 */
const LEAST_ROOM = TAB.pad * 2 + (TAB.fontSize * (CUT_KEEPS + 1) * widestOf(CUT)) / 1000

/** Two heights on the screen, or two places across a sheet, that are nearer than this are one. */
const SAME = 1e-6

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

/** Where the line from the middle of a sheet through a place on the edge of its box leaves the rim of the sheet. */
function onRim(rect: Rect2, rim: readonly Vec2[], at: Vec2): Vec2 {
  const x = (rect.minX + rect.maxX) / 2
  const z = (rect.minZ + rect.maxZ) / 2
  const exit = outlineExit(
    rim.map((corner) => ({ x: corner.x - x, z: corner.z - z })),
    at.x - x,
    at.z - z,
  )
  return { x: x + exit.x, z: z + exit.z }
}

/**
 * How far a rim falls on the screen under a place of it, over the stretch of a name that reaches from `from` to
 * `to` along the camera's right, counted from that place: the lowest that any part of the rim over that stretch
 * lies under the place, and nothing where none does.
 */
function rimFall(rim: readonly Vec2[], head: Vec2, axes: ScreenAxes, from: number, to: number): number {
  const along = (corner: Vec2) => (corner.x - head.x) * axes.right.x + (corner.z - head.z) * axes.right.z
  const under = (corner: Vec2) => -((corner.x - head.x) * axes.up.x + (corner.z - head.z) * axes.up.z)
  let fall = 0
  rim.forEach((corner, i) => {
    const next = rim[(i + 1) % rim.length]
    const [a, b] = [along(corner), along(next)]
    const [first, last] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))]
    if (first > last) return
    // The side between the two corners, where it enters the stretch and where it leaves it.
    for (const at of [first, last]) {
      const part = a === b ? 0 : (at - a) / (b - a)
      fall = Math.max(fall, under(corner) + (under(next) - under(corner)) * part, a === b ? under(next) : 0)
    }
  })
  return fall
}

/**
 * How far along the camera's right, from a place of it, a rim goes on falling on the screen: as far as its lowest
 * place as the camera sees it, the far end of a level stretch there. A side of the rim that lies on the edge of
 * the box that the plate runs along (`edge`, one of `rimOf`) is run along to its far end, as the edge of a square
 * sheet is: seen from before square to it, it rises on the screen from its first corner. Nothing, or less, where
 * the rim rises from the place on.
 */
function rimReach(rim: readonly Vec2[], head: Vec2, axes: ScreenAxes, edge: ReturnType<typeof rimOf>[number]): number {
  const along = (corner: Vec2) => (corner.x - head.x) * axes.right.x + (corner.z - head.z) * axes.right.z
  const under = (corner: Vec2) => -((corner.x - head.x) * axes.up.x + (corner.z - head.z) * axes.up.z)
  const onEdge = (corner: Vec2) => Math.abs((corner.x - edge.x) * edge.alongZ - (corner.z - edge.z) * edge.alongX) < SAME
  let lowest = -Infinity
  let reach = -Infinity
  rim.forEach((corner, i) => {
    const next = rim[(i + 1) % rim.length]
    if (onEdge(corner) && onEdge(next)) reach = Math.max(reach, along(corner), along(next))
    if (under(corner) > lowest + SAME) lowest = under(corner)
  })
  for (const corner of rim) if (under(corner) > lowest - SAME) reach = Math.max(reach, along(corner))
  return reach
}

/**
 * The plate of a name on the sheet `rect` for a camera with these screen axes. `wide` is how wide the name is
 * before it grows, `widest` how wide the widest name of its column is (`nameColumns`: its own where it hangs
 * alone). `pixelsAt` says how many screen pixels a world unit covers at a place on the rim: the plate grows until
 * its letters are readable there. `rim`: the rim that the plate hangs from (`NameColumn.rim`);
 * left out for a plate that hangs from the box of its sheet. `size`: how large the drawing says the letters are
 * (`NameColumn.size`); left out, they are of the usual size.
 */
export function namePlate(axes: ScreenAxes, rect: Rect2, wide: number, pixelsAt: (place: RimPlace) => number, widest = wide, rim?: readonly Vec2[], size?: number): NamePlate {
  const quarters = turnRound(axes.right) / QUARTER
  const side = Math.floor(quarters)
  const past = (quarters - side) * QUARTER
  const glided = part((past - QUARTER / 2) / GLIDE)
  // Past the glide the plate hangs at the next corner, at the start of the edge that leads on from there.
  const next = glided === 1
  const edge = rimOf(rect)[(side + (next ? 1 : 0)) % 4]
  const gone = next ? 0 : glided
  const onBox = { x: edge.x + edge.alongX * edge.length * gone, z: edge.z + edge.alongZ * edge.length * gone }
  const place: RimPlace = {
    head: rim ? onRim(rect, rim, onBox) : onBox,
    along: { x: edge.alongX, z: edge.alongZ },
    left: edge.length * (1 - gone),
  }
  const growth = tabGrowth(pixelsAt(place), size)
  // How far round from square to that edge the camera is: past square, the edge falls to the right on the screen.
  const slant = next ? past - QUARTER : past
  // How much of a name is before its place: each name of a column by its own width, so that each ends at the corner.
  const moved = part(slant / LEAVE) * (1 - gone)
  // On a rim the part of a name beyond its place, with the button, ends where the rim stops falling: all of a
  // name once its end is at its place, and never less than the least of a cut name.
  const room = rim ? Math.max(LEAST_ROOM, rimReach(rim, place.head, axes, edge) / growth - PAST_PLATE) / (1 - moved) : Infinity
  const back = Math.min(wide, room) * growth * moved
  const beyond = Math.min(Math.max(wide, widest), room) * growth * (1 - moved)
  // Looked down on, an edge falls by as much of its run as the sine of how steeply the camera looks down.
  const lookingDown = Math.max(0, axes.right.z * axes.up.x - axes.right.x * axes.up.z)
  const drop = rim ? rimFall(rim, place.head, axes, -back, beyond + PAST_PLATE * growth) : lookingDown * Math.max(0, Math.min(beyond * Math.tan(slant * RADIANS), place.left * Math.sin(slant * RADIANS)))
  return { ...place, right: axes.right, up: axes.up, growth, back, beyond, drop, room }
}

/**
 * The four corners of the plate of a name that is `width` wide before it grows, as much of it as is drawn
 * (`NamePlate.room`), on a layer at the height `y`: the two of its
 * lower edge, where the name begins and where it ends, then the two of its head above them. `down` is how far
 * under the first plate of its column the plate hangs (`nameColumns`), down the line of its letters.
 */
export function plateCorners(plate: NamePlate, y: number, width: number, down = 0): Vec3[] {
  const { head, right, up, growth, back, drop, room } = plate
  const corners: Vec3[] = []
  for (const across of [-drop - (down + TAB.height) * growth, -drop - down * growth]) {
    for (const along of [-back, Math.min(width, room) * growth - back]) {
      corners.push({ x: head.x + right.x * along + up.x * across, y: y + right.y * along + up.y * across, z: head.z + right.z * along + up.z * across })
    }
  }
  return corners
}
