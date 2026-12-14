import { artworkFor } from '../../art'
import { KINDS } from '../../model/defaults'
import { footprintUnion, rotateLocal, snap, unrotateLocal } from '../../model/geometry'
import type { EdgeItem, ID, NodeItem, ShapeKind, Vec2 } from '../../model/types'
import { EXTENT, WORLD } from '../../model/validate'

/**
 * Resizing a footprint by one of its eight handles. Pure: no scene, no store.
 *
 * Everything is solved in the shape's own (rotated) frame as it was when the drag started, so a rotated
 * shape resizes along its own sides and the side / corner opposite the handle stays exactly where it was.
 */

export type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

/** Which sides a handle moves: x = −1 west, +1 east, 0 neither; z = −1 north, +1 south, 0 neither. */
export interface ResizeHandle {
  id: ResizeHandleId
  x: -1 | 0 | 1
  z: -1 | 0 | 1
}

/** Clockwise from the north-west corner, the order they are drawn in. */
export const RESIZE_HANDLES: readonly ResizeHandle[] = [
  { id: 'nw', x: -1, z: -1 },
  { id: 'n', x: 0, z: -1 },
  { id: 'ne', x: 1, z: -1 },
  { id: 'e', x: 1, z: 0 },
  { id: 'se', x: 1, z: 1 },
  { id: 's', x: 0, z: 1 },
  { id: 'sw', x: -1, z: 1 },
  { id: 'w', x: -1, z: 0 },
]

const CORNER_HANDLES: readonly ResizeHandle[] = RESIZE_HANDLES.filter((h) => h.x !== 0 && h.z !== 0)

/**
 * What resizing may do to a shape's proportions (width : depth):
 * - free:   anything; holding Shift on a corner keeps them.
 * - kept:   a picture: corners keep them unless Shift is held, sides stretch it.
 * - locked: artwork: it has corner handles only, and they keep its proportions unless Shift is held. Its picture
 *           is fitted into the shape and never stretched (`artFit`), so other proportions only give the picture
 *           room to spare; scaled as a whole is how it reads best, which is why that is what a plain drag does.
 */
export type Proportions = 'free' | 'kept' | 'locked'

const PROPORTIONS: Record<ShapeKind, Proportions> = {
  box: 'free',
  roundedBox: 'free',
  diamond: 'free',
  ellipse: 'free',
  hexagon: 'free',
  parallelogram: 'free',
  cloud: 'free',
  cylinder: 'free',
  pipe: 'free',
  person: 'free',
  actor: 'free',
  note: 'free',
  text: 'free',
  zone: 'free',
  image: 'kept',
  art: 'locked',
}

export function proportionsOf(kind: ShapeKind): Proportions {
  return PROPORTIONS[kind]
}

/** The resize handles a shape of this kind has, in drawing order: all eight, or the corners alone for artwork. */
export function resizeHandlesFor(kind: ShapeKind): readonly ResizeHandle[] {
  return PROPORTIONS[kind] === 'locked' ? CORNER_HANDLES : RESIZE_HANDLES
}

/** Whether a resize of this kind keeps width : depth right now, given whether Shift is held. */
export function keepsAspect(kind: ShapeKind, shift: boolean): boolean {
  return (PROPORTIONS[kind] !== 'free') !== shift
}

export interface ResizeOptions {
  /** Smallest footprint the shape's kind allows. */
  min: { width: number; depth: number }
  /** Grid step to snap to; 0 turns snapping off. */
  grid: number
  /** Keep width : depth as it was (corner handles only). */
  keepAspect: boolean
  /**
   * The width : depth to keep, when it should not be read off the shape as it is now (see `pictureAspect`).
   * Left out, the shape's own proportions at the start of the drag are kept.
   */
  aspect?: number
  /** Grow and shrink about the centre instead of pinning the opposite side. */
  fromCentre: boolean
}

export interface ResizeResult {
  position: Vec2
  width: number
  depth: number
}

/** Hundredths are plenty for a diagram and keep saved files free of float noise. */
function tidy(value: number): number {
  return Math.round(value * 100) / 100 + 0
}

/** The step sizes are stored to (see `tidy`). */
const STORED_TO = 0.01

/**
 * The proportions (width : depth) an artwork shape keeps while it is resized: those of its picture, for as long
 * as the shape still has them. Sizes are stored rounded, so a shape's own width : depth is only nearly that of
 * its picture; going by the shape alone, the difference would be carried into the next resize and the one after,
 * and the picture would slowly lose its shape. A shape that has been stretched away from its picture (by more
 * than rounding can explain) keeps the proportions it has: nothing jumps when a corner is grabbed.
 * Undefined when there is nothing better to go by than the shape itself.
 */
export function pictureAspect(
  size: { width: number; depth: number },
  picture: { width: number; depth: number } | null,
): number | undefined {
  if (!picture || !(picture.width > 0) || !(picture.depth > 0)) return undefined
  const aspect = picture.width / picture.depth
  // Each of the two sizes may be half a stored step off; twice that is allowed for.
  return Math.abs(size.width - size.depth * aspect) <= STORED_TO * (1 + aspect) ? aspect : undefined
}

/** Where a handle sits on the layer plane for the node as given. */
export function resizeHandlePoint(node: NodeItem, handle: Pick<ResizeHandle, 'x' | 'z'>): Vec2 {
  const o = rotateLocal(node, (handle.x * node.size.width) / 2, (handle.z * node.size.depth) / 2)
  return { x: node.position.x + o.x, z: node.position.z + o.z }
}

/** Extent along one local axis that puts the dragged side under the pointer. */
function rawExtent(local: number, dir: number, size0: number, fromCentre: boolean): number {
  return fromCentre ? 2 * local * dir : local * dir + size0 / 2
}

/**
 * Snaps an extent to the grid.
 * When the local axis lines up with a world axis (rotation a multiple of 90°) the dragged side itself lands on a
 * grid line, which is what lines shapes up with their neighbours. At any other angle grid lines mean nothing to
 * the shape's sides, so the extent is rounded to a whole number of grid steps instead.
 */
function snapExtent(
  raw: number,
  dir: number,
  size0: number,
  fromCentre: boolean,
  grid: number,
  axis: Vec2,
  centre: Vec2,
): number {
  if (grid <= 0) return raw
  const alongX = Math.abs(axis.x) > 1 - 1e-6
  const alongZ = Math.abs(axis.z) > 1 - 1e-6
  if (!alongX && !alongZ) return snap(raw, grid)
  const sign = Math.sign(alongX ? axis.x : axis.z)
  const origin = alongX ? centre.x : centre.z
  const side = fromCentre ? (dir * raw) / 2 : dir * (raw - size0 / 2)
  const snapped = (snap(origin + side * sign, grid) - origin) * sign
  return fromCentre ? 2 * snapped * dir : snapped * dir + size0 / 2
}

/**
 * The footprint that results from dragging `handle` of `start` so that the handle sits at `target`
 * (a point on the layer plane; the caller adds the offset between the pointer and the handle at grab time).
 */
export function resizeNode(
  start: NodeItem,
  handle: Pick<ResizeHandle, 'x' | 'z'>,
  target: Vec2,
  opts: ResizeOptions,
): ResizeResult {
  const w0 = start.size.width
  const d0 = start.size.depth
  const local = unrotateLocal(start, target.x - start.position.x, target.z - start.position.z)
  const axisX = rotateLocal(start, 1, 0)
  const axisZ = rotateLocal(start, 0, 1)
  const snapWidth = (raw: number) =>
    snapExtent(raw, handle.x, w0, opts.fromCentre, opts.grid, axisX, start.position)
  const snapDepth = (raw: number) =>
    snapExtent(raw, handle.z, d0, opts.fromCentre, opts.grid, axisZ, start.position)

  let width = handle.x === 0 ? w0 : rawExtent(local.x, handle.x, w0, opts.fromCentre)
  let depth = handle.z === 0 ? d0 : rawExtent(local.z, handle.z, d0, opts.fromCentre)

  const corner = handle.x !== 0 && handle.z !== 0
  if (opts.keepAspect && corner && w0 > 0 && d0 > 0) {
    const aspect = opts.aspect !== undefined && opts.aspect > 0 ? opts.aspect : w0 / d0
    // The side the pointer has pulled further (relative to where it started) drives; the other follows the ratio.
    const widthDrives = width / w0 >= depth / d0
    // Worked out as a width, whichever side drives, and never so small that either side would be under its minimum.
    const pulled = widthDrives ? snapWidth(width) : snapDepth(depth) * aspect
    width = Math.max(pulled, opts.min.width, opts.min.depth * aspect)
    depth = width / aspect
  } else {
    if (handle.x !== 0) width = Math.max(opts.min.width, snapWidth(width))
    if (handle.z !== 0) depth = Math.max(opts.min.depth, snapDepth(depth))
  }

  // The centre moves half as far as the dragged side, so the opposite side stays put.
  const shiftX = opts.fromCentre ? 0 : (handle.x * (width - w0)) / 2
  const shiftZ = opts.fromCentre ? 0 : (handle.z * (depth - d0)) / 2
  const shift = rotateLocal(start, shiftX, shiftZ)
  return {
    position: { x: tidy(start.position.x + shift.x), z: tidy(start.position.z + shift.z) },
    width: tidy(width),
    depth: tidy(depth),
  }
}

/** What a resize of several shapes reads of a connector: its two ends and the bends a person placed. */
export type BendsBetween = Pick<EdgeItem, 'id' | 'source' | 'target' | 'waypoints'>

export interface ResizedTogether {
  /** How many times as large the shapes are now: the factor that was asked for, or the one it stopped at. */
  factor: number
  /** Every shape that was handed, in that order: where its footprint is now. */
  shapes: (ResizeResult & { id: ID })[]
  /** The connectors with bends that join two of the shapes (or one to itself), their bends moved along. */
  bends: { id: ID; waypoints: Vec2[] }[]
}

function isFinitePoint(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.z)
}

/**
 * The shape a resize of several starts from. Artwork that has the proportions of its picture is held to them and
 * not to its own rounded size, as under its own corners (see `pictureAspect`); stretched artwork, and artwork
 * whose picture is not loaded, goes by the size it has.
 */
function asPressed(shape: NodeItem): NodeItem {
  const aspect = pictureAspect(shape.size, shape.kind === 'art' ? artworkFor(shape) : null)
  return aspect === undefined ? shape : { ...shape, size: { ...shape.size, depth: shape.size.width / aspect } }
}

/** The largest factor at which a coordinate that moves away from `fixed` is still one a file holds. */
function reach(coordinate: number, fixed: number): number {
  const away = coordinate - fixed
  return away === 0 ? Infinity : ((away > 0 ? WORLD : -WORLD) - fixed) / away
}

/**
 * The factor a resize of several shapes is held to. All of them stop together: shrinking, where the first reaches
 * the least size of its kind; growing, where the first footprint, place or moved bend reaches what a file holds.
 * A shape that already stands outside those bounds stops the rest and makes nothing jump: a factor of 1 is always
 * allowed. A factor of nought or under is held at the least, so the shapes never flip.
 */
function heldFactor(factor: number, shapes: readonly NodeItem[], movedBends: readonly Vec2[], fixed: Vec2): number {
  let least = 0
  let most = Infinity
  for (const { kind, size } of shapes) {
    const min = KINDS[kind].minSize
    least = Math.max(least, min.width / size.width, min.depth / size.depth)
    most = Math.min(most, EXTENT / size.width, EXTENT / size.depth)
  }
  for (const p of [...shapes.map((shape) => shape.position), ...movedBends]) most = Math.min(most, reach(p.x, fixed.x), reach(p.z, fixed.z))
  return Math.min(Math.max(factor, Math.min(least, 1)), Math.max(most, 1))
}

/**
 * Several shapes of one layer plane, made `factor` times as large from a corner of the upright box around their
 * footprints: the corner across from `corner` stays where it is (with `fromCentre`, the middle of the box does),
 * every place moves away from it by the factor and every footprint grows by it, so the box after is the box
 * before, scaled, and a turned shape keeps its angle. The bends of the connectors between two of the shapes move
 * as a place does; every other connector is left out. Heights, lifts, rotations and text are not touched.
 * The factor is held where the first shape would be too small or too large (see `heldFactor`), and artwork keeps
 * the proportions of its picture (see `asPressed`).
 *
 * Reckoned from the shapes as handed, which stay as they were. Nothing snaps to a grid. Null where there is
 * nothing to resize: no shape, a box with no width or depth, a footprint that is not above nought, a handle that
 * is no corner, or a number that is not finite, handed or answered.
 */
export function resizeTogether(
  shapes: readonly NodeItem[],
  corner: Pick<ResizeHandle, 'x' | 'z'>,
  factor: number,
  bends: Iterable<BendsBetween>,
  fromCentre = false,
): ResizedTogether | null {
  if (!Number.isFinite(factor) || corner.x === 0 || corner.z === 0) return null
  if (!shapes.every((shape) => shape.size.width > 0 && shape.size.depth > 0)) return null
  const pressed = shapes.map(asPressed)
  const box = footprintUnion(pressed)
  if (!box || !(box.maxX > box.minX) || !(box.maxZ > box.minZ)) return null

  const fixed = fromCentre
    ? { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 }
    : { x: corner.x > 0 ? box.minX : box.maxX, z: corner.z > 0 ? box.minZ : box.maxZ }
  const ids = new Set(shapes.map((shape) => shape.id))
  const between: ResizedTogether['bends'] = []
  for (const { id, source, target, waypoints } of bends) {
    if (waypoints?.length && ids.has(source.nodeId) && ids.has(target.nodeId)) between.push({ id, waypoints })
  }

  const held = heldFactor(factor, pressed, between.flatMap((edge) => edge.waypoints), fixed)
  const moved = (p: Vec2): Vec2 => ({ x: tidy(fixed.x + (p.x - fixed.x) * held), z: tidy(fixed.z + (p.z - fixed.z) * held) })
  const resized: ResizedTogether = {
    factor: held,
    shapes: pressed.map((shape) => ({
      id: shape.id,
      position: moved(shape.position),
      width: tidy(shape.size.width * held),
      depth: tidy(shape.size.depth * held),
    })),
    bends: between.map(({ id, waypoints }) => ({ id, waypoints: waypoints.map(moved) })),
  }

  const finite =
    resized.shapes.every((shape) => isFinitePoint(shape.position) && Number.isFinite(shape.width) && Number.isFinite(shape.depth)) &&
    resized.bends.every((edge) => edge.waypoints.every(isFinitePoint))
  return finite ? resized : null
}
