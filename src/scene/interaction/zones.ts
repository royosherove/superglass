import { zoneTitle } from '../../geometry/zoneTitle'
import { pointInFootprint, unrotateLocal } from '../../model/geometry'
import { isNodeEditable } from '../../model/layers'
import { signSide } from '../cornerMarks/zoneSignRules'
import type { ArchDocument, EdgeItem, ID, NodeItem, Vec2 } from '../../model/types'

/**
 * What moves when shapes are dragged: the editable part of the selection, plus whatever the zones among them
 * carry. Pure functions of the document.
 */

function footprintArea(node: NodeItem): number {
  return node.size.width * node.size.depth
}

/** The ids that may be moved: existing shapes that are not locked, on layers that are shown and not locked. */
export function movableIds(doc: ArchDocument, ids: readonly ID[]): ID[] {
  return ids.filter((id) => {
    const node = doc.nodes[id]
    return !!node && isNodeEditable(doc, node)
  })
}

/**
 * The shapes that ride along with the zones among `ids`: editable shapes on the zone's own layer whose centre
 * lies inside it. A zone inside a zone brings its own contents too. Shapes already in `ids` are not repeated.
 *
 * Only shapes smaller than the zone count as being inside it: a big backdrop whose centre happens to fall
 * within a small zone must not be dragged off by it (nor two overlapping zones carry each other in circles).
 */
export function zonePassengers(doc: ArchDocument, ids: readonly ID[]): ID[] {
  const taken = new Set(ids)
  const passengers: ID[] = []
  const zones = ids.map((id) => doc.nodes[id]).filter((n): n is NodeItem => !!n && n.kind === 'zone')
  const all = Object.values(doc.nodes)
  while (zones.length > 0) {
    const zone = zones.pop()!
    const area = footprintArea(zone)
    for (const node of all) {
      if (taken.has(node.id) || node.layerId !== zone.layerId) continue
      if (footprintArea(node) >= area || !isNodeEditable(doc, node)) continue
      if (!pointInFootprint(zone, node.position)) continue
      taken.add(node.id)
      passengers.push(node.id)
      if (node.kind === 'zone') zones.push(node)
    }
  }
  return passengers
}

/** Everything a drag of the selection moves: its editable shapes and, when zones carry, their passengers. */
export function moveSet(doc: ArchDocument, selectedIds: readonly ID[], carryZoneContents: boolean): ID[] {
  const base = movableIds(doc, selectedIds)
  return carryZoneContents ? [...base, ...zonePassengers(doc, base)] : base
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
  // The title begins past a picture that stands before it, and has that much less room.
  const title = zoneTitle({ width: zone.size.width, fontSize }, signSide(zone))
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
