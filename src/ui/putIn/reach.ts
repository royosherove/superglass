import { footprintBounds, rotateLocal } from '../../model/geometry'
import type { Measures, Reach } from '../../model/putIn'
import type { NodeItem } from '../../model/types'
import { CORNER_INSET, cornerLabelWidth, nameRoom } from '../../scene/nodes/labelLayout'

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
  const room = nameRoom(node)
  if (!room) return reach
  for (const x of [-room.halfWidth, room.halfWidth]) {
    for (const z of [room.top, room.bottom]) {
      const corner = rotateLocal(node, x, z)
      reach.x = Math.max(reach.x, Math.abs(corner.x))
      reach.z = Math.max(reach.z, Math.abs(corner.z))
    }
  }
  return reach
}

/* How the pointer reckons a zone's title (`onZoneTitle` of ../../scene/interaction/zones.ts): the room of a letter and of a row, by the font's size. */
const TITLE_GLYPH = 0.62
const TITLE_LINE = 1.3
/** What stays clear under a title before the edge of a zone that stands in the zone. */
const UNDER_TITLE = 8

/** How many rows a zone's title takes: it wraps at the zone's width, less the inset either side. */
function titleRows(zone: NodeItem): number {
  const { fontSize } = zone.style
  const room = cornerLabelWidth(zone.size, fontSize)
  return zone.label.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil((line.length * fontSize * TITLE_GLYPH) / room)), 0)
}

/**
 * The room a zone's own title takes under its north edge: the title's inset, its rows, and a little air. About
 * 40 for one row: the edge of a zone that stands in it comes no nearer, so it never runs through the title.
 */
export function titleRoomOf(zone: NodeItem): number {
  return CORNER_INSET + titleRows(zone) * zone.style.fontSize * TITLE_LINE + UNDER_TITLE
}

/** The window's measures, as a plan takes them. */
export const MEASURES: Measures = { reachOf, titleRoomOf }
