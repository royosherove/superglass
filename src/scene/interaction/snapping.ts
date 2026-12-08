import { snap } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { Vec2 } from '../../model/types'

/**
 * Snapping maths for dragging shapes: the Shift axis constraint, alignment to other shapes' edges and centres
 * ("smart guides") and grid snapping. Pure: no stores, no three.js, so every rule here is unit-tested.
 */

export type Axis = 'x' | 'z'

/** A straight alignment guide on a layer plane. */
export interface GuideLine {
  /** 'x': the line x = `at`, running along Z. 'z': the line z = `at`, running along X. */
  axis: Axis
  at: number
  /** Extent along the other axis: covers the moving shapes and everything they line up with. */
  from: number
  to: number
}

/** Two lines closer than this count as the same line (positions are whole or half units in practice). */
const ALIGNED = 0.01

/** The lines of a rectangle that can align on an axis: its two edges and its centre line. */
function linesOf(r: Rect2, axis: Axis): { edges: [number, number]; centre: number } {
  return axis === 'x'
    ? { edges: [r.minX, r.maxX], centre: (r.minX + r.maxX) / 2 }
    : { edges: [r.minZ, r.maxZ], centre: (r.minZ + r.maxZ) / 2 }
}

/**
 * Like aligns with like: an edge with an edge (either one), a centre with a centre. A centre meeting somebody
 * else's edge is a coincidence, not an alignment, and guides for it would only add noise.
 * Each pair is [line of the moving rectangle, line of the target].
 */
function pairs(moving: Rect2, target: Rect2, axis: Axis): Array<[number, number]> {
  const m = linesOf(moving, axis)
  const t = linesOf(target, axis)
  return [
    [m.centre, t.centre],
    [m.edges[0], t.edges[0]],
    [m.edges[0], t.edges[1]],
    [m.edges[1], t.edges[0]],
    [m.edges[1], t.edges[1]],
  ]
}

/** The rectangle's extent along the axis a guide on `axis` runs along (the other one). */
function spanOf(r: Rect2, axis: Axis): [number, number] {
  return axis === 'x' ? [r.minZ, r.maxZ] : [r.minX, r.maxX]
}

export function shiftRect(r: Rect2, d: Vec2): Rect2 {
  return { minX: r.minX + d.x, maxX: r.maxX + d.x, minZ: r.minZ + d.z, maxZ: r.maxZ + d.z }
}

/**
 * The smallest shift along `axis`, no larger than `tolerance`, that lines an edge or the centre of one of the
 * moving rectangles up with an edge or the centre of a target. Null when nothing is that close.
 */
export function alignmentShift(
  moving: readonly Rect2[],
  targets: readonly Rect2[],
  axis: Axis,
  tolerance: number,
): number | null {
  let best: number | null = null
  for (const m of moving) {
    for (const t of targets) {
      for (const [line, targetLine] of pairs(m, t, axis)) {
        const shift = targetLine - line
        if (Math.abs(shift) <= tolerance && (best === null || Math.abs(shift) < Math.abs(best))) best = shift
      }
    }
  }
  return best
}

/**
 * The guides to draw for rectangles that already sit where they will be dropped: one per line of a moving
 * rectangle that coincides with the matching line of at least one target, long enough to reach every target on it.
 */
export function alignmentGuides(
  moving: readonly Rect2[],
  targets: readonly Rect2[],
  axes: readonly Axis[],
): GuideLine[] {
  const out: GuideLine[] = []
  for (const axis of axes) {
    const byLine = new Map<number, GuideLine>()
    for (const m of moving) {
      const [from, to] = spanOf(m, axis)
      for (const t of targets) {
        const [a, b] = spanOf(t, axis)
        for (const [line, targetLine] of pairs(m, t, axis)) {
          if (Math.abs(targetLine - line) > ALIGNED) continue
          // The grabbed shape and the whole moving set often share a line, and several shapes may sit on it:
          // it is drawn once, long enough for all of them.
          const key = Math.round(line / ALIGNED)
          const known = byLine.get(key)
          if (known) {
            known.from = Math.min(known.from, from, a)
            known.to = Math.max(known.to, to, b)
          } else {
            byLine.set(key, { axis, at: line, from: Math.min(from, a), to: Math.max(to, b) })
          }
        }
      }
    }
    out.push(...byLine.values())
  }
  return out
}

/** With Shift held a drag follows one axis only. Returns the axis that must stay put: the one moved along less. */
export function lockedAxis(raw: Vec2): Axis {
  return Math.abs(raw.x) >= Math.abs(raw.z) ? 'z' : 'x'
}

export interface DragInput {
  /** How far the pointer has travelled on the grab plane since the drag began. */
  raw: Vec2
  /** Where the grabbed shape's centre was when the drag began. */
  grabStart: Vec2
  /** Footprints, at drag start, whose edges and centres may align: the grabbed shape and the moving set as a whole. */
  movingStart: readonly Rect2[]
  /** Footprints of the shapes that stay put on the same layer. */
  targets: readonly Rect2[]
  /** Grid cell size; 0 turns grid snapping off. */
  grid: number
  /** Whether to align with other shapes at all (Mod turns it off, together with the grid). */
  align: boolean
  /** How close, in world units along each axis, a line must be to pull the shape onto it. */
  toleranceX: number
  toleranceZ: number
  /** Shift: keep to the dominant axis. */
  constrain: boolean
  /** An axis that must stay put whatever the travel (a layer seen edge-on is dragged along one axis only). */
  lock?: Axis
}

export interface DragResult {
  /** The movement to apply to every moving shape. */
  delta: Vec2
  guides: GuideLine[]
}

/**
 * Turns raw pointer travel into the movement to apply. Per axis, in order of precedence:
 * a locked axis or the Shift constraint (no movement at all), alignment with another shape when one is within tolerance,
 * the grid, and otherwise whole units so free movement still leaves tidy numbers behind.
 */
export function resolveDrag(input: DragInput): DragResult {
  const locked = input.lock ?? (input.constrain ? lockedAxis(input.raw) : null)
  const delta: Vec2 = { x: locked === 'x' ? 0 : input.raw.x, z: locked === 'z' ? 0 : input.raw.z }
  const free = (['x', 'z'] as const).filter((axis) => axis !== locked)
  const proposed = input.movingStart.map((r) => shiftRect(r, delta))

  for (const axis of free) {
    const tolerance = axis === 'x' ? input.toleranceX : input.toleranceZ
    const shift = input.align ? alignmentShift(proposed, input.targets, axis, tolerance) : null
    if (shift !== null) {
      delta[axis] += shift
    } else {
      const start = input.grabStart[axis]
      const landed = start + delta[axis]
      delta[axis] = (input.grid > 0 ? snap(landed, input.grid) : Math.round(landed)) - start
    }
  }

  const guides = input.align
    ? alignmentGuides(
        input.movingStart.map((r) => shiftRect(r, delta)),
        input.targets,
        free,
      )
    : []
  return { delta, guides }
}

/** Snaps a point on a layer plane: to the grid when there is one, to whole units otherwise. */
export function snapPoint(p: Vec2, grid: number): Vec2 {
  return grid > 0 ? { x: snap(p.x, grid), z: snap(p.z, grid) } : { x: Math.round(p.x), z: Math.round(p.z) }
}
