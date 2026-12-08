import { DEFAULT_NODE_STYLE, KINDS } from '../model/defaults'
import type { ShapeKind, Size3, Vec2 } from '../model/types'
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

/** A zone as tall as its wall: what goes round the top of a zone (the outline of a selected one, the solid a press hits) is handed this. */
export function zoneWalled(size: Size3, walls = ZONE_WALLS_USUAL): Size3 {
  return { ...size, height: zoneWallTop(size, walls) }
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
 * The wall's strength for a zone whose wash a person set to `wash`: `face` for the kind's own wash, stronger by
 * as much as the wash is stronger, and never `faceMost` or more.
 */
export function zoneWallStrength(wash: number): number {
  const kindsWash = KINDS.zone.style.opacity ?? DEFAULT_NODE_STYLE.opacity
  return Math.min(ZONE_WALL.faceMost, ZONE_WALL.face + Math.max(0, wash - kindsWash))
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
