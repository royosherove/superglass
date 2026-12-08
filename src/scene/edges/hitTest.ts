import type { Vec3 } from '../../model/types'

/**
 * Pointing at a connector. A line a couple of pixels wide is no target, so a connector is hit when the
 * pointer ray passes within a tolerance of its path, and the tolerance is measured on screen: it stays the
 * same few pixels whether the view is zoomed far in or far out. Pure maths: no three.js.
 */

export interface PickRay {
  origin: Vec3
  /** Unit length. */
  direction: Vec3
}

export interface PathHit {
  /** Distance along the ray at which it passes closest to the path. */
  distance: number
  /** The point of the path nearest to the ray. */
  point: Vec3
  /** How far apart the ray and the path are there, as a share of the tolerance: 0 = dead on, 1 = only just. */
  miss: number
}

interface Approach {
  /** Distance along the ray. */
  t: number
  /** Position along the segment, 0..1. */
  s: number
  gap: number
}

/** Closest approach of a ray to the segment a–b. */
function approach(ray: PickRay, a: Vec3, b: Vec3): Approach {
  const u = ray.direction
  const vx = b.x - a.x
  const vy = b.y - a.y
  const vz = b.z - a.z
  const wx = ray.origin.x - a.x
  const wy = ray.origin.y - a.y
  const wz = ray.origin.z - a.z
  const uv = u.x * vx + u.y * vy + u.z * vz
  const vv = vx * vx + vy * vy + vz * vz
  const uw = u.x * wx + u.y * wy + u.z * wz
  const vw = vx * wx + vy * wy + vz * wz
  // Closest points of the two endless lines, then pulled back onto the segment and the forward half of the ray.
  const denom = vv - uv * uv
  let s = denom > 1e-12 ? (vw - uv * uw) / denom : 0
  s = Math.max(0, Math.min(1, s))
  const t = Math.max(0, uv * s - uw)
  if (vv > 1e-12) s = Math.max(0, Math.min(1, (uv * t + vw) / vv))
  const gap = Math.hypot(wx + u.x * t - vx * s, wy + u.y * t - vy * s, wz + u.z * t - vz * s)
  return { t, s, gap }
}

/**
 * Where a pointer ray hits a path, or null when it passes further away than the tolerance.
 * `tolerance(point)` is how close, in world units, the ray must come to that point of the path; of several
 * pieces within reach, the one the ray comes closest to (relative to its tolerance) wins.
 */
export function hitPath(ray: PickRay, samples: readonly Vec3[], tolerance: (point: Vec3) => number): PathHit | null {
  let best: PathHit | null = null
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i]
    const b = samples[i + 1]
    const { t, s, gap } = approach(ray, a, b)
    const point = { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s }
    const reach = tolerance(point)
    if (!(reach > 0) || gap > reach) continue
    const miss = gap / reach
    if (!best || miss < best.miss) best = { distance: t, point, miss }
  }
  return best
}

export interface PickPlate {
  centre: Vec3
  /** Unit vectors along the plate's width and height. */
  right: Vec3
  up: Vec3
  halfWidth: number
  halfHeight: number
}

/** Where a pointer ray passes through a flat rectangle (a label's plate), or null when it misses. */
export function hitPlate(ray: PickRay, plate: PickPlate): { distance: number; point: Vec3 } | null {
  const { right, up, centre } = plate
  const nx = right.y * up.z - right.z * up.y
  const ny = right.z * up.x - right.x * up.z
  const nz = right.x * up.y - right.y * up.x
  const facing = ray.direction.x * nx + ray.direction.y * ny + ray.direction.z * nz
  if (Math.abs(facing) < 1e-9) return null
  const distance =
    ((centre.x - ray.origin.x) * nx + (centre.y - ray.origin.y) * ny + (centre.z - ray.origin.z) * nz) / facing
  if (!(distance > 0)) return null
  const point = {
    x: ray.origin.x + ray.direction.x * distance,
    y: ray.origin.y + ray.direction.y * distance,
    z: ray.origin.z + ray.direction.z * distance,
  }
  const dx = point.x - centre.x
  const dy = point.y - centre.y
  const dz = point.z - centre.z
  if (Math.abs(dx * right.x + dy * right.y + dz * right.z) > plate.halfWidth) return null
  if (Math.abs(dx * up.x + dy * up.y + dz * up.z) > plate.halfHeight) return null
  return { distance, point }
}

/** Radius of the smallest sphere round `centre` that holds every sample: a cheap first test before `hitPath`. */
export function boundingRadius(samples: readonly Vec3[], centre: Vec3): number {
  let radius = 0
  for (const p of samples) radius = Math.max(radius, Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z))
  return radius
}

/** How close a ray passes to a point. */
export function rayGap(ray: PickRay, p: Vec3): number {
  const wx = p.x - ray.origin.x
  const wy = p.y - ray.origin.y
  const wz = p.z - ray.origin.z
  const t = Math.max(0, wx * ray.direction.x + wy * ray.direction.y + wz * ray.direction.z)
  return Math.hypot(wx - ray.direction.x * t, wy - ray.direction.y * t, wz - ray.direction.z * t)
}
