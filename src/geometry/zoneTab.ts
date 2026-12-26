/**
 * THE TAB UNDER THE TITLE OF A ZONE: a flat plate inside the north-west corner of the zone that its title lies
 * on, where the style of the zone says so (model/zoneWords.ts). The title is not moved by a unit: the plate is
 * laid round the title where the one rule of the title has it (./zoneTitle.ts). West and north the plate begins
 * at the free edge of the floor, inside whatever frame the zone draws, and never lies on that frame. East it
 * goes on past the widest line of the title, south under the last line, and never past the floor: where the
 * floor is round the plate is cut to it, a wedge in a round corner and a cap across a round end. The block of
 * words is handed in as its caller measured it, so each drawer's plate fits its own words.
 */

import type { Size3, Vec2 } from '../model/types'
import type { ZoneFrame } from '../model/zoneWords'
import { cornerRadius, footprintOutline } from './outline'
import { zoneTitle } from './zoneTitle'
import { ZONE_WALL, zoneFrameDrawn } from './zoneWall'

/** How far in the title of a zone begins. */
const TITLE_INSET = zoneTitle({ width: 0, fontSize: 0 }).north

export const ZONE_TAB = {
  /** How far the plate goes on east of the widest line of the title: as far as the title begins in. */
  past: TITLE_INSET,
  /** How far it goes on under the last line: half of that. */
  under: TITLE_INSET / 2,
  /** How round the one corner is that lies free on the floor, at the most. */
  round: TITLE_INSET / 2,
  /** When it is drawn: after the floor and the wall of every zone and before every line, in whatever zone it lies. */
  order: ZONE_WALL.orderLine - ZONE_WALL.orderStep / 2,
} as const

/** How many chords the free corner of a cut plate is drawn by: as many as a round corner of a zone. */
const ROUND_CHORDS = 6
/** Two points of an outline nearer than this are one. */
const ONE_POINT = 1e-9

/** A zone as far as the tab under its title goes. */
export interface TabbedZone {
  /** The zone as it stands on the stage: turned a quarter, its depth lies where its width lay. */
  size: Size3
  /** Its turn, in degrees. */
  rotation: number
  /** The size of the letters of its title. */
  fontSize: number
  /** The side of the square sign that stands before the title: 0 where the zone wears none. */
  signWidth: number
  /** The radius that the zone draws at its corners, where its style says one. */
  radius: number | undefined
  /** Whether its corners are cut straight. */
  cut: boolean
  /** How wide its line is. */
  lineWidth: number
  /** How large walls are drawn: `walls` of `zoneFrameDrawn`. */
  walls: number
  /** What the zone draws in the place of its wall. */
  frame: ZoneFrame | undefined
}

/** The plate: its four sides from the west and the north edge of the zone, and how round each corner is. */
export interface ZoneTab {
  west: number
  north: number
  east: number
  south: number
  /** How round each corner is: all square where the plate is `cut`. */
  corners: { northWest: number; northEast: number; southEast: number; southWest: number }
  /**
   * Where the round floor of the zone cuts the plate: the outline of the plate, in the place of the four sides
   * and their corners. It runs clockwise as seen from above, `x` from the west and `z` from the north edge of
   * the zone. Absent where the four sides with their corners lie inside the floor.
   */
  cut?: Vec2[]
}

/** Whether a turn in degrees leaves the sides of a zone level with the stage. A turn that is no number is none. */
function byQuarterTurns(rotation: number): boolean {
  if (!Number.isFinite(rotation)) return true
  const quarters = rotation / 90
  return Math.abs(quarters - Math.round(quarters)) < 1e-6
}

/** What is left of an outline on the inner side of the line from `from` to `to`, which has its inside on its right as seen from above. */
function keptInside(outline: readonly Vec2[], from: Vec2, to: Vec2): Vec2[] {
  const side = (p: Vec2): number => (to.x - from.x) * (p.z - from.z) - (to.z - from.z) * (p.x - from.x)
  const kept: Vec2[] = []
  outline.forEach((p, at) => {
    const next = outline[(at + 1) % outline.length]
    const here = side(p)
    const there = side(next)
    if (here >= 0) kept.push(p)
    if (here >= 0 !== there >= 0) {
      const along = here / (here - there)
      kept.push({ x: p.x + (next.x - p.x) * along, z: p.z + (next.z - p.z) * along })
    }
  })
  return kept
}

/**
 * The plate cut to a round floor: the floor inside the frame, drawn by the points that the outline of a zone of
 * that size has, as far as the east and the south side of the plate, whose free corner is round by `loose`
 * where it lies on the floor. Nothing where no piece of the floor is left.
 */
function cutToFloor(size: Size3, free: number, floor: number, east: number, south: number, loose: number): Vec2[] | null {
  const { width, depth } = size
  const ground = footprintOutline('zone', width - free * 2, depth - free * 2, floor).map(({ x, z }) => ({ x: x + width / 2, z: z + depth / 2 }))
  // The east side, the free corner and the south side of the plate, clockwise. West and north the plate ends with the floor.
  const fence: Vec2[] = [{ x: east, z: free }]
  for (let chord = 0; chord <= ROUND_CHORDS; chord++) {
    const turn = (chord / ROUND_CHORDS) * (Math.PI / 2)
    fence.push({ x: east - loose + Math.cos(turn) * loose, z: south - loose + Math.sin(turn) * loose })
  }
  fence.push({ x: free, z: south })
  let plate = ground
  for (let at = 0; at + 1 < fence.length && plate.length > 0; at++) {
    const [from, to] = [fence[at], fence[at + 1]]
    if (Math.hypot(to.x - from.x, to.z - from.z) > ONE_POINT) plate = keptInside(plate, from, to)
  }
  const apart = plate.filter((p, at) => {
    const before = plate[(at + plate.length - 1) % plate.length]
    return Math.hypot(p.x - before.x, p.z - before.z) > ONE_POINT
  })
  return apart.length >= 3 ? apart : null
}

/**
 * THE PLATE UNDER THE TITLE OF A ZONE, or nothing where the zone keeps its title as it is with no plate: a zone
 * turned by no quarter turn (its level title is parallel to none of its edges), corners that are cut, and a
 * title of no size. A corner of the plate that lies in a corner of the floor goes round with it; one that lies
 * on one edge of the floor is square; the one that lies free is round by `round`. Where those four sides would
 * leave a round floor (a round zone, a pill, a title that ends in the arc of a corner) the plate is `cut` to
 * the floor.
 */
export function zoneTab(zone: TabbedZone, block: { width: number; height: number }): ZoneTab | null {
  if (zone.cut || !byQuarterTurns(zone.rotation) || !(block.width > 0) || !(block.height > 0)) return null
  const { width, depth } = zone.size
  const free = zoneFrameDrawn(zone.size, zone.lineWidth, zone.walls, zone.frame).inset
  const title = zoneTitle({ width, fontSize: zone.fontSize, radius: zone.radius }, zone.signWidth)
  const east = Math.min(title.west + block.width + ZONE_TAB.past, width - free)
  // A sign before the title stands on the plate too: its top is level with the first row, and it may be taller than one row.
  const south = Math.min(title.north + Math.max(block.height, zone.signWidth) + ZONE_TAB.under, depth - free)
  const wide = east - free
  const high = south - free
  const toEast = east === width - free
  const toSouth = south === depth - free
  // The corner of the floor inside the frame: the corner that the zone draws, less the frame.
  const floor = Math.max(0, cornerRadius('zone', width, depth, zone.radius) - free)
  if (!(wide > 0) || !(high > 0)) return null
  const loose = toEast || toSouth ? 0 : Math.min(ZONE_TAB.round, wide / 2, high / 2)
  const sides = { west: free, north: free, east, south }
  // Each arc of the floor that the plate meets ends within the plate, and a side that stops short of the floor's edge stops before the arc there.
  const clearEast = toEast ? floor * 2 <= wide : floor <= wide && east <= width - free - floor
  const clearSouth = toSouth ? floor * 2 <= high : floor <= high && south <= depth - free - floor
  if (clearEast && clearSouth) {
    return { ...sides, corners: { northWest: floor, northEast: toEast ? floor : 0, southEast: toEast && toSouth ? floor : loose, southWest: toSouth ? floor : 0 } }
  }
  const cut = cutToFloor(zone.size, free, floor, east, south, loose)
  return cut && { ...sides, corners: { northWest: 0, northEast: 0, southEast: 0, southWest: 0 }, cut }
}
