import { hexagonInset, nodeFootprint, parallelogramSkew, standingOutline } from '../../geometry/outline'
import type { CompassSide } from '../../geometry/outline'
import { facedOnStage } from '../../geometry/stageSides'
import { zoneTab } from '../../geometry/zoneTab'
import type { TabbedZone, ZoneTab } from '../../geometry/zoneTab'
import { zoneTitle } from '../../geometry/zoneTitle'
import { nodeLabelPlacement } from '../../model/defaults'
import type { LabelPlacement } from '../../model/defaults'
import { rotateLocal } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { NodeItem, ShapeKind, Size3, Vec2 } from '../../model/types'
import { displayText } from './labelText'
import { fontVariant, layoutText } from './textFit'

/**
 * Where labels go and how much room they have. The name of a shape lies level on the stage however the shape is
 * rotated: it is laid from the middle of the shape, in the room of the shape as it stands (`standingSize`).
 *
 * The inline label editor (scene/overlay/labelFrame.ts) lays its text box over the label, so the insets and
 * gaps here must stay equal to the ones it uses: face labels 8 in from the west and east edges, captions 8
 * south of the footprint and at least 140 wide, floating labels 10 above the top face. The title of a zone
 * lies where the one rule of it says (geometry/zoneTitle.ts): `cornerTitle` reads it for the stage.
 */

/** Inset of a face label from the footprint's west and east edges. */
export const FACE_INSET = 8
/** Gap between the footprint's south edge and a caption below it. */
export const CAPTION_GAP = 8
/** A caption is not confined to its footprint: it may run this wide before it wraps. */
export const CAPTION_MIN_WIDTH = 140
/** How far a zone's title stands in from the north and the west edge of a zone that wears no sign, as the rule of it answers. */
export const CORNER_INSET = zoneTitle({ width: 0, fontSize: 0 }).north
/** How far above the top face a floating (camera-facing) label hovers, to the bottom of its text. */
export const FLOAT_GAP = 10
/** How far a flat label is raised off the surface it lies on, so the two never share a depth. */
export const LABEL_LIFT = 0.5
/**
 * The tag behind a floating label, as fractions of the label's font size: the room either side of its words,
 * the room over and under them, and the round of its corners. The scene cuts the tag by them, the inline label
 * editor lays its box by them and the readable names keep clear of the tag by them.
 */
export const TAG_PAD_X = 0.5
export const TAG_PAD_Y = 0.16
export const TAG_RADIUS = 0.42

/** How wide the border round a tag is, for a shape whose own border is `strokeWidth` wide: none where the shape has none. */
export function tagBorder(strokeWidth: number): number {
  return strokeWidth > 0 ? Math.max(1, Math.min(strokeWidth, 2)) * 0.6 : 0
}

export interface LabelBox {
  /** Width the text wraps at. */
  maxWidth: number
  /** Room for the text block along the shape's depth; the font shrinks to stay within it. */
  maxHeight: number
}

/**
 * Room for a label lying on the top face. Shapes with slanted or curved sides have less of it than their
 * footprint suggests: the box is the largest comfortable rectangle around the centre.
 */
export function faceLabelBox(kind: ShapeKind, size: Size3, fontSize: number): LabelBox {
  const { width, depth } = size
  let maxWidth = width - FACE_INSET * 2
  let maxHeight = depth - 12
  switch (kind) {
    case 'diamond':
      maxWidth = width * 0.6
      maxHeight = depth * 0.5
      break
    case 'ellipse':
    case 'cylinder':
      maxWidth = width * 0.74
      maxHeight = depth * 0.64
      break
    case 'cloud':
      maxWidth = width * 0.68
      maxHeight = depth * 0.58
      break
    case 'hexagon':
      maxWidth = width - hexagonInset(width, depth) * 0.8 - FACE_INSET * 2
      break
    case 'parallelogram':
      maxWidth = width - parallelogramSkew(width, depth) * 1.25 - FACE_INSET * 2
      break
    case 'pipe':
      // between the collars, on the flat-ish crown of the tube
      maxWidth = width * 0.68
      maxHeight = depth * 0.72
      break
    case 'text':
      // Free text is its own box: it wraps at the footprint and is never shrunk.
      maxHeight = Infinity
      break
    default:
      break
  }
  return { maxWidth: Math.max(fontSize, maxWidth), maxHeight: Math.max(fontSize, maxHeight) }
}

/** Wrapping width of a floating label: it is not confined by the face, only kept about as wide as its shape. */
export function floatingLabelWidth(size: Size3, fontSize: number): number {
  return Math.max(fontSize, size.width - FACE_INSET * 2)
}

/** How wide the words on a shape's tag may run: a caption is not confined to its shape's width lying down, and is not standing up. */
export function tagWidth(placement: LabelPlacement, size: Size3, fontSize: number): number {
  return placement === 'below' ? captionWidth(size) : floatingLabelWidth(size, fontSize)
}

/**
 * The block of text a standing tag is cut to (see `FloatingLabel`): as predicted from the label font, as wide
 * as its longest word, or, for a text that has said how large it was really drawn (one painted with the
 * system's fonts, whose widths no prediction knows), exactly that. The tag is this block and a little padding,
 * so it covers all of its text.
 */
export function tagBlock(estimate: { width: number; height: number }, drawn: { width: number; height: number } | null): { width: number; height: number } {
  if (drawn && drawn.width > 0 && drawn.height > 0) return { width: drawn.width, height: drawn.height }
  return { width: estimate.width, height: estimate.height }
}

/** Wrapping width of a caption below the footprint. */
export function captionWidth(size: Size3): number {
  return Math.max(size.width, CAPTION_MIN_WIDTH)
}

/** The block a caption takes under its shape; see `captionBlock`. */
export interface CaptionBlock {
  /** Width of its widest line. It is centred under the shape. */
  width: number
  /** Its extent southward: every line at the caption's line height. */
  depth: number
  /** From the south edge of the footprint's bounds to the top of the block. */
  gap: number
}

/**
 * The southernmost point of a shape's footprint, in its own frame (its z): what a caption's `gap` is measured
 * from, so `footprintSouth(node) + captionBlock(node).gap` is the top of the caption. Pure, like `captionBlock`.
 */
export function footprintSouth(node: Pick<NodeItem, 'kind' | 'size' | 'art' | 'artSvg'>): number {
  const half = node.size.depth / 2
  // Every basic shape reaches the south edge of its box. A picture is fitted into its box, not stretched, and
  // need not: its footprint follows what is drawn.
  if (node.kind !== 'art') return half
  let south = -Infinity
  for (const p of nodeFootprint(node)) south = Math.max(south, p.z)
  return Number.isFinite(south) ? Math.min(south, half) : half
}

/**
 * The block a shape's name takes under it, in world units; null when the name is not under the shape or is empty.
 *
 * In the shape's own frame (it turns with the shape): the block is centred on the shape's x, its top is `gap`
 * south of the south edge of the footprint's bounds (the largest z of `nodeFootprint(node)`: half the depth
 * for every basic shape, less for a picture that stops short of the south edge of its box), and it runs
 * `depth` further south. This is the caption exactly as the scene draws it: the same text (`displayText`),
 * wrapped at `captionWidth`, at the shape's font size, weight and slant, every line `LINE_HEIGHT` tall.
 * Connectors leaving southward start below it, and the flat exports and the examples' checks keep it clear.
 */
export function captionBlock(node: NodeItem): CaptionBlock | null {
  if (nodeLabelPlacement(node) !== 'below') return null
  const { size, style } = node
  const text = displayText(node.label, style.font)
  if (text === '') return null
  const block = layoutText(text, style.fontSize, captionWidth(size), fontVariant(style.bold, style.italic), style.font)
  return { width: block.width, depth: block.height, gap: nameGap(node) }
}

/** From the south of a shape's footprint to the top of the name under it. */
function nameGap(node: Pick<NodeItem, 'kind' | 'size' | 'art' | 'artSvg'>): number {
  return node.size.depth / 2 + CAPTION_GAP - footprintSouth(node)
}

/**
 * The room of a shape as it stands on the stage, which wraps its name wherever the name is written (on the face,
 * under the shape, in the corner of a zone): turned a quarter, its width and its depth have changed places. At
 * any other turn it is the room of the nearer quarter, the one `facedOnStage` counts.
 */
export function standingSize(node: NodeItem): Size3 {
  const south = facedOnStage(node, 's')
  return south === 'e' || south === 'w' ? { ...node.size, width: node.size.depth, depth: node.size.width } : node.size
}

/** Asked in every frame for the names that are read from afar: reckoned once for a shape as it is. */
const tops = new WeakMap<NodeItem, number>()

/**
 * Where a name under a shape begins, counted south from the middle of the shape: the gap of a name under the
 * lowest point of the shape as it stands on the stage. For a shape that is not rotated that is the south edge
 * of its box.
 */
export function nameTop(node: NodeItem): number {
  if (node.rotation === 0) return node.size.depth / 2 + CAPTION_GAP
  let top = tops.get(node)
  if (top === undefined) {
    let south = -Infinity
    for (const p of standingOutline(node)) south = Math.max(south, p.z)
    top = (Number.isFinite(south) ? south : node.size.depth / 2) + nameGap(node)
    tops.set(node, top)
  }
  return top
}

/** The room the name under a shape takes on the sheet, counted from the middle of the shape; see `nameRoom`. */
export interface NameRoom {
  /** Half its width: it is centred under the shape. */
  halfWidth: number
  /** Where it begins and ends southward (z). */
  top: number
  bottom: number
}

/**
 * The room the name written under a shape takes (`captionBlock`, from `footprintSouth` on), with `air` kept
 * free west, east and south of it, or null when there is no such room: the name is elsewhere (on the face, in
 * the corner) or empty, the text layout cannot measure it, or a number of the room is no use.
 *
 * These are the numbers of the name under a shape that is not rotated. Whatever must know where the name lies
 * on the stage asks `nameOnStage`, which reads them here.
 */
export function nameRoom(node: NodeItem, air = 0): NameRoom | null {
  let block: CaptionBlock | null
  try {
    block = captionBlock(node)
  } catch {
    // A name the text layout cannot measure is no name: neither the dots nor the routes go down with it.
    return null
  }
  // No test of the depth: a width means a font size above nothing, and every line is as tall as its font.
  if (!block || !(block.width > 0)) return null
  const top = footprintSouth(node) + block.gap
  const room = { halfWidth: block.width / 2 + air, top, bottom: top + block.depth + air }
  // A top that is no number gives no bottom either, so these two hold all three.
  return Number.isFinite(room.halfWidth) && Number.isFinite(room.bottom) ? room : null
}

/** The name written under a shape as it lies on the stage; see `nameOnStage`. */
export interface StageName extends NameRoom {
  /** The side of the stage that the name lies under. */
  side: CompassSide
  /** Its four corners on the stage: the two ends of its top, then the two ends of its bottom, going round. */
  corners: readonly [Vec2, Vec2, Vec2, Vec2]
  /** The middle of the shape: `halfWidth` is counted across the name from it, `top` and `bottom` south of it. */
  middle: Vec2
}

/** What says the frame of a name: enough to carry a place into it and out of it. */
type NameFrame = Pick<StageName, 'middle'>

/** The side of the stage under which the name of a shape lies, however the shape is rotated. */
export const NAME_SIDE: CompassSide = 's'

/**
 * Where the name written under a shape lies on the stage: its room (`nameRoom`, with `air` kept free west, east
 * and south of it), the side of the stage it lies under and its four corners there. Null when there is no such
 * room, or a number of it is no use.
 *
 * The name of a rotated shape stays level: it reads left to right under the south of the stage, centred under
 * the middle of the shape, its top the gap of a name under the lowest point of the shape as it stands
 * (`nameTop`), wrapped by the room of the shape as it stands (`standingSize`). Under a shape that is not
 * rotated it is `nameRoom` to the number.
 *
 * The one answer for whatever must know where that name lies: the router and the ends of connectors, the loops,
 * the connection dots, the pointer, the fit of the view and of a saved picture, the bars and cards that keep
 * off a name, and the line of numbers that hangs under it. None of them reckons the room itself: `intoName`
 * carries a place of the stage into the frame of the name (from the middle of the shape, level with the stage)
 * and `outOfName` carries it back.
 */
export function nameOnStage(node: NodeItem, air = 0): StageName | null {
  const level = node.rotation !== 0
  const room = nameRoom(level ? { ...node, size: standingSize(node) } : node, air)
  if (!room) return null
  const { halfWidth } = room
  const top = level ? nameTop(node) : room.top
  const bottom = level ? top + (room.bottom - room.top) : room.bottom
  const frame = { middle: { x: node.position.x, z: node.position.z } }
  const corners = [outOfName(frame, -halfWidth, top), outOfName(frame, halfWidth, top), outOfName(frame, halfWidth, bottom), outOfName(frame, -halfWidth, bottom)] as const
  if (!corners.every((corner) => Number.isFinite(corner.x) && Number.isFinite(corner.z))) return null
  return { halfWidth, top, bottom, side: NAME_SIDE, corners, ...frame }
}

/** A place of the frame of a name, on the stage. */
export function outOfName(name: NameFrame, x: number, z: number): Vec2 {
  return { x: name.middle.x + x, z: name.middle.z + z }
}

/** A place of the stage, in the frame of a name. */
export function intoName(name: NameFrame, place: Vec2): Vec2 {
  return { x: place.x - name.middle.x, z: place.z - name.middle.z }
}

/** The box round a name on the stage. */
export function nameBox(name: Pick<StageName, 'corners'>): Rect2 {
  const xs = name.corners.map((corner) => corner.x)
  const zs = name.corners.map((corner) => corner.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** The title of a zone on the stage: where its first row begins, from the middle of the zone as it stands, and the width its lines wrap at. */
export interface CornerTitle {
  x: number
  z: number
  width: number
  /** Where a picture before the title begins, from the middle of the zone: its top is level with the top of the first row. */
  sign: number
}

/**
 * Where the title of a zone of this size lies and wraps: the one rule of a zone's title (geometry/zoneTitle.ts),
 * read from the zone's middle. `signWidth`: how wide the picture before the title is, where the zone wears one.
 * `radius`: the corner radius that the zone draws, where its style says one: the title begins past the arc.
 */
export function cornerTitle(size: Size3, fontSize: number, signWidth = 0, radius?: number): CornerTitle {
  const title = zoneTitle({ width: size.width, fontSize, radius }, signWidth)
  return { x: -size.width / 2 + title.west, z: -size.depth / 2 + title.north, width: title.width, sign: -size.width / 2 + title.sign }
}

/** Wrapping width of a zone's title. */
export function cornerLabelWidth(size: Size3, fontSize: number): number {
  return cornerTitle(size, fontSize).width
}

/**
 * The tab under the title of a zone on the stage: the one rule of the plate (geometry/zoneTab.ts), its sides read
 * from the middle of the zone as it stands, as `cornerTitle` reads the title. `block`: the words of the title as
 * the stage measures them. Nothing where the zone keeps its title with no plate.
 */
export function titleTab(zone: TabbedZone, block: { width: number; height: number }): ZoneTab | null {
  const tab = zoneTab(zone, block)
  if (!tab) return null
  const west = -zone.size.width / 2
  const north = -zone.size.depth / 2
  const cut = tab.cut && { cut: tab.cut.map(({ x, z }) => ({ x: west + x, z: north + z })) }
  return { ...tab, west: west + tab.west, east: west + tab.east, north: north + tab.north, south: north + tab.south, ...cut }
}

/**
 * The room of a name on the face of artwork as the shape stands: its middle goes round with the shape, and at
 * the quarter turn that `standingSize` counts its width and its depth change places.
 */
export function standingFaceSpot(node: NodeItem, spot: FaceSpot): FaceSpot {
  if (node.rotation === 0) return spot
  const middle = rotateLocal(node, spot.x, spot.z)
  const quarter = standingSize(node) !== node.size
  return { ...spot, x: middle.x, z: middle.z, maxWidth: quarter ? spot.maxHeight : spot.maxWidth, maxHeight: quarter ? spot.maxWidth : spot.maxHeight }
}

/** Where a label lies when it is printed on the face of a shape made of artwork (`data-label="face"`). */
export interface FaceSpot {
  /** Centre of the room the label has, in the shape's local frame. */
  x: number
  z: number
  /** Height of the surface the label lies on, above the shape's base. */
  y: number
  /** Room for the label, as in `LabelBox`. */
  maxWidth: number
  maxHeight: number
  /** Height of the tallest part of the shape: a floating label hovers above this. */
  top: number
}

/** One filled element of a relief, as far as placing a label is concerned (see `ReliefLayer` in src/art). */
interface FaceLayer {
  regions: ReadonlyArray<{ outer: readonly Vec2[]; holes: ReadonlyArray<readonly Vec2[]> }>
  top: number
  role: string
}

function insideRing(ring: readonly Vec2[], x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/**
 * The room for a name printed on an artwork shape: the middle of its body (the elements that take the
 * shape's colour, or the whole footprint when there is none), inset like the face of a box, at the height of
 * the tallest slab under it so the text is never buried.
 */
export function artFaceSpot(relief: { layers: readonly FaceLayer[]; height: number }, size: Size3, fontSize: number): FaceSpot {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const layer of relief.layers) {
    if (layer.role !== 'body') continue
    for (const region of layer.regions) {
      for (const p of region.outer) {
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
        minZ = Math.min(minZ, p.z)
        maxZ = Math.max(maxZ, p.z)
      }
    }
  }
  if (!(maxX > minX) || !(maxZ > minZ)) {
    minX = -size.width / 2
    maxX = size.width / 2
    minZ = -size.depth / 2
    maxZ = size.depth / 2
  }
  const x = (minX + maxX) / 2
  const z = (minZ + maxZ) / 2
  const maxWidth = Math.max(fontSize, maxX - minX - FACE_INSET * 2)
  const maxHeight = Math.max(fontSize, maxZ - minZ - 12)
  // The highest slab under the middle of the label and under the ends of a line of it.
  let y = 0
  const reach = Math.min(maxWidth / 2, fontSize * 3)
  for (const dx of [-reach, -reach / 2, 0, reach / 2, reach]) {
    for (const layer of relief.layers) {
      if (layer.top <= y) continue
      const covered = layer.regions.some((r) => insideRing(r.outer, x + dx, z) && !r.holes.some((hole) => insideRing(hole, x + dx, z)))
      if (covered) y = layer.top
    }
  }
  return { x, z, y: y > 0 ? y : Math.max(size.height, 1), maxWidth, maxHeight, top: relief.height }
}

/**
 * True where what has no body to float above (free text, the title of a zone and the picture before it) stands
 * up and faces the camera: in the 3D view, while the view is low or the names of the diagram face the camera.
 */
export function standsUp(low: boolean, in3d: boolean, billboard: boolean): boolean {
  return in3d && (low || billboard)
}
