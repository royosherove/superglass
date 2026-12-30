import type { Vec2, Vec3 } from '../model/types'
import { pointInOutline } from './outline'
import { pointAtDistance } from './path'
import type { MeasuredPath } from './path'

/** What stands between a place of a drawing and the eye that looks at it. */

/** What stands on an outline, from one height to another. The outline is where it stands on the ground. */
export interface Standing {
  outline: readonly Vec2[]
  base: number
  top: number
  /** The rectangle around the outline, west to east and north to south. */
  around: readonly [west: number, north: number, east: number, south: number]
}

export function standing(outline: readonly Vec2[], base: number, top: number): Standing {
  const around: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, z } of outline) {
    around[0] = Math.min(around[0], x)
    around[1] = Math.min(around[1], z)
    around[2] = Math.max(around[2], x)
    around[3] = Math.max(around[3], z)
  }
  return { outline, base, top, around }
}

/**
 * Whether a straight way over the ground meets an outline. Its far end is asked first: seen from behind a shape,
 * the way to the eye most often ends over it. Plain numbers, as every head asks this many times in every frame.
 */
function meets(outline: readonly Vec2[], ax: number, az: number, bx: number, bz: number): boolean {
  if (pointInOutline(outline, { x: bx, z: bz }) || pointInOutline(outline, { x: ax, z: az })) return true
  const dx = bx - ax
  const dz = bz - az
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const c = outline[i]
    const d = outline[j]
    if ((dx * (c.z - az) - dz * (c.x - ax)) * (dx * (d.z - az) - dz * (d.x - ax)) >= 0) continue
    const ex = d.x - c.x
    const ez = d.z - c.z
    if ((ex * (az - c.z) - ez * (ax - c.x)) * (ex * (bz - c.z) - ez * (bx - c.x)) < 0) return true
  }
  return false
}

/** Whether a body stands between a place and the eye. `way`: the whole way from the place to the eye. */
export function standsBefore(body: Standing, at: Vec3, way: Vec3): boolean {
  if (way.y <= 0) return false
  // The part of the way, from 0 to 1, that lies between the foot of the body and its top.
  const from = Math.max(0, (body.base - at.y) / way.y)
  const to = Math.min(1, (body.top - at.y) / way.y)
  if (to <= from) return false
  const ax = at.x + way.x * from
  const az = at.z + way.z * from
  const bx = at.x + way.x * to
  const bz = at.z + way.z * to
  const [west, north, east, south] = body.around
  if (Math.max(ax, bx) < west || Math.min(ax, bx) > east || Math.max(az, bz) < north || Math.min(az, bz) > south) return false
  return meets(body.outline, ax, az, bx, bz)
}

/** Where along a head the eye has to see it, from its tip (0) to its base (1). Its very tip touches the shape and tells nothing. */
const SEEN_AT = [0.2, 0.6, 1] as const
/** A head steps back by its own length while it looks for a place in sight, and then comes forward again by halves, so often. */
const HALVES = 5
/** So many lengths of a head are left free at the far end of its line, where another head may stand. */
const LEFT_FREE = 1

/** Where the end of a line that wears a head stands on its path: at its start, or at its other end. */
export type PathEnd = 'start' | 'end'

/** A place of a path, so far from one of its ends. */
export const fromPathEnd = (path: MeasuredPath, end: PathEnd, far: number): Vec3 => pointAtDistance(path, end === 'start' ? far : path.length - far)

/**
 * How far from its end a head of a line stands so that the shape at that end does not hide it from the eye: 0
 * where it is in sight at the end itself, else the least way back along the line. 0 as well where the shape hides
 * that whole part of the line, so that such a head stays where it was. `toward`: the way from a place to the eye.
 */
export function headInSight(path: MeasuredPath, end: PathEnd, length: number, shape: Standing, toward: (at: Vec3) => Vec3): number {
  const seen = (back: number): boolean =>
    SEEN_AT.every((share) => {
      const at = fromPathEnd(path, end, back + share * length)
      return !standsBefore(shape, at, toward(at))
    })
  if (!(length > 0) || seen(0)) return 0
  const most = path.length - (1 + LEFT_FREE) * length
  let clear = length
  while (clear <= most && !seen(clear)) clear += length
  if (clear > most) return 0
  let hidden = clear - length
  for (let i = 0; i < HALVES; i++) {
    const between = (hidden + clear) / 2
    if (seen(between)) clear = between
    else hidden = between
  }
  return clear
}
