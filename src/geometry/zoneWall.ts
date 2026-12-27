import { READS } from '../look/palette'
import { contrast, inkFor, mix } from '../model/colors'
import { DEFAULT_NODE_STYLE, KINDS } from '../model/defaults'
import { pushed } from '../model/sankeyColours'
import type { Color, ShapeDash, ShapeKind, Size3, Vec2 } from '../model/types'
import { zoneStrengths } from '../model/zoneStrengths'
import type { SaysZoneStrengths } from '../model/zoneStrengths'
import type { ZoneFrame } from '../model/zoneWords'
import { pointInOutline } from './outline'
import type { BodyPart } from './shapes3d'

/**
 * A zone is a low walled enclosure: its floor (the wash it always was) and a low wall round its edge, see-through
 * in every part. Every number of that wall is here and nowhere else: what the geometry is built from
 * (`buildParts` of shapes3d.ts), what the stage paints it with (NodeBody.tsx) and what a GLB is given (glb.ts).
 *
 * The wall is a LOOK of the kind: nothing of it is stored. A zone's stored height stays what it is (2 for every
 * zone of the catalogue), so stacking, the title's lift, the layers' room, the camera's fit and "Make taller" read
 * what they always read.
 *
 * `height`, `over` and `thick` are THE USUAL WALL: twice the wall the app first drew,
 * which was 8 high and 8 thick and too slight to read as a wall. How large a wall is drawn
 * is a multiple of it, `walls`: a person's own choice (Settings, "Zone walls"), handed in by who draws for that
 * person. Whoever hands nothing draws the usual: an exported file and a picture the server makes never follow
 * one person's choice.
 */
export const ZONE_WALL = {
  /** How high the usual wall's top stands over the zone's foot: over half of the usual shape (28), under every shape of the catalogue. */
  height: 16,
  /** How far the usual wall tops the floor of a zone that a person made taller than `height`. */
  over: 8,
  /** How wide the usual wall is seen from above: eight times the kind's line. The title begins 12 in from the corner, so its first 4 lie on the wall's inner edge. */
  thick: 16,
  /** The wall's strength in the zone's own colour, for a zone with the kind's wash: over that wash about half, so the sheet's grid shows through. */
  face: 0.38,
  /** The most a wall's strength reaches, however strong a person made the wash: under 1, so the wall is blended and never writes depth. */
  faceMost: 0.9,
  /** The strength of the line on the top's outer edge, at rest, selected and pointed at: under 1, for the same reason. */
  line: 0.9,
  /** When the floor and the wall are drawn: after the sheets (from -1000) and the wait signs' ground (-2), before everything at 0 and over. */
  order: -1,
  /** When the line is drawn: after every wall, so no wall's face tints a line. */
  orderLine: -0.5,
  /** A zone in a zone is drawn this much later for each rank: two walls never change places as the camera turns. */
  orderStep: 0.01,
} as const

/** `walls` of the usual wall. */
export const ZONE_WALLS_USUAL = 1

/** `walls` of no wall at all: the zone is the flat frame it was before it had walls. */
export const NO_ZONE_WALLS = 0

/** Whether a shape is drawn with a wall: a zone, unless its walls are not shown. */
export function isWalled(kind: ShapeKind, walls: number): boolean {
  return kind === 'zone' && walls > NO_ZONE_WALLS
}

/** How high the top of a zone's wall stands over the zone's foot; with no wall, the zone's own top. */
export function zoneWallTop(size: Size3, walls = ZONE_WALLS_USUAL): number {
  return walls > NO_ZONE_WALLS ? Math.max(ZONE_WALL.height * walls, size.height + ZONE_WALL.over * walls) : size.height
}

/** How wide a zone's wall is: never over a fifth of the zone's shorter side, so a small zone keeps a floor. */
export function zoneWallThick(size: Size3, walls = ZONE_WALLS_USUAL): number {
  return Math.min(ZONE_WALL.thick * walls, Math.min(size.width, size.depth) / 5)
}

/** A zone as tall as its wall, or as the kerb of its dashes or brackets where it draws such a `frame`: what goes round the top of a zone (the outline of a selected one) is handed this. */
export function zoneWalled(size: Size3, walls = ZONE_WALLS_USUAL, frame?: ZoneFrame): Size3 {
  return { ...size, height: frame ? zoneDashTop(size, walls) : zoneWallTop(size, walls) }
}

/** A straight stretch of the wall's cross-section, between two places given as how far in from the zone's outline and how high. */
export interface WallStretch {
  part: BodyPart
  from: [inset: number, height: number]
  to: [inset: number, height: number]
}

/**
 * The wall's cross-section, to be swept round the zone's outline as ONE ring: up the outer face, inward across
 * the top, down the inner face to the floor. The line (`rim`) is the top's outer `lineWidth`, never wider than
 * the wall; everything else is the wall itself (`trim`). The footprint does not grow: the wall stands inside it.
 */
export function zoneWallProfile(size: Size3, lineWidth: number, walls = ZONE_WALLS_USUAL): WallStretch[] {
  const top = zoneWallTop(size, walls)
  const thick = zoneWallThick(size, walls)
  const line = Math.min(Math.max(0, lineWidth), thick)
  const stretches: WallStretch[] = [{ part: 'trim', from: [0, 0], to: [0, top] }]
  if (line > 0) stretches.push({ part: 'rim', from: [0, top], to: [line, top] })
  if (line < thick) stretches.push({ part: 'trim', from: [line, top], to: [thick, top] })
  stretches.push({ part: 'trim', from: [thick, top], to: [thick, size.height] })
  return stretches
}

/**
 * A zone's outline in dashes (`style.dash`), in widths of what is dashed: how long a dash and the gap after it are.
 * The widths are the drawing's units, so the dashes stay where they are as the camera moves. A frame is read from
 * afar: its dashes are longer than a connector's; its dots are a connector's.
 */
export const ZONE_LINE_DASH = {
  dashed: { ink: 5, gap: 3 },
  dotted: { ink: 1.3, gap: 2 },
} as const

/**
 * A zone that says a dash is a dashed frame and nothing else: it has no wall and no line. Each dash is a low
 * solid of its own with a gap to the next, painted as `zoneDashPaint` says, standing on the outline over the
 * zone's floor. With walls not shown the frame is the line it was, where a dash is, laid on the slab.
 */
export const ZONE_DASH_FRAME = {
  /** How wide the usual frame is, seen from above: three of the kind's lines, well under the wall, so it reads as a line and not as a band. */
  thick: 6,
  /** How far the usual frame's dashes stand over the zone's floor: a kerb, a quarter of the wall. Seen from the side a row of low dashes reads as a dashed line; dashes as high as the wall read as a fence. */
  over: 4,
  /** The most dashes round a zone, for each point of its outline: with three for every four a dashed zone stays under one and a half usual solid zones, in triangles and in bytes. */
  aPoint: 0.75,
  /** The fewest points that the most dashes are counted on: those of an outline whose four corners are as small as a body is built with. A zone with square corners is dashed as one whose corners are barely round, on the stage and in a saved file alike. */
  pointsAtLeast: 20,
} as const

/**
 * How long a dash of a frame `wide` wide and the gap after it are, in the drawing's units, before the pattern is
 * stretched to close round a zone. A frame thinner than the kind's line is measured as that line. A line by hand
 * runs past its start and does not close: its dashes are these lengths as they are.
 */
export function zoneDashLengths(wide: number, dash: ShapeDash): { ink: number; gap: number } {
  const measure = Math.max(wide, KINDS.zone.style.strokeWidth ?? DEFAULT_NODE_STYLE.strokeWidth)
  return { ink: ZONE_LINE_DASH[dash].ink * measure, gap: ZONE_LINE_DASH[dash].gap * measure }
}

/** How high a zone's dashes stand over its foot: a kerb over its floor, larger with larger walls; with walls not shown, the zone's own top. */
export function zoneDashTop(size: Size3, walls = ZONE_WALLS_USUAL): number {
  return size.height + ZONE_DASH_FRAME.over * Math.max(NO_ZONE_WALLS, walls)
}

/** How wide the dashes of a walled zone's frame are: the usual times the walls, as wide as a line that is wider, never wider than the wall. */
export function zoneDashThick(size: Size3, lineWidth: number, walls = ZONE_WALLS_USUAL): number {
  return Math.min(zoneWallThick(size, walls), Math.max(ZONE_DASH_FRAME.thick * walls, lineWidth))
}

/** A corner of a dash's cross-section: how far in from the zone's outline, how high, and which way its surface looks there. */
export interface DashPlace {
  inset: number
  height: number
  looks: 'out' | 'up' | 'in'
}

/**
 * The cross-section of a dash `wide` wide, carried along the outline from one gap to the next. A walled zone's is
 * a kerb: up the outer face, inward across the top, down the inner face to the floor, as the wall's
 * (`zoneWallProfile`) and lower. With walls not shown it is the top alone: a flat strip on the zone's own top. No
 * width, no dash.
 */
export function zoneDashSection(size: Size3, wide: number, walls = ZONE_WALLS_USUAL): DashPlace[] {
  if (!(wide > 0)) return []
  const top = zoneDashTop(size, walls)
  const across: DashPlace[] = [
    { inset: 0, height: top, looks: 'up' },
    { inset: wide, height: top, looks: 'up' },
  ]
  return walls > NO_ZONE_WALLS ? [{ inset: 0, height: 0, looks: 'out' }, ...across, { inset: wide, height: size.height, looks: 'in' }] : across
}

/** Two places of an outline nearer than this are one: no dash ends in a sliver. */
const DASH_SLIVER = 1e-3

/** An outline cut where its dashes begin and end: `gaps[k]` says whether the side from point k to the next is a gap. */
export interface DashedOutline {
  outline: Vec2[]
  gaps: boolean[]
}

/**
 * A zone's `outline` (clockwise, as it is made) with a point at each end of each dash of a frame `wide` wide.
 * The dashes are whole and alike: the pattern is stretched a little until it closes, and its first dash lies with
 * its middle on the outline's first point. A frame thinner than the kind's line is measured as that line. No point
 * of the outline is lost and none stands twice. A zone too large for the most dashes (`aPoint`) has longer ones.
 * An outline with no length, or with one that is no finite number, comes back whole with no gap.
 */
export function zoneLineDashes(outline: readonly Vec2[], wide: number, dash: ShapeDash): DashedOutline {
  const points = outline.filter((p, k) => Math.hypot(p.x - outline[(k + 1) % outline.length].x, p.z - outline[(k + 1) % outline.length].z) > DASH_SLIVER)
  const lengths = points.map((p, k) => Math.hypot(points[(k + 1) % points.length].x - p.x, points[(k + 1) % points.length].z - p.z))
  const around = lengths.reduce((sum, length) => sum + length, 0)
  const { ink, gap } = zoneDashLengths(wide, dash)
  const count = Math.max(2, Math.min(Math.floor(Math.max(points.length, ZONE_DASH_FRAME.pointsAtLeast) * ZONE_DASH_FRAME.aPoint), Math.round(around / (ink + gap))))
  const period = around / count
  if (!(period > 0) || !Number.isFinite(period)) return { outline: [...outline], gaps: outline.map(() => false) }
  const inked = (period * ink) / (ink + gap)
  // How far into its period a place along the outline is, counted from the start of the dash it is in or after.
  const intoPeriod = (along: number) => (((along + inked / 2) % period) + period) % period
  const cut: DashedOutline = { outline: [], gaps: [] }
  let travelled = 0
  points.forEach((from, k) => {
    const to = points[(k + 1) % points.length]
    // The places on this side where a dash begins or ends, each as how far along the side.
    const stops = [0]
    for (let turn = Math.floor((travelled + inked / 2) / period); ; turn++) {
      const begins = turn * period - inked / 2 - travelled
      const ends = begins + inked
      if (begins >= lengths[k] - DASH_SLIVER) break
      for (const stop of [begins, ends]) if (stop > stops[stops.length - 1] + DASH_SLIVER && stop < lengths[k] - DASH_SLIVER) stops.push(stop)
    }
    stops.forEach((stop, at) => {
      const share = stop / lengths[k]
      cut.outline.push(stop === 0 ? from : { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share })
      const middle = travelled + (stop + (stops[at + 1] ?? lengths[k])) / 2
      cut.gaps.push(intoPeriod(middle) >= inked)
    })
    travelled += lengths[k]
  })
  return cut
}

/**
 * A zone that draws brackets is its floor and four corner brackets, with no wall and no line: each bracket a run
 * of the zone's own outline round one corner, in the kerb and the paint of the dashes (`ZONE_DASH_FRAME`,
 * `zoneDashSection`, `zoneDashPaint`). These are the lengths of its two arms.
 */
export const ZONE_BRACKETS = {
  /** An arm along the short side of a zone: this share of that side, so the two arms of a short side leave half of it open. */
  ofShortSide: 0.25,
  /** An arm along the long side is this share of the long side where that is longer: on a long thin zone four corners alone would not hold the long side. */
  ofOwnSide: 0.125,
  /** The most that an arm along the long side is, in arms of the short side. With 1 every arm is the arm of the short side. */
  longMost: 3,
  /** The most of the way along the outline from the middle of one corner to the middle of the next that an arm takes: two brackets never meet. */
  ofTheWay: 0.45,
} as const

/** How long an arm of a bracket is along a side of that length, on a zone whose short side is `short`. */
function zoneBracketArm(side: number, short: number): number {
  const shortArm = short * ZONE_BRACKETS.ofShortSide
  return Math.min(Math.max(shortArm, side * ZONE_BRACKETS.ofOwnSide), shortArm * ZONE_BRACKETS.longMost)
}

/**
 * A zone's `outline` (clockwise, as it is made) cut into FOUR RUNS, one round each corner, with a gap between
 * each two: its brackets. A run is the outline's own points between two cut ends, so no form of corner is a case
 * of its own. An arm is measured ALONG THE OUTLINE from the middle of its corner (the place of the outline
 * nearest to that corner of its box: a point of a round corner, the middle of the chord of a corner cut straight),
 * as long as `zoneBracketArm` says for the side it runs along. No point of the outline is lost and none stands
 * twice. An outline with no length, or with one that is no finite number, comes back whole with no gap.
 */
export function zoneBrackets(outline: readonly Vec2[]): DashedOutline {
  const points = outline.filter((p, k) => Math.hypot(p.x - outline[(k + 1) % outline.length].x, p.z - outline[(k + 1) % outline.length].z) > DASH_SLIVER)
  const lengths = points.map((p, k) => Math.hypot(points[(k + 1) % points.length].x - p.x, points[(k + 1) % points.length].z - p.z))
  const around = lengths.reduce((sum, length) => sum + length, 0)
  if (!(around > 0) || !Number.isFinite(around)) return { outline: [...outline], gaps: outline.map(() => false) }
  // How far along the outline each point is.
  const starts: number[] = []
  lengths.reduce((sum, length, k) => ((starts[k] = sum), sum + length), 0)
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  // How far along the outline its place nearest to (x, z) is. A side counts before its end points only where it passes nearer by more than a sliver.
  const nearestAlong = (x: number, z: number) => {
    let best = { along: 0, far: Infinity }
    points.forEach((from, k) => {
      const to = points[(k + 1) % points.length]
      const share = Math.max(0, Math.min(1, ((x - from.x) * (to.x - from.x) + (z - from.z) * (to.z - from.z)) / lengths[k] ** 2))
      const far = Math.hypot(from.x + (to.x - from.x) * share - x, from.z + (to.z - from.z) * share - z)
      if (far < best.far - DASH_SLIVER) best = { along: starts[k] + share * lengths[k], far }
    })
    return best.along
  }
  // The middles of the four corners, in the order in which the outline comes to them.
  const corners = [
    { x: west, z: north },
    { x: east, z: north },
    { x: east, z: south },
    { x: west, z: south },
  ]
    .map((corner) => ({ ...corner, at: nearestAlong(corner.x, corner.z) }))
    .sort((a, b) => a.at - b.at)
  const short = Math.min(east - west, south - north)
  // The arm on each side of the outline, from a corner to the next: the two brackets at its ends have it alike.
  const arms = corners.map((corner, k) => {
    const next = corners[(k + 1) % corners.length]
    const way = (next.at - corner.at + around) % around
    return Math.min(zoneBracketArm(corner.z === next.z ? east - west : south - north, short), way * ZONE_BRACKETS.ofTheWay)
  })
  const runs = corners.map((corner, k) => ({ from: corner.at - arms[(k + corners.length - 1) % corners.length], to: corner.at + arms[k] }))
  const inRun = (along: number) => runs.some(({ from, to }) => [along - around, along, along + around].some((at) => at > from && at < to))
  const ends = runs.flatMap(({ from, to }) => [(from + around) % around, to % around])
  const cut: DashedOutline = { outline: [], gaps: [] }
  points.forEach((from, k) => {
    const to = points[(k + 1) % points.length]
    // The places on this side where a bracket begins or ends, each as how far along the side.
    const stops = [0, ...ends.map((end) => end - starts[k]).filter((stop) => stop > DASH_SLIVER && stop < lengths[k] - DASH_SLIVER).sort((a, b) => a - b)]
    stops.forEach((stop, at) => {
      const share = stop / lengths[k]
      cut.outline.push(stop === 0 ? from : { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share })
      cut.gaps.push(!inRun(starts[k] + (stop + (stops[at + 1] ?? lengths[k])) / 2))
    })
  })
  return cut
}

/** What stands round a zone: its wall, its dashes, dots or brackets, the line that it has with walls not shown, or nothing. */
export interface ZoneFrameDrawn {
  frame: 'wall' | ZoneFrame | 'line' | 'none'
  /** How far in from its outline the floor of the zone is free of that frame. */
  inset: number
}

/**
 * WHICH FRAME A ZONE DRAWS, and how far in its floor is free of it: the width of the wall; of the kerb of its
 * dashes, dots or brackets (`frame`: what `zoneFrame` answers for the zone); with walls not shown the width of
 * its line, which is then dashed or cut into brackets as the frame says; and none where that line has no width.
 */
export function zoneFrameDrawn(size: Size3, lineWidth: number, walls = ZONE_WALLS_USUAL, frame?: ZoneFrame): ZoneFrameDrawn {
  if (walls > NO_ZONE_WALLS) return frame ? { frame, inset: zoneDashThick(size, lineWidth, walls) } : { frame: 'wall', inset: zoneWallThick(size, walls) }
  return lineWidth > 0 ? { frame: frame ?? 'line', inset: lineWidth } : { frame: 'none', inset: 0 }
}

/**
 * The wall's strength for a zone whose wash a person set to `wash`: `face` for the kind's own wash, stronger by
 * as much as the wash is stronger, and never `faceMost` or more.
 */
export function zoneWallStrength(wash: number): number {
  const kindsWash = KINDS.zone.style.opacity ?? DEFAULT_NODE_STYLE.opacity
  return Math.min(ZONE_WALL.faceMost, ZONE_WALL.face + Math.max(0, wash - kindsWash))
}

/**
 * The strength of the tab under the title of a zone: the plate follows what the wall follows, so it is as strong
 * as the wall of the zone's wash, at the share that its style says for its frame (zoneStrengths.ts).
 */
export function zoneTabStrength(kind: ShapeKind, style: SaysZoneStrengths): number {
  return zoneWallStrength(style.opacity) * zoneStrengths(kind, style).frame
}

/** What the dashes of a walled zone are painted with. */
export interface ZoneDashPaint {
  color: Color
  strength: number
}

/**
 * The paint of the dashes of a walled zone on a canvas. The dashes are the zone's line: they are as strong as a
 * line, in the zone's own colour. Where they would not read as a line against the canvas, seen over the zone's
 * floor of that `wash`, the colour goes toward the ink of the canvas until they do.
 */
export function zoneDashPaint(fill: Color, wash: number, canvas: Color): ZoneDashPaint {
  const strength = ZONE_WALL.line
  const floor = mix(canvas, fill, Math.max(0, Math.min(1, wash)))
  return { color: pushed(fill, inkFor(canvas), (at) => contrast(mix(floor, at, strength), canvas) >= READS.line), strength }
}

/**
 * When a zone's parts are drawn: the floor and the wall at `wall`, the line at `line`; `rank` is how many zones it
 * is stacked on. However deep the zones are stacked, a wall stays before the outermost zone's line and a line
 * before everything at 0: past the 49th rank the zones share the last step.
 */
export function zoneWallOrders(rank: number): { wall: number; line: number } {
  const later = Math.min(rank * ZONE_WALL.orderStep, ZONE_WALL.orderLine - ZONE_WALL.order - ZONE_WALL.orderStep)
  return { wall: ZONE_WALL.order + later, line: ZONE_WALL.orderLine + later }
}

/**
 * How the line of a shape is painted, exact or by hand: a walled zone's is see-through and drawn after every
 * wall; every other line is whole and drawn in its turn.
 */
export function zoneLinePaint(kind: ShapeKind, walls: number, rank: number): { strength: number; order: number } {
  return isWalled(kind, walls) ? { strength: ZONE_WALL.line, order: zoneWallOrders(rank).line } : { strength: 1, order: 0 }
}

/**
 * Where a press on a zone's wall is the FLOOR's and not the wall's: the one rule. A wall is see-through, and from
 * above the zone's own floor is seen through the near wall's top: a press there is aimed at what is in the zone
 * (a box begun just inside the wall), as it was before a zone had walls. So a ray that comes in over the zone,
 * within its `outline`, and comes down on the `floor` the wall surrounds is the floor's. Every other press on the
 * wall is the wall's: on a face, on the far wall's top, and from straight above on the band as it is drawn.
 * `enters` is where the ray enters the solid a press hits and `lands` where it meets the zone's ground, both in
 * the zone's plan.
 */
export function floorSeenThroughWall(outline: readonly Vec2[], floor: readonly Vec2[], enters: Vec2, lands: Vec2): boolean {
  return pointInOutline(outline, enters) && pointInOutline(floor, lands)
}

/** A surface as plain numbers: three for each point, and three points' numbers for each triangle. */
export interface SolidMesh {
  positions: number[]
  indices: number[]
}

/**
 * The band between two outlines as a solid with no floor: its outer face, its top and its inner face, from the
 * ground up to `top`. What a press on a zone's wall hits. The two outlines are two offsets of one outline: as
 * many points each, in step. Plain numbers: this folder's one door to three.js is shapes3d.ts.
 */
export function bandSolid(outer: readonly Vec2[], inner: readonly Vec2[], top: number): SolidMesh {
  const count = outer.length
  // Four rings of points, as a walk over the band meets them: the outer foot, the top's outer and inner edge, the inner foot.
  const rings: Array<[readonly Vec2[], number]> = [
    [outer, 0],
    [outer, top],
    [inner, top],
    [inner, 0],
  ]
  const positions: number[] = []
  for (const [ring, y] of rings) for (let k = 0; k < count; k++) positions.push(ring[k].x, y, ring[k].z)
  const indices: number[] = []
  for (let ring = 0; ring + 1 < rings.length; ring++) {
    for (let k = 0; k < count; k++) {
      const here = ring * count + k
      const next = ring * count + ((k + 1) % count)
      indices.push(here, next, next + count, here, next + count, here + count)
    }
  }
  return { positions, indices }
}
