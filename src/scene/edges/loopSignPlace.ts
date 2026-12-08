import type { Vec2, Vec3 } from '../../model/types'

/**
 * Where the sign of a loop stands (LoopSign.tsx): at the point of the loop's line, as it is drawn, that is
 * farthest from the middle of its shape seen from above. On a right-angled loop that is its outer corner; in 3D
 * it is the same point, at the height the line has there. Null for a line with no point.
 */
export function loopSignAt(line: readonly Vec3[], middle: Vec2): Vec3 | null {
  let farthest: Vec3 | null = null
  let most = -1
  for (const point of line) {
    const away = Math.hypot(point.x - middle.x, point.z - middle.z)
    if (away > most) {
      most = away
      farthest = point
    }
  }
  return farthest
}
