import { zoneTitle } from '../../geometry/zoneTitle'
import { unrotateLocal } from '../../model/geometry'
import { movableIds, zonePassengers } from '../../model/lineUp'
import { radiusDrawn } from '../../model/radiusWord'
import { signSide } from '../cornerMarks/zoneSignRules'
import type { ArchDocument, EdgeItem, ID, NodeItem, Vec2 } from '../../model/types'

/**
 * What moves when shapes are dragged: the editable part of the selection, plus whatever the zones among them
 * carry. Pure functions of the document.
 */

/** The ids that may be moved and the shapes that ride along with a zone: the model's, passed on to the stage. */
export { movableIds, zonePassengers }

/** Everything a drag of the selection moves: its editable shapes and, when zones carry, their passengers. A shape of `stays` rides in no zone. */
export function moveSet(doc: ArchDocument, selectedIds: readonly ID[], carryZoneContents: boolean, stays?: ReadonlySet<ID>): ID[] {
  const base = movableIds(doc, selectedIds)
  return carryZoneContents ? [...base, ...zonePassengers(doc, base, stays)] : base
}

/** The connectors that run between two shapes of the set (the ones a duplicate takes along). */
export function edgesWithin(doc: ArchDocument, nodeIds: readonly ID[]): EdgeItem[] {
  const set = new Set(nodeIds)
  return Object.values(doc.edges).filter((e) => set.has(e.source.nodeId) && set.has(e.target.nodeId))
}

/**
 * The connectors with hand-placed bends that run between two shapes of the set. Bend points belong to the pair:
 * they travel with it when both ends make the same move (the rule of the keyboard moves, commands/move.ts), and
 * stay where they were put when only one end moves.
 */
export function bendsWithin(doc: ArchDocument, nodeIds: readonly ID[]): Array<EdgeItem & { waypoints: Vec2[] }> {
  return edgesWithin(doc, nodeIds).filter((e): e is EdgeItem & { waypoints: Vec2[] } => !!e.waypoints?.length)
}

/* How a zone's title sits in its north-west corner, as the scene draws it (an estimate: text is not measured here). */
const TITLE_LINE = 1.3
const TITLE_GLYPH = 0.62
/** The least room the title is given, so that even an unnamed zone has a corner to double-click and name it by. */
const TITLE_MIN_WIDTH = 48
const TITLE_MARGIN = 10

/**
 * True when a point on the zone's layer plane is on (or right around) the zone's title.
 *
 * A zone is two things under the pointer: a title, and a backdrop for whatever is drawn inside it. A double-click
 * on the title edits it; anywhere else inside the zone it means what it means on empty space.
 */
export function onZoneTitle(zone: NodeItem, point: Vec2): boolean {
  const local = unrotateLocal(zone, point.x - zone.position.x, point.z - zone.position.z)
  const fontSize = zone.style.fontSize
  // The title begins past a picture that stands before it and past the arc of a round corner, and has that much less room.
  const title = zoneTitle({ width: zone.size.width, fontSize, radius: radiusDrawn(zone.kind, zone.size, zone.style) }, signSide(zone))
  const room = title.width
  const widths = zone.label.split('\n').map((line) => line.length * fontSize * TITLE_GLYPH)
  const width = Math.min(room, Math.max(TITLE_MIN_WIDTH, ...widths))
  const rows = widths.reduce((count, w) => count + Math.max(1, Math.ceil(w / room)), 0)
  const height = rows * fontSize * TITLE_LINE
  const west = -zone.size.width / 2
  const north = -zone.size.depth / 2
  return (
    local.x >= west &&
    local.x <= west + title.west + width + TITLE_MARGIN &&
    local.z >= north &&
    local.z <= north + title.north + height + TITLE_MARGIN
  )
}
