import { zoneTitle } from '../../geometry/zoneTitle'
import { footprintBounds } from '../../model/geometry'
import type { Measures, Reach } from '../../model/putIn'
import { radiusDrawn } from '../../model/radiusWord'
import type { NodeItem } from '../../model/types'
import { signSide } from '../../scene/cornerMarks/zoneSignRules'
import { nameOnStage } from '../../scene/nodes/labelLayout'

/**
 * What the window measures for a plan of "Put in…" (src/model/putIn.ts): how far a shape reaches with the name
 * under it, and how much room a zone's own title takes under its north edge.
 */

/**
 * How far the shape and the name under it reach from the shape's centre, in plan: to its sides, and up and down
 * the layer. The same figures as the offer "+ Sandbox" draws its zone by (`reachOf` of ../suggest/take.ts): the
 * two are one zone by two doors.
 */
function reachOf(node: NodeItem): Reach {
  const bounds = footprintBounds(node)
  const reach = { x: (bounds.maxX - bounds.minX) / 2, z: (bounds.maxZ - bounds.minZ) / 2 }
  const name = nameOnStage(node)
  if (!name) return reach
  // The room of the name is counted from the middle of the shape, as the reach is.
  return { x: Math.max(reach.x, name.halfWidth), z: Math.max(reach.z, name.bottom) }
}

/* How the pointer reckons a zone's title (`onZoneTitle` of ../../scene/interaction/zones.ts): the room of a letter and of a row, by the font's size. */
const TITLE_GLYPH = 0.62
const TITLE_LINE = 1.3
/** What stays clear under a title before the edge of a zone that stands in the zone. */
const UNDER_TITLE = 8

/** How many rows a zone's title takes where its lines wrap at `room`. */
function titleRows(zone: NodeItem, room: number): number {
  const { fontSize } = zone.style
  return zone.label.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil((line.length * fontSize * TITLE_GLYPH) / room)), 0)
}

/**
 * The room a zone's own title takes under its north edge: the title's inset, its rows, and a little air. About
 * 40 for one row: the edge of a zone that stands in it comes no nearer, so it never runs through the title.
 */
export function titleRoomOf(zone: NodeItem): number {
  const { fontSize } = zone.style
  const title = zoneTitle({ width: zone.size.width, fontSize, radius: radiusDrawn(zone.kind, zone.size, zone.style) }, signSide(zone))
  return title.north + titleRows(zone, title.width) * fontSize * TITLE_LINE + UNDER_TITLE
}

/** The window's measures, as a plan takes them. */
export const MEASURES: Measures = { reachOf, titleRoomOf }
