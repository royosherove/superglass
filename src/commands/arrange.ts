import { footprintUnion } from '../model/geometry'
import type { ID, NodeItem } from '../model/types'
import { EPSILON, shapesOf } from '../model/lineUp'
import type { Block } from '../model/lineUp'
import { EXTENT } from '../model/validate'

/**
 * Rotate, lift, height and size steps as plain maths on shapes, and the maths of Align and Space evenly said on
 * from the model (model/lineUp.ts). Nothing in here touches the stores: the `arrange.*` commands decide which
 * shapes take part and write the results back.
 */

export { alignPositions, distributePositions, tidy } from '../model/lineUp'
export type { AlignEdge, Axis, Block, Positions } from '../model/lineUp'

export const ROTATE_STEP = 15
export const HEIGHT_STEP = 8
/** The least and the greatest height a hand gives a shape: the keys, the handle and the Design tab's field read these. */
export const MIN_HEIGHT = 2
/** As tall as a file keeps (model/validate.ts). */
export const MAX_HEIGHT = EXTENT

/** Degrees folded into (−180, 180], the range a person reads most easily: −15 rather than 345. */
export function normalizeDegrees(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360
  return turned > 180 ? turned - 360 : turned
}

/**
 * The next multiple of `step` clockwise (direction 1) or anticlockwise (−1) from `rotation`.
 * Stepping onto multiples (rather than adding 15 to whatever the angle is) means a shape that was turned by
 * hand to 22° gets back to a straight angle.
 */
export function stepRotation(rotation: number, direction: 1 | -1, step = ROTATE_STEP): number {
  const turns = rotation / step
  const next = direction > 0 ? Math.floor(turns + EPSILON) + 1 : Math.ceil(turns - EPSILON) - 1
  return normalizeDegrees(next * step)
}

/** A shape's lift after moving it up or down by `delta`; it never goes below its layer. */
export function stepLift(lift: number, delta: number): number {
  return Math.max(0, lift + delta)
}

/** A height a hand may give a shape: no thinner than a sheet of card, no taller than a file keeps. */
export function clampHeight(value: number): number {
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, value))
}

/**
 * A shape's height after making it taller or shorter by `delta`: it stops at the least and at the greatest, and
 * never moves the wrong way (a shape that a file gave less than the least is not raised by "Make shorter").
 */
export function stepHeight(height: number, delta: number): number {
  if (delta === 0) return height
  const next = clampHeight(height + delta)
  return delta < 0 ? Math.min(height, next) : Math.max(height, next)
}

/** A width and a depth: how much of its layer a shape or a group covers. */
type Footprint = { width: number; depth: number }

/** A group that is resized whole: its shapes, and how many times as large they become. */
export type GroupFactor = { shapes: NodeItem[]; factor: number }

/** A resize writes hundredths: a group that would change by no more than this has its size already. */
const SAME_SIZE = 0.02

/**
 * The width and depth that the first block gives the others: of a shape its own, of a group those of the box
 * round its shapes. A side of that box is held at the longest side that a file keeps for a shape, since the
 * shapes of a group may stand further apart than a shape may be wide.
 */
function measureOf(blocks: readonly Block[]): Footprint | null {
  const shapes = blocks.length > 0 ? shapesOf(blocks[0]) : []
  if (shapes.length === 1) return { width: shapes[0].size.width, depth: shapes[0].size.depth }
  const box = footprintUnion(shapes)
  return box && { width: Math.min(EXTENT, box.maxX - box.minX), depth: Math.min(EXTENT, box.maxZ - box.minZ) }
}

/**
 * Gives every shape the footprint of the first block (its width and depth; how tall a shape stands is left
 * alone), keeping each shape's centre where it is. A group after the first is passed over: it is resized whole
 * (`matchFactors`).
 * @returns new footprints for the shapes that differ from the first
 */
export function matchFootprints(blocks: readonly Block[]): Record<ID, Footprint> {
  const out: Record<ID, Footprint> = {}
  const measure = measureOf(blocks)
  if (!measure) return out
  for (const block of blocks.slice(1)) {
    const [node, ...more] = shapesOf(block)
    if (more.length > 0) continue
    if (node.size.width !== measure.width || node.size.depth !== measure.depth) out[node.id] = { ...measure }
  }
  return out
}

/**
 * How many times as large every group after the first block becomes: the largest factor at which the box round
 * it is no wider and no deeper than the first block, so its shapes keep their proportions and their places
 * within it. A group that has that size already is left out.
 */
export function matchFactors(blocks: readonly Block[]): GroupFactor[] {
  const measure = measureOf(blocks)
  if (!measure) return []
  return blocks.slice(1).flatMap((block) => {
    const shapes = shapesOf(block)
    const box = shapes.length > 1 ? footprintUnion(shapes) : null
    if (!box) return []
    const [width, depth] = [box.maxX - box.minX, box.maxZ - box.minZ]
    const factor = Math.min(measure.width / width, measure.depth / depth)
    return Math.abs(factor - 1) * Math.max(width, depth) > SAME_SIZE ? [{ shapes, factor }] : []
  })
}
