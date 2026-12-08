import * as THREE from 'three'
import type { CameraPose, Projection } from '../../model/types'
import { ANGLE_EPSILON, FLAT_TAN, FULL_TAN, MAX_POLAR, MAX_SCALE, MIN_SCALE } from './constants'

/**
 * Pure view maths for the camera rig: no React, no DOM, no camera objects.
 *
 * The rig thinks in `View`s (what a person navigates by: where they look, from which angle, how big things are)
 * and only converts to camera positions at the last moment. That keeps 2D ↔ 3D and perspective ↔ orthographic
 * changes continuous: the same view can be drawn by either camera.
 */

export interface View {
  /** The point the camera looks at and orbits around. */
  target: THREE.Vector3
  /** Angle around the vertical axis. 0 = camera on the +Z (south) side looking north; positive moves it toward +X. */
  azimuth: number
  /** Angle from straight above. 0 = looking straight down, 90° = level with the target. */
  polar: number
  /** Screen pixels per world unit at the target. */
  scale: number
  /** How much lens the picture has: 0 = parallel projection, 1 = the full 3D lens. */
  perspective: number
  /** 1 = the flat 2D look (no sheets, endless grid, no shadows), 0 = the 3D look. In between while switching. */
  flat: number
}

export interface Viewport {
  width: number
  height: number
}

export interface Basis {
  /** Screen right, in world space. */
  right: THREE.Vector3
  /** Screen up, in world space. */
  up: THREE.Vector3
  /** Into the screen, in world space. */
  forward: THREE.Vector3
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function clampScale(scale: number): number {
  return Number.isFinite(scale) ? clamp(scale, MIN_SCALE, MAX_SCALE) : 1
}

export function cloneView(view: View): View {
  return { ...view, target: view.target.clone() }
}

/** tan(fov / 2) of the lens for a perspective amount: linear in the tangent, so the picture changes evenly. */
export function tanHalfFov(perspective: number): number {
  return FLAT_TAN + (FULL_TAN - FLAT_TAN) * clamp(perspective, 0, 1)
}

/** Inverse of `tanHalfFov`. */
export function perspectiveForTan(tanHalf: number): number {
  return clamp((tanHalf - FLAT_TAN) / (FULL_TAN - FLAT_TAN), 0, 1)
}

/** Camera distance at which one world unit at the target covers `scale` pixels. */
export function distanceForScale(scale: number, viewportHeight: number, tanHalf: number): number {
  return viewportHeight / (2 * scale * tanHalf)
}

export function scaleForDistance(distance: number, viewportHeight: number, tanHalf: number): number {
  return viewportHeight / (2 * distance * tanHalf)
}

/** Unit vector from the target toward the camera. */
export function orbitOffset(azimuth: number, polar: number, out = new THREE.Vector3()): THREE.Vector3 {
  const s = Math.sin(polar)
  return out.set(s * Math.sin(azimuth), Math.cos(polar), s * Math.cos(azimuth))
}

/**
 * Screen axes of a camera at this orientation. Defined at polar = 0 too (by continuity), which is what makes the
 * straight-down view read as "north up, east right" at azimuth 0.
 */
export function viewBasis(azimuth: number, polar: number): Basis {
  const sa = Math.sin(azimuth)
  const ca = Math.cos(azimuth)
  const sp = Math.sin(polar)
  const cp = Math.cos(polar)
  return {
    right: new THREE.Vector3(ca, 0, -sa),
    up: new THREE.Vector3(-sa * cp, sp, -ca * cp),
    forward: new THREE.Vector3(-sp * sa, -cp, -sp * ca),
  }
}

/** Wraps an angle into (−π, π]. */
export function wrapAngle(angle: number): number {
  const turn = Math.PI * 2
  const a = ((angle % turn) + turn) % turn
  return a > Math.PI ? a - turn : a
}

/** `to`, shifted by whole turns so that it is within half a turn of `from`: the short way round. */
export function nearestTurn(from: number, to: number): number {
  return from + wrapAngle(to - from)
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

export function easeOut(t: number): number {
  return 1 - (1 - t) ** 3
}

/** Blends two views. Scale is blended geometrically so a zoom feels even from start to end. */
export function mixViews(a: View, b: View, t: number): View {
  const lerp = (x: number, y: number) => x + (y - x) * t
  return {
    target: a.target.clone().lerp(b.target, t),
    azimuth: lerp(a.azimuth, b.azimuth),
    polar: lerp(a.polar, b.polar),
    scale: Math.exp(lerp(Math.log(a.scale), Math.log(b.scale))),
    perspective: lerp(a.perspective, b.perspective),
    flat: lerp(a.flat, b.flat),
  }
}

/** True when the view is the straight-down, north-up one the 2D mode shows. */
export function isTopDown(azimuth: number, polar: number): boolean {
  return polar < ANGLE_EPSILON * 10 && Math.abs(wrapAngle(azimuth)) < ANGLE_EPSILON * 10
}

/* ------------------------------------------------------------------ poses */

/**
 * A view as a serialisable pose. The position is always given for the full 3D lens, so a pose taken half way
 * through a projection change still describes the picture the user will end up with.
 */
export function viewToPose(view: View, projection: Projection, viewportHeight: number): CameraPose {
  const polar = view.polar < ANGLE_EPSILON ? 0 : view.polar
  const wrapped = wrapAngle(view.azimuth)
  const azimuth = polar === 0 && Math.abs(wrapped) < ANGLE_EPSILON ? 0 : wrapped
  const distance = distanceForScale(view.scale, Math.max(viewportHeight, 1), FULL_TAN)
  const position = orbitOffset(azimuth, polar).multiplyScalar(distance).add(view.target)
  return {
    position: [position.x, position.y, position.z],
    target: [view.target.x, view.target.y, view.target.z],
    projection,
    zoom: projection === 'orthographic' ? view.scale : 1,
  }
}

export interface PoseView {
  target: THREE.Vector3
  azimuth: number
  polar: number
  scale: number
}

/** Reads a pose back into view terms. Tolerates poses from old files: non-finite numbers fall back to sane values. */
export function poseToView(pose: CameraPose, viewportHeight: number): PoseView {
  const finite = (triple: readonly number[]) => triple.length === 3 && triple.every((n) => Number.isFinite(n))
  const target = finite(pose.target) ? new THREE.Vector3(...pose.target) : new THREE.Vector3()
  const offset = finite(pose.position) ? new THREE.Vector3(...pose.position).sub(target) : new THREE.Vector3(0, 1, 0)
  const distance = Math.max(offset.length(), 1e-6)
  const polar = Math.min(Math.acos(clamp(offset.y / distance, -1, 1)), MAX_POLAR)
  // Straight above the target there is no heading to read: north-up is the convention.
  const azimuth = Math.hypot(offset.x, offset.z) < distance * 1e-6 ? 0 : Math.atan2(offset.x, offset.z)
  const scale =
    pose.projection === 'orthographic' && pose.zoom > 0
      ? pose.zoom
      : scaleForDistance(distance, Math.max(viewportHeight, 1), FULL_TAN)
  return { target, azimuth, polar, scale: clampScale(scale) }
}

/* ---------------------------------------------------------------- framing */

export interface Framing {
  target: THREE.Vector3
  scale: number
}

/** A part of the viewport: a rectangle in pixels from its top left-hand corner, y down. */
export interface StagePart {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The rectangle a framing goes into when it is not the whole viewport: its size, how tall the room is that the
 * padding is a share of, and where its middle is from the middle of the viewport (pixels: `dx` to the right,
 * `dy` up).
 */
export interface PartFrame {
  width: number
  height: number
  tall: number
  dx: number
  dy: number
}

/**
 * The rectangle a framing goes into, given the part of the viewport that is free (what floats over the stage
 * has taken the rest: `freePart`) and the reserve kept at the top and at the bottom. Null when that is the
 * viewport with its reserve and no more: the framing is then, to the number, the one made without a free part.
 *
 * The reserve and what the free part leaves out at the top or at the bottom are not added: whichever is more
 * counts. The padding is a share of the viewport less only what the free part takes beyond the reserve, as it
 * is a share of the whole viewport where nothing is taken.
 */
export function partFrame(viewport: Viewport, free: StagePart | null | undefined, reserve = 0): PartFrame | null {
  if (!free) return null
  const taken = fitInsets(viewport, free, reserve)
  const { kept, left, right, above, below } = taken
  if (left === 0 && right === 0 && above === kept && below === kept) return null
  const { width, height } = roomWithin(viewport, taken)
  return {
    width,
    height,
    tall: height + 2 * kept,
    dx: left + width / 2 - viewport.width / 2,
    dy: viewport.height / 2 - (above + height / 2),
  }
}

/** What a framing leaves out of a viewport on each side, in pixels, and how much of the reserve it keeps (`kept`). */
interface FitInsets {
  kept: number
  left: number
  right: number
  above: number
  below: number
}

/**
 * What a framing leaves out of a viewport: on each side what the free part leaves out, and at the top and at
 * the foot the reserve where that is more (the two are not added). A reserve never takes more than a quarter of
 * the height at either end: on a very short stage the content matters more than the bars.
 */
function fitInsets(viewport: Viewport, free: StagePart | null | undefined, reserve: number): FitInsets {
  const kept = clamp(reserve, 0, viewport.height / 4)
  if (!free) return { kept, left: 0, right: 0, above: kept, below: kept }
  const left = clamp(free.x, 0, viewport.width)
  const top = clamp(free.y, 0, viewport.height)
  const right = clamp(viewport.width - free.x - free.width, 0, viewport.width - left)
  const bottom = clamp(viewport.height - free.y - free.height, 0, viewport.height - top)
  return { kept, left, right, above: Math.max(kept, top), below: Math.max(kept, bottom) }
}

function roomWithin(viewport: Viewport, taken: FitInsets): StagePart {
  return {
    x: taken.left,
    y: taken.above,
    width: Math.max(viewport.width - taken.left - taken.right, 1),
    height: Math.max(viewport.height - taken.above - taken.below, 1),
  }
}

/**
 * The rectangle of the viewport that a framing may fill, in pixels from its top left-hand corner: the free
 * part (null: the whole viewport), less the reserve kept at the top and at the foot. The rectangle `partFrame`
 * frames into, and the room in which shapes are kept in view (rig/keep.ts).
 */
export function fitRoom(viewport: Viewport, free: StagePart | null | undefined, reserve = 0): StagePart {
  return roomWithin(viewport, fitInsets(viewport, free, reserve))
}

/**
 * Where the target of a framing has to be at another scale for the picture to stay about the same point of the
 * viewport: the point `dx` pixels to the right of its middle and `dy` above it (the middle of a `PartFrame`).
 * A framing about the middle of the viewport keeps its target at any scale; one about another point does not.
 */
export function targetAtScale(framing: Framing, scale: number, azimuth: number, polar: number, dx: number, dy: number): THREE.Vector3 {
  const { right, up } = viewBasis(azimuth, polar)
  const by = 1 / framing.scale - 1 / scale
  return framing.target.clone().addScaledVector(right, dx * by).addScaledVector(up, dy * by)
}

/**
 * The target and scale that fit a set of points into the viewport when seen from the given angle, leaving
 * `padding` (a fraction of the content's size) free on every side, and at least `reserve` pixels free at the
 * top and at the bottom (where bars float over the stage).
 *
 * `tanHalf` = null frames for a parallel projection; otherwise for a lens with that tan(fov / 2), where things
 * nearer the camera look bigger, so the camera has to back off until the nearest corner fits and the target is
 * nudged until the picture is centred.
 *
 * `free`: the part of the viewport that nothing floats over (`freePart`). The points are then fitted into that
 * part and centred in it: the scale from its size, the target so that the middle of the picture is its middle.
 * Left out, or the whole viewport: the framing is the one about the middle of the viewport, to the number.
 */
export function frameCorners(
  corners: readonly THREE.Vector3[],
  azimuth: number,
  polar: number,
  viewport: Viewport,
  padding: number,
  tanHalf: number | null,
  reserve = 0,
  free: StagePart | null = null,
): Framing {
  const into = partFrame(viewport, free, reserve)
  if (into) return frameIntoPart(corners, azimuth, polar, viewport, padding, tanHalf, into)
  const { right, up, forward } = viewBasis(azimuth, polar)
  const fromAxes = (x: number, y: number, z: number) =>
    new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(forward, z)
  // How much bigger than the content the frame has to be, across and down. A reserve never takes more than
  // half the height: on a very short stage the content matters more than the bars.
  const growX = 1 + 2 * Math.max(0, padding)
  const kept = clamp(reserve, 0, viewport.height / 4)
  const growY = Math.max(growX, viewport.height / Math.max(viewport.height - 2 * kept, 1))

  const points = corners.map((c) => ({ x: c.dot(right), y: c.dot(up), z: c.dot(forward) }))
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  if (points.length === 0) return { target: new THREE.Vector3(), scale: 1 }
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const midZ = (minZ + maxZ) / 2

  if (tanHalf === null) {
    const width = Math.max(maxX - minX, 1e-6) * growX
    const height = Math.max(maxY - minY, 1e-6) * growY
    return { target: fromAxes(midX, midY, midZ), scale: Math.min(viewport.width / width, viewport.height / height) }
  }

  const tanV = tanHalf / growY
  const tanH = (tanHalf * viewport.width) / Math.max(viewport.height, 1) / growX
  const { tx, ty, distance } = lensFit(points, midX, midY, midZ, tanH, tanV)
  return { target: fromAxes(tx, ty, midZ), scale: scaleForDistance(distance, viewport.height, tanHalf) }
}

/** A point in the axes of a view: across, up and along the line of sight. */
interface AxisPoint {
  x: number
  y: number
  z: number
}

/**
 * Where a lens has to look, and from how far, to hold a set of points in a frame whose half-angles have the
 * tangents `tanH` and `tanV`: the target (across and up, at the depth `midZ`) and the camera's distance from
 * it. The camera backs off until the nearest corner fits, and the target is nudged until the picture is centred.
 */
function lensFit(points: readonly AxisPoint[], midX: number, midY: number, midZ: number, tanH: number, tanV: number): { tx: number; ty: number; distance: number } {
  // Smallest camera distance from a target at (tx, ty, midZ) that keeps every corner inside the padded frame.
  const distanceFor = (tx: number, ty: number) => {
    let distance = 1e-3
    for (const p of points) {
      distance = Math.max(distance, Math.max(Math.abs(p.x - tx) / tanH, Math.abs(p.y - ty) / tanV) - (p.z - midZ))
    }
    return distance
  }
  let tx = midX
  let ty = midY
  let distance = distanceFor(tx, ty)
  for (let i = 0; i < 8; i++) {
    // Where the corners land on screen, in padded half-frames; then slide the target to centre that outline.
    let loU = Infinity
    let hiU = -Infinity
    let loV = Infinity
    let hiV = -Infinity
    for (const p of points) {
      const depth = Math.max(distance + (p.z - midZ), 1e-6)
      const u = (p.x - tx) / (depth * tanH)
      const v = (p.y - ty) / (depth * tanV)
      loU = Math.min(loU, u)
      hiU = Math.max(hiU, u)
      loV = Math.min(loV, v)
      hiV = Math.max(hiV, v)
    }
    const offU = (loU + hiU) / 2
    const offV = (loV + hiV) / 2
    if (Math.abs(offU) < 1e-4 && Math.abs(offV) < 1e-4) break
    tx += offU * distance * tanH
    ty += offV * distance * tanV
    distance = distanceFor(tx, ty)
  }
  return { tx, ty, distance }
}

/**
 * `frameCorners` into a part of the viewport: the points are fitted into the part and centred in it.
 *
 * Without a lens that is the scale the part's size allows, and a target moved off the middle of the points by
 * as far as the part's middle is from the viewport's. With a lens the picture's middle lies on a line of sight
 * that is not the camera's own. Seen along that line the problem is the centred one: the points are sheared
 * along the line of sight by its slope, fitted as ever, and the target is sheared back.
 */
function frameIntoPart(
  corners: readonly THREE.Vector3[],
  azimuth: number,
  polar: number,
  viewport: Viewport,
  padding: number,
  tanHalf: number | null,
  into: PartFrame,
): Framing {
  if (corners.length === 0) return { target: new THREE.Vector3(), scale: 1 }
  const { right, up, forward } = viewBasis(azimuth, polar)
  const fromAxes = (x: number, y: number, z: number) =>
    new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(forward, z)
  // The room the content has in the part, across and down, in pixels. Down, the padding and the reserve are not added.
  const growX = 1 + 2 * Math.max(0, padding)
  const roomX = into.width / growX
  const roomY = Math.min(into.tall / growX, into.height)

  let points: AxisPoint[] = corners.map((c) => ({ x: c.dot(right), y: c.dot(up), z: c.dot(forward) }))
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of points) {
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  const midZ = (minZ + maxZ) / 2
  // The slope of the line of sight through the part's middle, across and up: none without a lens.
  const perPixel = tanHalf === null ? 0 : (2 * tanHalf) / Math.max(viewport.height, 1)
  const slopeX = into.dx * perPixel
  const slopeY = into.dy * perPixel
  if (tanHalf !== null) points = points.map((p) => ({ x: p.x - slopeX * (p.z - midZ), y: p.y - slopeY * (p.z - midZ), z: p.z }))
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2

  if (tanHalf === null) {
    const scale = Math.min(roomX / Math.max(maxX - minX, 1e-6), roomY / Math.max(maxY - minY, 1e-6))
    return { target: fromAxes(midX - into.dx / scale, midY - into.dy / scale, midZ), scale }
  }
  const { tx, ty, distance } = lensFit(points, midX, midY, midZ, (roomX / 2) * perPixel, (roomY / 2) * perPixel)
  return { target: fromAxes(tx - slopeX * distance, ty - slopeY * distance, midZ), scale: scaleForDistance(distance, viewport.height, tanHalf) }
}

/** The parts of a view that say where things land on screen. */
export type Placement = Pick<View, 'target' | 'azimuth' | 'polar' | 'scale'>

/** How far past the edge of the frame a point may land and still count as in it, in pixels. */
const FRAME_SLACK = 0.5

/**
 * Whether every one of a set of points is in the picture a view draws: inside the viewport, less `reserve`
 * pixels along its bottom edge (where bars float over the stage). `tanHalf` = null for a parallel projection,
 * otherwise the tan(fov / 2) of the lens. A point behind a lens is not in the picture.
 *
 * `free`: the part of the viewport that nothing floats over (`freePart`). A point under a card is on the stage
 * and cannot be seen: with a free part given, the points have to be inside it as well.
 */
export function viewHolds(
  points: readonly THREE.Vector3[],
  view: Placement,
  viewport: Viewport,
  tanHalf: number | null,
  reserve = 0,
  free: StagePart | null = null,
): boolean {
  const { right, up, forward } = viewBasis(view.azimuth, view.polar)
  const halfWidth = viewport.width / 2
  const halfHeight = viewport.height / 2
  // The free part's edges, in pixels from the middle of the viewport (y up); the viewport's own with none given.
  const leftEdge = free ? free.x - halfWidth : -halfWidth
  const rightEdge = free ? free.x + free.width - halfWidth : halfWidth
  const topEdge = free ? halfHeight - free.y : halfHeight
  const bottomEdge = free ? Math.max(reserve - halfHeight, halfHeight - free.y - free.height) : reserve - halfHeight
  const distance = tanHalf === null ? 0 : distanceForScale(view.scale, Math.max(viewport.height, 1), tanHalf)
  const from = new THREE.Vector3()
  for (const point of points) {
    from.subVectors(point, view.target)
    // Pixels per world unit where the point is: the same everywhere without a lens, less the further off with one.
    let pixels = view.scale
    if (tanHalf !== null) {
      const depth = distance + from.dot(forward)
      if (depth <= 1e-6) return false
      pixels = halfHeight / (depth * tanHalf)
    }
    const x = from.dot(right) * pixels
    const y = from.dot(up) * pixels
    if (x < leftEdge - FRAME_SLACK || x > rightEdge + FRAME_SLACK || y > topEdge + FRAME_SLACK || y < bottomEdge - FRAME_SLACK) return false
  }
  return true
}

/** Where a view draws a point, in pixels from the top left-hand corner of the viewport, and how many pixels a world unit covers there. */
export interface ScreenPoint {
  x: number
  y: number
  pixels: number
}

/**
 * How a view draws points: a function from a world point to where it lands on screen, or to null for a point
 * behind a lens. `tanHalf` = null for a parallel projection, otherwise the tan(fov / 2) of the lens.
 */
export function viewProjector(view: Placement, viewport: Viewport, tanHalf: number | null): (point: THREE.Vector3) => ScreenPoint | null {
  const { right, up, forward } = viewBasis(view.azimuth, view.polar)
  const halfWidth = viewport.width / 2
  const halfHeight = viewport.height / 2
  const distance = tanHalf === null ? 0 : distanceForScale(view.scale, Math.max(viewport.height, 1), tanHalf)
  const from = new THREE.Vector3()
  return (point) => {
    from.subVectors(point, view.target)
    let pixels = view.scale
    if (tanHalf !== null) {
      const depth = distance + from.dot(forward)
      if (depth <= 1e-6) return null
      pixels = halfHeight / (depth * tanHalf)
    }
    return { x: halfWidth + from.dot(right) * pixels, y: halfHeight - from.dot(up) * pixels, pixels }
  }
}

/**
 * The scale for `framing` that brings the camera no closer than the view `from` has it: the fitted scale, or
 * less. Without a lens that is the smaller of the two scales. With one, the point looked at may lie at another
 * depth, so it is the eye that is compared: it stays at least as far back along the line of sight as it is.
 */
export function scaleNoCloser(framing: Framing, from: Placement, viewportHeight: number, tanHalf: number | null): number {
  if (tanHalf === null) return Math.min(framing.scale, from.scale)
  const height = Math.max(viewportHeight, 1)
  const { forward } = viewBasis(from.azimuth, from.polar)
  const fitted = distanceForScale(framing.scale, height, tanHalf)
  const ahead = framing.target.clone().sub(from.target).dot(forward)
  return scaleForDistance(Math.max(fitted, distanceForScale(from.scale, height, tanHalf) + ahead, 1e-3), height, tanHalf)
}

/** Nearest and farthest of a set of points along the camera's line of sight, measured from the eye. */
export function depthRange(
  corners: readonly THREE.Vector3[],
  eye: THREE.Vector3,
  forward: THREE.Vector3,
): { min: number; max: number } {
  const base = eye.dot(forward)
  let min = Infinity
  let max = -Infinity
  for (const c of corners) {
    const d = c.dot(forward) - base
    if (d < min) min = d
    if (d > max) max = d
  }
  return { min, max }
}

/* ---------------------------------------------------------------- zooming */

/**
 * Parallel projection: the new target after zooming by `factor` so that the point under the pointer stays put.
 * `offsetX` / `offsetY` are the pointer's distance from the middle of the view in pixels (y up).
 */
export function zoomParallel(
  target: THREE.Vector3,
  basis: Basis,
  scale: number,
  factor: number,
  offsetX: number,
  offsetY: number,
): THREE.Vector3 {
  const k = 1 / scale - 1 / (scale * factor)
  return target.clone().addScaledVector(basis.right, offsetX * k).addScaledVector(basis.up, offsetY * k)
}

/**
 * Lens: the new target after moving the camera toward `anchor` so that everything `factor` times closer.
 * The eye moves along the line through the anchor, so whatever is under the pointer stays under it.
 */
export function zoomTowards(target: THREE.Vector3, anchor: THREE.Vector3, factor: number): THREE.Vector3 {
  return target.clone().sub(anchor).divideScalar(factor).add(anchor)
}

/** Distance along a ray to the horizontal plane at `y`, or null when the ray never reaches it. */
export function rayToHeight(origin: THREE.Vector3, direction: THREE.Vector3, y: number): number | null {
  if (Math.abs(direction.y) < 1e-9) return null
  const t = (y - origin.y) / direction.y
  return t > 0 ? t : null
}
