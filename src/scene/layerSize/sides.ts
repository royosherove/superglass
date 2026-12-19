import type { Rect2 } from '../../model/geometry'
import type { Vec2 } from '../../model/types'

/**
 * The four sides of the sheet of a layer, each by the edge of the sheet's box that it is: what a side is called,
 * which way it moves and where it runs. Pure.
 */

/** A side of a sheet. */
export type Side = keyof Rect2

/** The four sides. */
export const SIDES: readonly Side[] = ['minX', 'maxX', 'minZ', 'maxZ']

/** The axis of the plane along which a side moves: square to the way it runs. */
export function sideAxis(side: Side): 'x' | 'z' {
  return side === 'minX' || side === 'maxX' ? 'x' : 'z'
}

/** Which way along its axis a side moves away from the middle of its sheet: 1 or -1. */
export function outward(side: Side): 1 | -1 {
  return side === 'maxX' || side === 'maxZ' ? 1 : -1
}

/** The side that lies across the sheet from a side. */
export function across(side: Side): Side {
  return { minX: 'maxX', maxX: 'minX', minZ: 'maxZ', maxZ: 'minZ' }[side] as Side
}

/** The two corners of a sheet between which a side runs. */
export function sideEnds(rect: Rect2, side: Side): [Vec2, Vec2] {
  if (sideAxis(side) === 'x') return [{ x: rect[side], z: rect.minZ }, { x: rect[side], z: rect.maxZ }]
  return [{ x: rect.minX, z: rect[side] }, { x: rect.maxX, z: rect[side] }]
}
