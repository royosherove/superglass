import { bodyOutlines, offsetOutline } from '../../geometry/shapes3d'
import { zoneWallThick } from '../../geometry/zoneWall'
import type { CornerHanded } from '../../model/radiusWord'
import type { Size3, Vec2 } from '../../model/types'
import { ZONE_GRIP_INSIDE, ZONE_GRIP_OUTSIDE } from './constants'

/**
 * The band along a zone's border as seen from above: the outline of the zone with the corner that its style
 * answers (`radius`: round, or cut straight), how far out the band reaches and the floor that it surrounds. The band reaches as far into
 * the zone as the wall is wide, and the grip's own width at the least.
 */
export function zoneBorderBand(size: Size3, walls: number, radius?: CornerHanded): { outline: Vec2[]; outer: Vec2[]; floor: Vec2[] } {
  const outline = bodyOutlines('zone', size.width, size.depth, radius)[0]
  return { outline, outer: offsetOutline(outline, -ZONE_GRIP_OUTSIDE), floor: offsetOutline(outline, Math.max(ZONE_GRIP_INSIDE, zoneWallThick(size, walls))) }
}
