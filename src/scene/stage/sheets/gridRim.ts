import type { Rect2 } from '../../../model/geometry'
import type { Vec2 } from '../../../model/types'

/**
 * The rim of a sheet with an outline of its own, as the shader of the grid asks it (./gridMaterial.ts): the grid
 * of such a sheet ends at its rim, not at the corners of its box. Pure.
 */

/** The most sides of a rim that the shader of the grid holds: no outline that a sheet can have has more. */
export const RIM_SIDES = 72

/**
 * The sides of a rim that bulges inward nowhere, three numbers each: the vector of length one square to the side
 * that points out of the sheet (x, then z), and how far along that vector the side lies from the middle of `rect`,
 * the box of the sheet. A place of the plane is inside the rim where it lies less far out than every side. None
 * for the square (null), whose grid ends at its box.
 */
export function rimSides(rim: readonly Vec2[] | null, rect: Rect2): number[] {
  if (!rim) return []
  const x = (rect.minX + rect.maxX) / 2
  const z = (rect.minZ + rect.maxZ) / 2
  const sides: number[] = []
  rim.forEach((from, i) => {
    const to = rim[(i + 1) % rim.length]
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    if (length === 0) return
    let outX = (to.z - from.z) / length
    let outZ = (from.x - to.x) / length
    let far = outX * (from.x - x) + outZ * (from.z - z)
    // Whichever way round the rim is said, the middle of the box lies inside it.
    if (far < 0) {
      outX = -outX
      outZ = -outZ
      far = -far
    }
    sides.push(outX, outZ, far)
  })
  return sides
}

/**
 * The rim that a grid ends at: that of the sheet it lies on (`sheet`, its box, and `rim`) where the grid reaches
 * as far as that box and no further, else none: the grid of the ground reaches under every sheet that shows, and
 * ends at the box around them.
 */
export function rimOfGrid(extent: Rect2, sheet: Rect2, rim: readonly Vec2[] | null): readonly Vec2[] | null {
  const onSheet = extent.minX === sheet.minX && extent.maxX === sheet.maxX && extent.minZ === sheet.minZ && extent.maxZ === sheet.maxZ
  return onSheet ? rim : null
}
