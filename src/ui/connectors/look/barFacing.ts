import { nodeFootprint, pointInOutline } from '../../../geometry/outline'
import { rotateLocal, unrotateLocal } from '../../../model/geometry'
import type { NodeItem, Vec2, Vec3 } from '../../../model/types'

/**
 * Where a bar as an end of a connector lies against the shape it touches, and which way it faces. Pure geometry
 * with nothing of the stage in it, so that the stage and every exporter can ask the same question of a shape.
 */

/** An end counts as standing on a shape's outline within this many units of it. */
const ON_OUTLINE = 1.5
/** A bar lies along an outline only where its line comes in from outside it, however slanted. */
const FROM_OUTSIDE = 0.02
/** A bar stays square to its line while no more than this share of it would lie under the shape. */
const UNDER_THE_SHAPE = 0.1
/** A place of a bar closer to the outline than this lies on it, not under the shape: an outline is corners, not the curve itself. */
const ON_THE_LINE = 0.02
/** The places of a bar that are asked whether they lie under the shape: so many across it, so many along its line. */
const ACROSS = 15
const ALONG = 5
/** How far along the outline, in half bars, a dent's side is followed before it counts as a wall. */
const DENT_SIDE = 3
/** A bar never stands further out from the end of its line than this many half bars. */
const FARTHEST = 2

/** The line's own width where a caller does not say how thick its bar is. */
const USUAL_THICKNESS = 2.5

export interface BarSeat {
  /** The way the bar faces: the unit vector into the shape, square to the bar itself. */
  facing: Vec3
  /**
   * The middle of the face that lies against the shape. The end of the line, but for an end that stands in a
   * dent of its shape: there the bar lies across the dent, resting on the shape either side of it, and the line
   * runs on through it to the bottom of the dent.
   */
  at: Vec3
}

/** The side of an outline a point is nearest to: which one, how far along it, and how far off it the point is. */
function nearestSide(outline: readonly Vec2[], p: Vec2): { side: number; share: number; off: number } {
  let side = -1
  let share = 0
  let off = Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const square = ex * ex + ez * ez
    if (square < 1e-12) continue
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / square))
    const away = Math.hypot(p.x - (a.x + ex * t), p.z - (a.z + ez * t))
    if (away < off) {
      off = away
      side = i
      share = t
    }
  }
  return { side, share, off }
}

/**
 * Where a bar lies and which way it faces where its connector meets `node` at `at`. `toward` is the way the line
 * itself arrives, pointing at the shape; `reach` is half the bar's width and `thick` how thick it is along its
 * line (the line's own width).
 *
 * A bar is a short line across the end of its connector, and stays square to its line wherever nearly all of it
 * then shows (nine tenths or more): a line that meets a side squarely, and one that meets a rounded outline a
 * little off square. Where more of it would lie under the shape (a straight connector nearly always; any
 * connector on the side of a diamond) it lies ALONG the outline instead: square to a ruler held against the
 * outline at the end and reaching half the bar's width either side. On a straight side the ruler lies on the
 * side; at a corner it rests on both sides alike; over a dent it bridges the dent, and the bar stands where the
 * ruler does, out of the dent, with the line running on through it to the bottom of the dent.
 *
 * Null where the outline has no say, and the bar stays as the layout has it, square to its line at the end: the
 * line stands on end there (a bar on a shape's top or underside is a plate), the end is not on the outline, or
 * the line does not come in from outside it.
 */
export function barSeat(node: NodeItem, at: Vec3, toward: Vec3, reach: number, thick: number = USUAL_THICKNESS): BarSeat | null {
  if (Math.abs(toward.y) > 0.5) return null
  const outline = nodeFootprint(node)
  const count = outline.length
  if (count < 3) return null
  const p = unrotateLocal(node, at.x - node.position.x, at.z - node.position.z)

  // The side the end stands on: the nearest.
  const { side, share, off } = nearestSide(outline, p)
  if (side < 0 || off > ON_OUTLINE) return null
  const a = outline[side]
  const b = outline[(side + 1) % count]
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  // The way the outline runs there (clockwise on the screen, geometry/outline.ts) and the way out of the shape.
  const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const out = { x: along.z, z: -along.x }
  const on = { x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share }
  /** The outline's corner `k` steps on from the side the end stands on, going one way. */
  const corner = (step: 1 | -1, k: number) => outline[(((step === 1 ? side + 1 + k : side - k) % count) + count) % count]

  // How far the ruler has to turn outward to rest on the outermost thing within its reach, going one way.
  const turn = (step: 1 | -1): number => {
    let most = -Infinity
    let from = on
    let walked = 0
    for (let k = 0; k < count && walked < reach; k++) {
      const next = corner(step, k)
      const piece = Math.hypot(next.x - from.x, next.z - from.z)
      const left = reach - walked
      const to = piece > left ? { x: from.x + ((next.x - from.x) * left) / piece, z: from.z + ((next.z - from.z) * left) / piece } : next
      const vx = to.x - on.x
      const vz = to.z - on.z
      if (Math.hypot(vx, vz) > 1e-6) most = Math.max(most, Math.atan2(vx * out.x + vz * out.z, step * (vx * along.x + vz * along.z)))
      walked += piece
      from = next
    }
    return most === -Infinity ? 0 : most
  }
  const ahead = turn(1)
  const behind = turn(-1)
  // The ruler runs from where it rests behind to where it rests ahead.
  let wayX = along.x * (Math.cos(ahead) + Math.cos(behind)) + out.x * (Math.sin(ahead) - Math.sin(behind))
  let wayZ = along.z * (Math.cos(ahead) + Math.cos(behind)) + out.z * (Math.sin(ahead) - Math.sin(behind))
  const size = Math.hypot(wayX, wayZ)
  if (size < 1e-6) {
    wayX = along.x
    wayZ = along.z
  } else {
    wayX /= size
    wayZ /= size
  }
  // Square to it, into the shape, in the world (the shape may be turned).
  const inward = rotateLocal(node, -wayZ, wayX)
  if (inward.x * toward.x + inward.z * toward.z < FROM_OUTSIDE) return null

  // The way the line arrives, on the plan, as the shape sees it.
  const level = Math.hypot(toward.x, toward.z)
  const line = unrotateLocal(node, toward.x / level, toward.z / level)

  // Square to its line, where nearly all of the bar then shows.
  let under = 0
  for (let i = 0; i < ACROSS; i++) {
    for (let k = 0; k < ALONG; k++) {
      const across = ((i + 0.5) / ACROSS - 0.5) * 2 * reach
      const back = ((k + 0.5) / ALONG) * thick
      const place = { x: p.x - line.x * back - line.z * across, z: p.z - line.z * back + line.x * across }
      if (pointInOutline(outline, place) && nearestSide(outline, place).off > ON_THE_LINE) under++
    }
  }
  if (under <= UNDER_THE_SHAPE * ACROSS * ALONG) return { facing: { x: toward.x / level + 0, y: 0, z: toward.z / level + 0 }, at }

  // Along the outline. Where the outline within the bar's span stands out past the end (the end is in a dent),
  // the ruler rests out there: how far out of the shape each thing of the outline would hold it, and where
  // across the bar that thing is.
  const facing = { x: inward.x + 0, y: 0, z: inward.z + 0 }
  const held = (q: { x: number; z: number }) => ({
    out: (q.x - p.x) * wayZ - (q.z - p.z) * wayX,
    across: (q.x - p.x) * wayX + (q.z - p.z) * wayZ,
  })
  // The farthest out that the outline holds the ruler on one side of the end: its side is followed until it
  // leaves the bar's span.
  const rests = (step: 1 | -1): number => {
    let from = held(on)
    let most = from.out
    let last = on
    let walked = 0
    for (let k = 0; k < count && walked < reach * DENT_SIDE; k++) {
      const point = corner(step, k)
      const next = held(point)
      walked += Math.hypot(point.x - last.x, point.z - last.z)
      last = point
      if (Math.abs(next.across) > reach) {
        const edge = next.across > 0 ? reach : -reach
        const part = Math.abs(next.across - from.across) < 1e-9 ? 0 : (edge - from.across) / (next.across - from.across)
        return Math.max(most, from.out + (next.out - from.out) * Math.max(0, Math.min(1, part)))
      }
      most = Math.max(most, next.out)
      from = next
    }
    return most
  }
  const one = rests(1)
  const other = rests(-1)
  // It rests on both sides of a dent. Where one side alone stands out (a wall beside the end), on the lower.
  const high = Math.max(one, other)
  const low = Math.min(one, other)
  // Never so far out that a slanted line would pass the bar by: the line still runs into it, and on to the shape.
  const meets = line.x * -wayZ + line.z * wayX
  const slides = Math.abs(line.x * wayX + line.z * wayZ)
  const lift = Math.min(high - low <= reach ? high : low, reach * FARTHEST, slides > 1e-9 ? (reach * meets) / (2 * slides) : Infinity)
  if (!(lift > 1e-6)) return { facing, at }
  return { facing, at: { x: at.x - facing.x * lift, y: at.y - (toward.y / level) * lift, z: at.z - facing.z * lift } }
}

/**
 * Which way a bar faces where its connector meets `node` at `at`: the unit vector into the shape (`barSeat`,
 * which also says where the bar stands). Null where the outline has no say.
 */
export function barFacing(node: NodeItem, at: Vec3, toward: Vec3, reach: number, thick: number = USUAL_THICKNESS): Vec3 | null {
  return barSeat(node, at, toward, reach, thick)?.facing ?? null
}
