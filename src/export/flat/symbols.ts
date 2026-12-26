import type { Artwork } from '../../art'
import { FORM_GRID, FORMS, PLATE_RADIUS } from '../../cornerMark/forms'
import type { Form, FormName } from '../../cornerMark/forms'
import { marksOf } from '../../cornerMark/worn'
import type { Corner, SignMark, StateMark, Wearer, WornMark } from '../../cornerMark/worn'
import { cornerRadius, cutDrawn, footprintOutline, hexagonInset, outlineExit, parallelogramSkew, personIcon } from '../../geometry/outline'
import { bodyOutlines, offsetOutline } from '../../geometry/shapes3d'
import { zoneTab } from '../../geometry/zoneTab'
import type { TabbedZone } from '../../geometry/zoneTab'
import { zoneTitle } from '../../geometry/zoneTitle'
import { ZONE_LINE_DASH, ZONE_WALLS_USUAL, zoneBrackets, zoneDashThick, zoneLineDashes, zoneWallThick } from '../../geometry/zoneWall'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import { KINDS } from '../../model/defaults'
import type { LabelPlacement } from '../../model/defaults'
import { cornerDrawn, radiusDrawn } from '../../model/radiusWord'
import type { CornerHanded } from '../../model/radiusWord'
import type { NodeItem, ShapeDash, ShapeKind, Size3, Vec2 } from '../../model/types'
import { BRACKETS, titleOnTab, zoneFrame } from '../../model/zoneWords'
import type { ZoneFrame } from '../../model/zoneWords'
import { arc, ellipse, flatten, polygon, rotatePoint, roundedRect } from './path'
import type { PathCommand, Pt } from './path'
import type { FlatMark, FlatPart, FlatZoneSign } from './types'

/**
 * How each shape kind is drawn flat.
 *
 * Most kinds are simply their footprint outline (geometry/outline.ts, the same silhouette the 3D shape is
 * extruded from). A few would be unrecognisable from straight above (a cylinder is a circle, a standing figure
 * a dot), so they get the symbol a person would draw on a whiteboard, fitted inside the same footprint.
 *
 * Everything here is in footprint-local coordinates: origin at the centre, x right, y down, unrotated.
 */

/** Which tone of the shape's fill a part is painted with (`none`: outline only). */
export type Tone = 'fill' | 'light' | 'dark' | 'none'

export interface SymbolPart {
  role: string
  path: PathCommand[]
  tone: Tone
}

/** The part of a zone that is its wall seen from above: a band inside the outline (geometry/zoneWall.ts). */
export const WALL_ROLE = 'wall'

/** The frame of a zone that says a dash, seen from above: ONE line in the zone's own colour along the middle of its dashes, over the floor. Nothing is filled. */
export const DASHES_ROLE = 'dashes'

/** The frame of a zone that draws corner brackets, seen from above: FOUR open lines in the zone's own colour, one round each corner along the middle of its kerb, over the floor. Nothing is filled. */
export const BRACKETS_ROLE = 'brackets'

/** The tab under the title of a zone whose style lays the title on one, seen from above: ONE plate in the zone's own colour, as strong as its wall, before the floor. It has no line. */
export const TAB_ROLE = 'tab'

/** What an export draws in the place of the wall of a zone: the usual frame's, whatever size of walls the person who exports has chosen for their own stage. */
export interface ZoneKerb {
  /** The part that draws it: `DASHES_ROLE` or `BRACKETS_ROLE`. */
  role: string
  /** How wide its line is. */
  wide: number
  /** The middle of the kerb, half its width inside the outline of the zone: once round the zone for its dashes, an open line for each bracket. */
  path: PathCommand[]
  /** How long a dash and the gap after it are along `path`. Null where the stage lays no gap: a solid line, and every bracket. */
  pattern: [number, number] | null
}

/** The dashes of a zone's frame as an export draws them. */
export interface ZoneDashes extends ZoneKerb {
  dash: ShapeDash
}

/**
 * The dashes of a zone `width` by `depth` whose own line is `lineWidth` wide. As many as the stage lays round
 * the zone (geometry/zoneWall.ts), as wide, a dash to its gap as there, stretched until they close round the
 * middle line. A stroke with a pattern and not a piece for each dash: a dashed zone is written shorter than a solid one.
 * `radius` is the corner that the zone's own style says (`FlatShape.radius`): the dashes go round it, or along its chord where it is cut.
 */
export function zoneDashes(width: number, depth: number, lineWidth: number, dash: ShapeDash, radius?: CornerHanded): ZoneDashes {
  const wide = zoneDashThick({ width, depth, height: 0 }, lineWidth)
  const cut = cutOutline('zone', width, depth, radius)
  const path = cut ? insideOutline(cut, wide / 2) : roundedRect(Math.max(0.5, width / 2) - wide / 2, Math.max(0.5, depth / 2) - wide / 2, cornerRadius('zone', width, depth, radius) - wide / 2)
  const { gaps } = zoneLineDashes(bodyOutlines('zone', width, depth, radius)[0], wide, dash)
  const count = gaps.filter((gap, k) => gap && !gaps[(k + 1) % gaps.length]).length
  if (count === 0) return { role: DASHES_ROLE, dash, wide, path, pattern: null }
  const [middle] = flatten(path, MIDDLE_STEPS)
  const period = middle.reduce((sum, p, k) => sum + Math.hypot(middle[(k + 1) % middle.length].x - p.x, middle[(k + 1) % middle.length].y - p.y), 0) / count
  const { ink, gap } = ZONE_LINE_DASH[dash]
  const inked = (period * ink) / (ink + gap)
  return { role: DASHES_ROLE, dash, wide, path, pattern: [inked, period - inked] }
}

/**
 * The corner brackets of a zone `width` by `depth` whose own line is `lineWidth` wide: the four runs that the stage
 * lays round its corners (geometry/zoneWall.ts), each an open line along the middle of its kerb, as wide as the kerb.
 * A run is the geometry's own outline between the two ends of a bracket, moved in by half the kerb: it goes round
 * the corner that the zone's own style says (`radius`), or along its chord where it is cut.
 */
export function zoneBracketLines(width: number, depth: number, lineWidth: number, radius?: CornerHanded): ZoneKerb {
  const wide = zoneDashThick({ width, depth, height: 0 }, lineWidth)
  const { outline, gaps } = zoneBrackets(bodyOutlines('zone', width, depth, radius)[0])
  const middle = offsetOutline(outline, wide / 2).map(toPt)
  const count = gaps.length
  const path = gaps.flatMap((gap, first) => {
    // A bracket begins at the side that follows a gap and takes every side up to the next gap.
    if (gap || !gaps[(first + count - 1) % count]) return []
    let sides = 1
    while (!gaps[(first + sides) % count]) sides++
    return polygon(
      Array.from({ length: sides + 1 }, (_, step) => middle[(first + step) % count]),
      false,
    )
  })
  return { role: BRACKETS_ROLE, wide, path, pattern: null }
}

/** What a zone that draws that frame (`zoneFrame`) has in the place of its wall. Nothing where it draws none: its wall. */
export function zoneKerb(frame: ZoneFrame | undefined, width: number, depth: number, lineWidth: number, radius?: CornerHanded): ZoneKerb | undefined {
  if (!frame) return undefined
  return frame === BRACKETS ? zoneBracketLines(width, depth, lineWidth, radius) : zoneDashes(width, depth, lineWidth, frame, radius)
}

/** A zone as a file asks the plate under its title: what the one rule of the plate takes (geometry/zoneTab.ts) but for the size of walls, which a file draws as the usual ones. */
type TabbedInFile = Omit<TabbedZone, 'walls'>

/** One corner of a plate at x, y whose inside lies toward (`inX`, `inY`): where its side ends, and the quarter that goes round it from the angle `from`. A corner that is not round ends at x, y and has no quarter. */
function plateCorner(x: number, y: number, radius: number, inX: number, inY: number, from: number): { start: Pt; round: PathCommand[] } {
  if (!(radius > 0)) return { start: { x, y }, round: [] }
  const [cx, cy] = [x + inX * radius, y + inY * radius]
  return { start: { x: cx + radius * Math.cos(from), y: cy + radius * Math.sin(from) }, round: arc(cx, cy, radius, radius, from, from + Math.PI / 2) }
}

/**
 * The plate under the title of a zone whose style lays the title on a tab, as a file draws it: the answer of the
 * one rule of the plate (geometry/zoneTab.ts) for the `block` of the title as that file laid it, as one closed
 * path from the middle of the zone as it stands, level with its sides. Its four sides with a quarter at each
 * corner that the rule says round, or the outline that the rule cut to a round floor. Nothing where the rule
 * answers no plate: the zone then keeps its title with none, as on the stage.
 */
export function zoneTabPlate(zone: TabbedInFile, block: { width: number; height: number }): PathCommand[] | null {
  const tab = zoneTab({ ...zone, walls: ZONE_WALLS_USUAL }, block)
  if (!tab) return null
  const [x, y] = [-zone.size.width / 2, -zone.size.depth / 2]
  if (tab.cut) return polygon(tab.cut.map((p) => ({ x: x + p.x, y: y + p.z })))
  const [west, north, east, south] = [x + tab.west, y + tab.north, x + tab.east, y + tab.south]
  const quarter = Math.PI / 2
  const corners = [
    plateCorner(east, north, tab.corners.northEast, -1, 1, -quarter),
    plateCorner(east, south, tab.corners.southEast, -1, -1, 0),
    plateCorner(west, south, tab.corners.southWest, 1, -1, quarter),
    plateCorner(west, north, tab.corners.northWest, 1, 1, 2 * quarter),
  ]
  return [...corners.flatMap(({ start, round }, at): PathCommand[] => [{ op: at === 0 ? 'M' : 'L', ...start }, ...round]), { op: 'Z' }]
}

/**
 * The plate under the title of a shape of a drawing, as a file draws it: `zoneTabPlate` asked with what the style
 * of the shape says, for the shape at the `size` at which the file lays its title, with a sign `signWidth` wide
 * before the title and the `block` of the title as the file laid it. Nothing for a shape that draws no tab on
 * the stage: another kind than a zone, a zone whose style does not lay its title on a tab, and where the rule
 * answers no plate.
 */
export function tabUnderTitle(node: Pick<NodeItem, 'kind' | 'style' | 'rotation'>, size: Size3, signWidth: number, block: { width: number; height: number }): PathCommand[] | null {
  const { kind, style } = node
  if (!titleOnTab(kind, style)) return null
  const zone = { size, rotation: node.rotation || 0, fontSize: style.fontSize, signWidth, radius: radiusDrawn(kind, size, style), cut: cornerDrawn(kind, size, style)?.cut ?? false, lineWidth: style.strokeWidth, frame: zoneFrame(kind, style) }
  return zoneTabPlate(zone, block)
}

/** A path turned about the middle of its shape by `degrees`, clockwise on the page: what lies level with the page in a shape that is turned is turned back by its turn. */
export function turnedPath(path: readonly PathCommand[], degrees: number): PathCommand[] {
  if (!degrees) return [...path]
  return path.map((c) => {
    if (c.op === 'Z') return c
    const to = rotatePoint(c, degrees)
    if (c.op !== 'C') return { ...c, ...to }
    const [first, second] = [rotatePoint({ x: c.x1, y: c.y1 }, degrees), rotatePoint({ x: c.x2, y: c.y2 }, degrees)]
    return { op: 'C', x1: first.x, y1: first.y, x2: second.x, y2: second.y, ...to }
  })
}

/** Straight pieces for each corner of a frame's middle line when its length is measured: the last dash ends within a hundredth of a unit of the first. */
const MIDDLE_STEPS = 32

const toPt = (p: Vec2): Pt => ({ x: p.x, y: p.z })

/** The outline of a shape that draws its corners cut straight, as the geometry answers it. Nothing where no cut is drawn. */
function cutOutline(kind: ShapeKind, width: number, depth: number, radius?: CornerHanded): Vec2[] | undefined {
  return cutDrawn(kind, width, depth, radius) === undefined ? undefined : footprintOutline(kind, width, depth, radius)
}

/** An outline moved inward by `by`, parallel to itself, as a closed path: wound `back`, it is a hole in a path of the outline laid before it. */
function insideOutline(outline: readonly Vec2[], by: number, back = false): PathCommand[] {
  const inner = offsetOutline(outline, by).map(toPt)
  return polygon(back ? inner.reverse() : inner)
}

/** The length that the corners handed in say, round or cut: what the title and the sign of a zone stand clear of. Nothing where they say none. */
export function cornerLength(radius: CornerHanded | undefined): number | undefined {
  return typeof radius === 'object' ? radius.size : radius
}

/** A closed path that is the same from left and right, wound the other way round: laid after an outline round it, it is a hole in that outline by either rule of filling. */
function woundBack(path: readonly PathCommand[]): PathCommand[] {
  return path.map((c) => (c.op === 'Z' ? c : c.op === 'C' ? { ...c, x: -c.x, x1: -c.x1, x2: -c.x2 } : { ...c, x: -c.x }))
}

/**
 * Radius of a can's end cap along the can's axis. An eighth of the short side: the proportion of PowerPoint's
 * "can" shape at its default adjustment, so the drawn symbol and the PowerPoint shape match.
 */
export function canCapRadius(width: number, depth: number): number {
  return Math.min(width, depth) * 0.125
}

/** Side length of a sticky note's folded corner. */
export function noteFoldSize(width: number, depth: number): number {
  return Math.max(6, Math.min(28, Math.min(width, depth) * 0.18))
}

function cylinderParts(hw: number, hd: number, cap: number): SymbolPart[] {
  const top = -hd + cap
  const bottom = hd - cap
  const body: PathCommand[] = [
    { op: 'M', x: -hw, y: top },
    ...arc(0, top, hw, cap, Math.PI, Math.PI * 2), // back rim: west, over the north, to east
    { op: 'L', x: hw, y: bottom },
    ...arc(0, bottom, hw, cap, 0, Math.PI), // front of the base: east, under the south, to west
    { op: 'Z' },
  ]
  return [
    { role: 'body', path: body, tone: 'fill' },
    { role: 'cap', path: ellipse(0, top, hw, cap), tone: 'light' },
  ]
}

/** A can lying on its side with its open end to the east. */
function pipeParts(hw: number, hd: number, cap: number): SymbolPart[] {
  const left = -hw + cap
  const right = hw - cap
  const body: PathCommand[] = [
    { op: 'M', x: left, y: -hd },
    { op: 'L', x: right, y: -hd },
    ...arc(right, 0, cap, hd, -Math.PI / 2, Math.PI / 2),
    { op: 'L', x: left, y: hd },
    ...arc(left, 0, cap, hd, Math.PI / 2, Math.PI * 1.5),
    { op: 'Z' },
  ]
  return [
    { role: 'body', path: body, tone: 'fill' },
    { role: 'cap', path: ellipse(right, 0, cap, hd), tone: 'light' },
  ]
}

export interface Figure {
  head: { cx: number; cy: number; r: number }
  body: PathCommand[]
}

/** A standing figure (head, shoulders, two legs) filling the height of the footprint. */
export function actorFigure(width: number, depth: number): Figure {
  const hd = depth / 2
  const shoulders = Math.min(width * 0.9, depth * 0.44)
  const half = shoulders / 2
  const r = Math.min(depth * 0.15, shoulders * 0.42)
  const top = -hd + 2 * r + depth * 0.035
  const bottom = hd
  const hip = top + (bottom - top) * 0.5
  const round = Math.min(shoulders * 0.3, (bottom - top) * 0.2)
  const leg = shoulders * 0.3
  const gap = shoulders * 0.07
  const crotch = hip + (bottom - hip) * 0.14
  const body: PathCommand[] = [
    { op: 'M', x: -half, y: top + round },
    ...arc(-half + round, top + round, round, round, Math.PI, Math.PI * 1.5),
    { op: 'L', x: half - round, y: top },
    ...arc(half - round, top + round, round, round, -Math.PI / 2, 0),
    { op: 'L', x: half, y: hip },
    { op: 'L', x: leg, y: hip },
    { op: 'L', x: leg, y: bottom },
    { op: 'L', x: gap, y: bottom },
    { op: 'L', x: gap, y: crotch },
    { op: 'L', x: -gap, y: crotch },
    { op: 'L', x: -gap, y: bottom },
    { op: 'L', x: -leg, y: bottom },
    { op: 'L', x: -leg, y: hip },
    { op: 'L', x: -half, y: hip },
    { op: 'Z' },
  ]
  return { head: { cx: 0, cy: -hd + r, r }, body }
}

/**
 * The outlines a kind is drawn with, back to front. `text` has none; `image` has only its frame. A zone with a `kerb` is its floor and that frame.
 * A box, a rounded box and a zone take `radius`, the corner that their own style says (`FlatShape.radius`), in place of the corner of their kind:
 * the floor and the wall of a zone go round it. Where it says a cut that is drawn, they go along the chords of the outline that the geometry answers.
 */
export function symbolParts(kind: ShapeKind, width: number, depth: number, kerb?: ZoneKerb, radius?: CornerHanded): SymbolPart[] {
  const hw = Math.max(0.5, width / 2)
  const hd = Math.max(0.5, depth / 2)
  switch (kind) {
    case 'text':
      return []
    case 'box':
    case 'roundedBox': {
      const cut = cutOutline(kind, width, depth, radius)
      return [{ role: 'body', path: cut ? polygon(cut.map(toPt)) : roundedRect(hw, hd, cornerRadius(kind, width, depth, radius)), tone: 'fill' }]
    }
    case 'zone': {
      // Under the floor and its line, the wall seen from above: a band as wide as the USUAL wall, whatever
      // size of walls the person who exports has chosen for their own stage.
      const corner = cornerRadius(kind, width, depth, radius)
      const cut = cutOutline(kind, width, depth, radius)
      const floor = cut ? polygon(cut.map(toPt)) : roundedRect(hw, hd, corner)
      const body: SymbolPart = { role: 'body', path: floor, tone: 'fill' }
      // A zone that draws dashes or brackets has no wall: over its floor those alone, as on the stage.
      if (kerb) return [body, { role: kerb.role, path: kerb.path, tone: 'fill' }]
      const thick = zoneWallThick({ width, depth, height: 0 })
      const innerEdge = cut ? insideOutline(cut, thick, true) : woundBack(roundedRect(hw - thick, hd - thick, corner - thick))
      return [{ role: WALL_ROLE, path: [...floor, ...innerEdge], tone: 'fill' }, body]
    }
    case 'image':
      return [{ role: 'frame', path: roundedRect(hw, hd, cornerRadius(kind, width, depth)), tone: 'fill' }]
    case 'ellipse':
      return [{ role: 'body', path: ellipse(0, 0, hw, hd), tone: 'fill' }]
    case 'cylinder':
      return cylinderParts(hw, hd, Math.min(canCapRadius(width, depth), hd / 2))
    case 'pipe':
      return pipeParts(hw, hd, Math.min(canCapRadius(width, depth), hw / 2))
    case 'person': {
      const icon = personIcon(width, depth)
      return [
        { role: 'body', path: polygon(icon.body.map(toPt)), tone: 'fill' },
        { role: 'head', path: ellipse(icon.head.cx, icon.head.cz, icon.head.r, icon.head.r), tone: 'fill' },
      ]
    }
    case 'actor': {
      const figure = actorFigure(width, depth)
      return [
        { role: 'body', path: figure.body, tone: 'fill' },
        { role: 'head', path: ellipse(figure.head.cx, figure.head.cy, figure.head.r, figure.head.r), tone: 'fill' },
      ]
    }
    case 'note': {
      const fold = Math.min(noteFoldSize(width, depth), hw, hd)
      const sheet = polygon([
        { x: -hw, y: -hd },
        { x: hw, y: -hd },
        { x: hw, y: hd - fold },
        { x: hw - fold, y: hd },
        { x: -hw, y: hd },
      ])
      const corner = polygon([
        { x: hw - fold, y: hd - fold },
        { x: hw, y: hd - fold },
        { x: hw - fold, y: hd },
      ])
      return [
        { role: 'body', path: sheet, tone: 'fill' },
        { role: 'fold', path: corner, tone: 'dark' },
      ]
    }
    case 'art':
      // Artwork is drawn from its own elements (see FlatShape.art). These parts are what is left when the
      // artwork cannot be found: a plain block over the footprint, so the shape keeps its place.
      return [{ role: 'placeholder', path: roundedRect(hw, hd, 0), tone: 'fill' }]
    default:
      // diamond, hexagon, parallelogram, cloud: exactly the footprint outline
      return [{ role: 'body', path: polygon(footprintOutline(kind, width, depth).map(toPt)), tone: 'fill' }]
  }
}

/**
 * The outline connectors stop at, as a closed polygon. It is the footprint outline (where the router anchors
 * them) except for the cans, whose symbol is wider than their round footprint at the corners: a line arriving
 * diagonally would otherwise end underneath the symbol. A box, a rounded box and a zone take `radius` as `symbolParts` does.
 */
export function symbolSilhouette(kind: ShapeKind, width: number, depth: number, radius?: CornerHanded): Vec2[] {
  if (kind === 'cylinder' || kind === 'pipe') {
    const body = symbolParts(kind, width, depth)[0]
    return flatten(body.path, 8)[0].map((p) => ({ x: p.x, z: p.y }))
  }
  return footprintOutline(kind, width, depth, radius)
}

export interface InsideMark {
  /** Centre and radius of the round plate. */
  x: number
  y: number
  radius: number
  plate: PathCommand[]
  /** The three stacked sheets on the plate, as one filled outline. */
  sheets: PathCommand[]
}

/** Diameter of a mark at a corner: this share of the shape's short side, within these limits. */
const MARK_SIZE = { share: 0.25, min: 14, max: 20 }

/**
 * Three stacked sheets seen at an angle: the top one whole, the two below it showing only their front edges.
 * Drawn on a grid that is 20 wide and about 21 high, scaled so that half the width is `halfWidth`.
 *
 * The three pieces are one outline, joined down the middle by bridges of no width (walked down on the right
 * half and back up on the left): Keynote and Quick Look draw only the first sub-path of a PowerPoint freeform.
 */
function stackedSheets(cx: number, cy: number, halfWidth: number): PathCommand[] {
  const u = halfWidth / 10
  const at = (x: number, y: number): Pt => ({ x: cx + x * u, y: cy + (y - 0.56) * u })
  return polygon([
    // the top sheet's right half, then down the right halves of the two edges below it
    ...[at(0, -10), at(10, -5), at(0, 0)],
    ...[at(0, 3.88), at(10, -1.12), at(10, 1.12), at(0, 6.12)],
    ...[at(0, 8.88), at(10, 3.88), at(10, 6.12), at(0, 11.12)],
    // … and back up their left halves
    ...[at(-10, 6.12), at(-10, 3.88), at(0, 8.88)],
    ...[at(0, 6.12), at(-10, 1.12), at(-10, -1.12), at(0, 3.88)],
    ...[at(0, 0), at(-10, -5)],
  ])
}

/** Where a mark sits at a corner of a shape, in the shape's local coordinates. */
interface MarkSeat {
  x: number
  y: number
  radius: number
}

/** Toward which side of the shape each corner lies: east and north for the top right, west and south for the bottom left. */
const TOWARD: Readonly<Record<Corner, { x: 1 | -1; y: 1 | -1 }>> = { 'top-right': { x: 1, y: -1 }, 'bottom-left': { x: -1, y: 1 } }

/**
 * The seat of a mark at a corner of a shape: where the diagonal to that corner leaves the drawn outline (the
 * corner itself for a box, the slanted edge of a diamond or an ellipse), hanging over the edge, which keeps the
 * mark attached to the shape and clear of the label.
 *
 * `outline` is the drawn outline when the kind alone does not say it: a shape made of artwork has the outline
 * of its artwork (`nodeFootprint`), and a box that says a corner radius has that corner.
 */
function markSeat(kind: ShapeKind, width: number, depth: number, corner: Corner, outline?: readonly Vec2[]): MarkSeat {
  const radius = Math.max(MARK_SIZE.min, Math.min(MARK_SIZE.max, Math.min(width, depth) * MARK_SIZE.share)) / 2
  // A standing figure is drawn as a pictogram filling its box, not as the round base the 3D figure stands on.
  const drawn = outline ?? (kind === 'actor' ? footprintOutline('box', width, depth) : symbolSilhouette(kind, width, depth))
  const toward = TOWARD[corner]
  const exit = outlineExit(drawn, (toward.x * width) / 2, (toward.y * depth) / 2)
  return { x: exit.x - toward.x * radius * 0.3, y: exit.z - toward.y * radius * 0.3, radius }
}

/**
 * The mark of a shape that has a diagram inside: a small round plate with three stacked sheets on it, seated
 * at the shape's top-right corner.
 */
export function insideMark(kind: ShapeKind, width: number, depth: number, outline?: readonly Vec2[]): InsideMark {
  const { x, y, radius } = markSeat(kind, width, depth, 'top-right', outline)
  return { x, y, radius, plate: ellipse(x, y, radius, radius), sheets: stackedSheets(x, y, radius * 0.56) }
}

/**
 * Whether a shape of this size has room for the marks it wears: the smallest mark takes no more than half of
 * its shorter side. A shape with less room is drawn without them.
 */
export function roomForMarks(width: number, depth: number): boolean {
  return Math.min(width, depth) >= 2 * MARK_SIZE.min
}

/**
 * The marks a shape wears in a file: those of `marksOf`, where the shape as the drawing sizes it has room for
 * them. The mark of its state is among them only in a file that shows states.
 */
export function marksWritten(shape: Wearer & { size: { width: number; depth: number } }, states: boolean): WornMark[] {
  if (!roomForMarks(shape.size.width, shape.size.depth)) return []
  return marksOf(shape).filter((mark) => states || mark.role !== 'state')
}

/** A form of the grid as a path: its middle at x, y and the plate under it `radius` wide from there. */
function formPath(form: Form, x: number, y: number, radius: number): PathCommand[] {
  const scale = radius / PLATE_RADIUS
  const middle = FORM_GRID / 2
  const path: PathCommand[] = []
  for (const line of form) {
    let begun = false
    const to = (px: number, py: number) => {
      path.push({ op: begun ? 'L' : 'M', x: px, y: py })
      begun = true
    }
    for (const step of line) {
      if ('radius' in step) {
        const reach = step.radius * scale
        const from = (step.from * Math.PI) / 180
        to(x + reach * Math.cos(from), y + reach * Math.sin(from))
        path.push(...arc(x, y, reach, reach, from, (step.to * Math.PI) / 180))
      } else to(x + (step.x - middle) * scale, y + (step.y - middle) * scale)
    }
    path.push({ op: 'Z' })
  }
  return path
}

/** A mark as it is painted with its middle at x, y: a light plate and the form in ink on it, in the same two tones on every fill and every page, so that it reads on each of them. */
export function markParts(form: FormName, x: number, y: number, radius: number): FlatPart[] {
  return [
    { role: 'plate', path: ellipse(x, y, radius, radius), fill: INK_LIGHT, stroke: null, strokeWidth: 0, dash: null },
    { role: 'form', path: formPath(FORMS[form], x, y, radius), fill: INK_DARK, stroke: null, strokeWidth: 0, dash: null },
  ]
}

/** The mark of a state, seated at its corner of a shape of this kind and size. */
export function seatedMark(worn: StateMark, kind: ShapeKind, width: number, depth: number, outline?: readonly Vec2[]): FlatMark {
  const { x, y, radius } = markSeat(kind, width, depth, worn.corner, outline)
  return { role: worn.role, corner: worn.corner, form: worn.form, word: worn.word, says: worn.says, x, y, radius, parts: markParts(worn.form, x, y, radius) }
}

/**
 * The sign of a zone, seated before the title in the corner of a zone this wide and deep: a square of this side,
 * past the arc of the corner where the zone draws a corner radius. `letters`: the size of the letters of the
 * zone's title, by which the rule of the title seats both in a narrow zone: those of its style, as on the stage,
 * whether or not a title stands.
 */
export function seatedSign(worn: SignMark, art: Artwork, width: number, depth: number, side: number, radius: number | undefined, letters: number): FlatZoneSign {
  const title = zoneTitle({ width, fontSize: letters, radius }, side)
  return { role: worn.role, corner: worn.corner, artwork: worn.artwork, word: worn.word, says: worn.says, art, x: -width / 2 + title.sign + side / 2, y: -depth / 2 + title.north + side / 2, radius: side / 2, letters }
}

export interface LabelBox {
  /** Centre of the text block (`align: 'middle'`) or its left edge (`'start'`). */
  x: number
  /** Centre of the text block (`valign: 'middle'`) or its top edge (`'top'`). */
  y: number
  /** Width the text wraps to. */
  width: number
  /** Room for the block along y; the font shrinks to stay within it. Infinity: the text is never shrunk. */
  height: number
  align: 'start' | 'middle'
  valign: 'top' | 'middle'
}

/*
 * The numbers below are the app's own (scene/nodes/labelLayout.ts), so an exported label wraps and shrinks the
 * way it does on screen. flat/appParity.test.ts fails when the two drift apart.
 */

/** Space kept between a label and the west and east edges of the shape it lies on. */
export const LABEL_PAD = 8
/** Gap between a shape and the caption below it. */
export const CAPTION_GAP = 8
/** A caption is not confined to its footprint: it may run this wide before it wraps. */
export const CAPTION_MIN_WIDTH = 140

/** Where a kind's label goes by default: its `labelPlacement` in model/defaults.ts (face / below / corner). */
export function labelPlacementOf(kind: ShapeKind): LabelPlacement {
  // Free text is its own label, whatever its placement says.
  return kind === 'text' ? 'face' : KINDS[kind].labelPlacement
}

/**
 * Room for a kind's label. `placement` is the kind's own unless the shape says otherwise: artwork may ask for
 * its name on its face instead of under it. `signWidth` is the width of a sign that stands before a title in
 * the corner: the title begins after it. `radius` is the corner radius that a zone draws: its title begins past
 * the arc of the corner.
 */
export function labelBox(kind: ShapeKind, width: number, depth: number, fontSize: number, placement: LabelPlacement = labelPlacementOf(kind), signWidth = 0, radius?: number): LabelBox {
  const hw = width / 2
  const hd = depth / 2
  if (placement === 'below') {
    return { x: 0, y: hd + CAPTION_GAP, width: Math.max(width, CAPTION_MIN_WIDTH), height: Infinity, align: 'middle', valign: 'top' }
  }
  if (placement === 'corner') {
    const title = zoneTitle({ width, fontSize, radius }, signWidth)
    return {
      x: -hw + title.west,
      y: -hd + title.north,
      width: title.width,
      height: Infinity,
      align: 'start',
      valign: 'top',
    }
  }

  // A label on the shape itself: the largest comfortable rectangle around the centre.
  let x = 0
  let y = 0
  let maxWidth = width - 2 * LABEL_PAD
  let maxHeight = depth - 12
  switch (kind) {
    case 'diamond':
      maxWidth = width * 0.6
      maxHeight = depth * 0.5
      break
    case 'ellipse':
      maxWidth = width * 0.74
      maxHeight = depth * 0.64
      break
    case 'cloud':
      maxWidth = width * 0.68
      maxHeight = depth * 0.58
      break
    case 'hexagon':
      maxWidth = width - hexagonInset(width, depth) * 0.8 - 2 * LABEL_PAD
      break
    case 'parallelogram':
      maxWidth = width - parallelogramSkew(width, depth) * 1.25 - 2 * LABEL_PAD
      break
    case 'cylinder':
      // The same room as on the round top of the 3D cylinder, moved down onto the body of the can.
      maxWidth = width * 0.74
      maxHeight = depth * 0.64
      y = Math.min(canCapRadius(width, depth), hd / 2) / 2
      break
    case 'pipe':
      maxWidth = width * 0.68
      maxHeight = depth * 0.72
      x = -Math.min(canCapRadius(width, depth), hw / 2) / 2
      break
    case 'text':
      maxHeight = Infinity
      break
    default:
      break
  }
  return { x, y, width: Math.max(fontSize, maxWidth), height: Math.max(fontSize, maxHeight), align: 'middle', valign: 'middle' }
}
