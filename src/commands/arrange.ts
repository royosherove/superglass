import { footprintUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ID, NodeItem, Vec2 } from '../model/types'
import { EXTENT } from '../model/validate'

/**
 * Align, distribute, rotate, lift and height steps as plain maths on shapes. Nothing in here touches the
 * stores: the `arrange.*` commands decide which shapes take part and write the results back.
 *
 * Shapes are lined up by the bounds of their (rotated) footprints, ignoring which layer they sit on, so a
 * selection that spans layers lines up the way it looks in the 2D view.
 */

/**
 * What is lined up as one: a shape, or the shapes of a group that is selected whole. A group is lined up by the
 * box round the footprints of its shapes and every shape of it moves by the same distance, so it keeps its
 * arrangement.
 */
export type Block = NodeItem | NodeItem[]

/** A layer-plane axis: x runs left to right in a flat diagram, z top to bottom. */
export type Axis = 'x' | 'z'
/** Which part of each footprint is brought into line: its low edge, its middle or its high edge. */
export type AlignEdge = 'min' | 'center' | 'max'
/** New footprint centres, by node id. */
export type Positions = Record<ID, Vec2>

export const ROTATE_STEP = 15
export const HEIGHT_STEP = 8
/** The least and the greatest height a hand gives a shape: the keys, the handle and the Design tab's field read these. */
export const MIN_HEIGHT = 2
/** As tall as a file keeps (model/validate.ts). */
export const MAX_HEIGHT = EXTENT

const EPSILON = 1e-6

function shapesOf(block: Block): NodeItem[] {
  return Array.isArray(block) ? block : [block]
}

function span(rect: Rect2, axis: Axis): [number, number] {
  return axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
}

/** Each block with its shapes and the low and the high edge of its box along an axis. A block of no shapes is left out. */
function spans(blocks: readonly Block[], axis: Axis): Array<{ shapes: NodeItem[]; low: number; high: number }> {
  return blocks.flatMap((block) => {
    const shapes = shapesOf(block)
    const box = footprintUnion(shapes)
    if (!box) return []
    const [low, high] = span(box, axis)
    return [{ shapes, low, high }]
  })
}

function shifted(node: NodeItem, axis: Axis, delta: number): Vec2 {
  return axis === 'x'
    ? { x: node.position.x + delta, z: node.position.z }
    : { x: node.position.x, z: node.position.z + delta }
}

/**
 * Brings one edge (or the middle) of every block onto a common line.
 *
 * @param anchors the blocks that define the line. By default every block does (the line is the outermost
 *   edge, or the middle of them all). Pass the blocks that cannot move (locked ones) to line the rest
 *   up with them instead.
 * @returns new centres for the shapes that have to move; shapes already on the line are left out
 */
export function alignPositions(
  blocks: readonly Block[],
  axis: Axis,
  edge: AlignEdge,
  anchors: readonly Block[] = blocks,
): Positions {
  const out: Positions = {}
  const refs = spans(anchors.length > 0 ? anchors : blocks, axis)
  if (refs.length === 0) return out
  const low = Math.min(...refs.map((ref) => ref.low))
  const high = Math.max(...refs.map((ref) => ref.high))
  const line = edge === 'min' ? low : edge === 'max' ? high : (low + high) / 2
  for (const { shapes, low: a, high: b } of spans(blocks, axis)) {
    const delta = line - (edge === 'min' ? a : edge === 'max' ? b : (a + b) / 2)
    if (Math.abs(delta) > EPSILON) for (const node of shapes) out[node.id] = shifted(node, axis, delta)
  }
  return out
}

/**
 * Spaces three or more blocks evenly along an axis: the two outermost stay where they are and the gaps
 * between neighbours become equal (negative, i.e. an even overlap, when the blocks do not fit).
 *
 * @returns new centres for the shapes that have to move
 */
export function distributePositions(blocks: readonly Block[], axis: Axis): Positions {
  const out: Positions = {}
  const boxes = spans(blocks, axis).sort((a, b) => a.low + a.high - (b.low + b.high) || a.low - b.low)
  if (boxes.length < 3) return out
  const first = boxes[0]
  const last = boxes[boxes.length - 1]
  const between = boxes.slice(1, -1)
  const occupied = between.reduce((sum, box) => sum + (box.high - box.low), 0)
  const gap = (last.low - first.high - occupied) / (boxes.length - 1)
  let cursor = first.high + gap
  for (const box of between) {
    const delta = cursor - box.low
    if (Math.abs(delta) > EPSILON) {
      for (const node of box.shapes) {
        const to = shifted(node, axis, delta)
        out[node.id] = { x: tidy(to.x), z: tidy(to.z) }
      }
    }
    cursor += box.high - box.low + gap
  }
  return out
}

/**
 * A coordinate to three decimals, which is how a drag writes it. Even gaps are rarely whole numbers, and adding
 * a distance to a position leaves crumbs of floating point: without this the document fills up with
 * -66.66666666666669 and 2.589999999999975. (Not snapped to the grid: that would make the gaps uneven.)
 */
export function tidy(value: number): number {
  // "+ 0" turns the -0 that rounding a small negative number leaves into 0.
  return Math.round(value * 1000) / 1000 + 0
}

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
