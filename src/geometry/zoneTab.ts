/**
 * THE TAB UNDER THE TITLE OF A ZONE: a flat plate inside the north-west corner of the zone that its title lies
 * on, where the style of the zone says so (model/zoneWords.ts). The title is not moved by a unit: the plate is
 * laid round the title where the one rule of the title has it (./zoneTitle.ts). West and north the plate begins
 * at the free edge of the floor, inside whatever frame the zone draws, and never lies on that frame. East it
 * goes on past the widest line of the title, south under the last line, and never past the floor. The block of
 * words is handed in as its caller measured it, so each drawer's plate fits its own words.
 */

import type { Size3 } from '../model/types'
import type { ZoneFrame } from '../model/zoneWords'
import { cornerRadius } from './outline'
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
  corners: { northWest: number; northEast: number; southEast: number; southWest: number }
}

/** Whether a turn in degrees leaves the sides of a zone level with the stage. A turn that is no number is none. */
function byQuarterTurns(rotation: number): boolean {
  if (!Number.isFinite(rotation)) return true
  const quarters = rotation / 90
  return Math.abs(quarters - Math.round(quarters)) < 1e-6
}

/**
 * THE PLATE UNDER THE TITLE OF A ZONE, or nothing where the zone keeps its title as it is with no plate: a zone
 * turned by no quarter turn (its level title is parallel to none of its edges), corners that are cut, a corner
 * so round that its arc does not end within the plate, and a title of no size. A corner of the plate that lies
 * in a corner of the floor goes round with it; one that lies on one edge of the floor is square; the one that
 * lies free is round by `round`.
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
  if (!(wide > 0) || !(high > 0) || floor * (toEast ? 2 : 1) > wide || floor * (toSouth ? 2 : 1) > high) return null
  const loose = toEast || toSouth ? 0 : Math.min(ZONE_TAB.round, wide / 2, high / 2)
  return {
    west: free,
    north: free,
    east,
    south,
    corners: { northWest: floor, northEast: toEast ? floor : 0, southEast: toEast && toSouth ? floor : loose, southWest: toSouth ? floor : 0 },
  }
}
