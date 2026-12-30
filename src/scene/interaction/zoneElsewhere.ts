import { footprintBounds } from '../../model/geometry'
import { visibleNodes } from '../../model/layers'
import type { ArchDocument, ID } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'

/** What is said where a shape was let go over a zone of another layer, in the flat view that draws the layers apart. */
export const ZONE_ELSEWHERE_SAYS = 'That zone is on another layer, so the shape did not go into it. "Move to layer" takes it there.'

/**
 * Whether one of those shapes, as the stage draws them now, stands in a zone of another layer and in none of its
 * own. Only where the flat view draws the layers apart: a shape keeps its layer there wherever it is dragged, and
 * once it is let go the layers make room, so it would leave the zone it was seen in without a word.
 */
export function overZoneElsewhere(file: ArchDocument, ids: Iterable<ID>): boolean {
  const drawn = apartOnStage(file)
  if (drawn === file) return false
  const zones = visibleNodes(drawn).filter(({ kind }) => kind === 'zone')
  return [...ids].some((id) => {
    const shape = drawn.nodes[id]
    if (!shape) return false
    const { x, z } = shape.position
    const around = zones.filter((zone) => {
      const { minX, maxX, minZ, maxZ } = footprintBounds(zone)
      return zone.id !== id && x >= minX && x <= maxX && z >= minZ && z <= maxZ
    })
    return around.length > 0 && around.every(({ layerId }) => layerId !== shape.layerId)
  })
}
