import type { Rect2 } from '../model/geometry'
import type { Vec3 } from '../model/types'

/** True when the segment from p to q passes through the rectangle (Liang-Barsky). */
export function segmentHits(p: Vec3, q: Vec3, r: Rect2): boolean {
  let t0 = 0
  let t1 = 1
  const dx = q.x - p.x
  const dz = q.z - p.z
  const clip = (denominator: number, numerator: number): boolean => {
    if (denominator === 0) return numerator >= 0
    const t = numerator / denominator
    if (denominator < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
    return true
  }
  return clip(-dx, p.x - r.minX) && clip(dx, r.maxX - p.x) && clip(-dz, p.z - r.minZ) && clip(dz, r.maxZ - p.z) && t1 - t0 > 1e-6
}
