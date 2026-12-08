import { footprintBounds } from '../model/geometry'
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

function span(rect: Rect2, axis: Axis): [number, number] {
  return axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
}

function shifted(node: NodeItem, axis: Axis, delta: number): Vec2 {
  return axis === 'x'
    ? { x: node.position.x + delta, z: node.position.z }
    : { x: node.position.x, z: node.position.z + delta }
}

/**
 * Brings one edge (or the middle) of every footprint onto a common line.
 *
 * @param anchors the shapes that define the line. By default every shape does (the line is the outermost
 *   edge, or the middle of the whole group). Pass the shapes that cannot move (locked ones) to line the rest
 *   up with them instead.
 * @returns new centres for the shapes that have to move; shapes already on the line are left out
 */
export function alignPositions(
  nodes: readonly NodeItem[],
  axis: Axis,
  edge: AlignEdge,
  anchors: readonly NodeItem[] = nodes,
): Positions {
  const out: Positions = {}
  const refs = anchors.length > 0 ? anchors : nodes
  if (refs.length === 0) return out
  let low = Infinity
  let high = -Infinity
  for (const node of refs) {
    const [a, b] = span(footprintBounds(node), axis)
    low = Math.min(low, a)
    high = Math.max(high, b)
  }
  const line = edge === 'min' ? low : edge === 'max' ? high : (low + high) / 2
  for (const node of nodes) {
    const [a, b] = span(footprintBounds(node), axis)
    const delta = line - (edge === 'min' ? a : edge === 'max' ? b : (a + b) / 2)
    if (Math.abs(delta) > EPSILON) out[node.id] = shifted(node, axis, delta)
  }
  return out
}

/**
 * Spaces three or more shapes evenly along an axis: the two outermost stay where they are and the gaps
 * between neighbours become equal (negative, i.e. an even overlap, when the shapes do not fit).
 *
 * @returns new centres for the shapes that have to move
 */
export function distributePositions(nodes: readonly NodeItem[], axis: Axis): Positions {
  const out: Positions = {}
  if (nodes.length < 3) return out
  const boxes = nodes
    .map((node) => {
      const [low, high] = span(footprintBounds(node), axis)
      return { node, low, high }
    })
    .sort((a, b) => a.low + a.high - (b.low + b.high) || a.low - b.low)
  const first = boxes[0]
  const last = boxes[boxes.length - 1]
  const between = boxes.slice(1, -1)
  const occupied = between.reduce((sum, box) => sum + (box.high - box.low), 0)
  const gap = (last.low - first.high - occupied) / (boxes.length - 1)
  let cursor = first.high + gap
  for (const box of between) {
    const delta = cursor - box.low
    if (Math.abs(delta) > EPSILON) {
      const to = shifted(box.node, axis, delta)
      out[box.node.id] = { x: tidy(to.x), z: tidy(to.z) }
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

/**
 * Gives every shape the footprint of the first one (its width and depth; how tall a shape stands is left
 * alone), keeping each shape's centre where it is.
 * @returns new footprints for the shapes that differ from the first
 */
export function matchFootprints(nodes: readonly NodeItem[]): Record<ID, { width: number; depth: number }> {
  const out: Record<ID, { width: number; depth: number }> = {}
  const model = nodes[0]
  if (!model) return out
  const { width, depth } = model.size
  for (const node of nodes.slice(1)) {
    if (node.size.width !== width || node.size.depth !== depth) out[node.id] = { width, depth }
  }
  return out
}
