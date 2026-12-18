import { IS_MAC } from '../../commands/registry'
import { footprintCorners, nodeBaseY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec2, Vec3 } from '../../model/types'
import { pointerRay, screenToPlane, worldToScreen } from '../bridge'
import { PLANE_BLIND_SINE } from '../handles/metrics'
import { nameOnStage } from '../nodes/labelLayout'
import { DRAG_THRESHOLD as CAMERA_DRAG_THRESHOLD } from '../stage/constants'
import { standingHeight } from './footprint'
import { convexHull } from './marquee'
import type { ScreenPoint } from './marquee'
import type { Ray3 } from './pick'

/** Small helpers shared by the gestures: reading pointer events, and converting between screen and layer planes. */

export interface Mods {
  shift: boolean
  alt: boolean
  /** Cmd on macOS, Ctrl elsewhere. */
  mod: boolean
}

/** A pointer position with the modifier keys held at that moment. */
export interface PointerSample {
  clientX: number
  clientY: number
  mods: Mods
}

/** The press that starts a gesture. */
export interface PressInfo extends PointerSample {
  pointerId: number
  pointerType: string
}

type ModifierState = Pick<MouseEvent, 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey'>
type PointerLike = ModifierState & Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType'>

export function modsOf(e: ModifierState): Mods {
  return { shift: e.shiftKey, alt: e.altKey, mod: IS_MAC ? e.metaKey : e.ctrlKey }
}

export function sampleOf(e: ModifierState & Pick<MouseEvent, 'clientX' | 'clientY'>): PointerSample {
  return { clientX: e.clientX, clientY: e.clientY, mods: modsOf(e) }
}

export function pressOf(e: PointerLike): PressInfo {
  return { ...sampleOf(e), pointerId: e.pointerId, pointerType: e.pointerType }
}

/**
 * True for the press that selects and drags: the left mouse button, the first finger or a pen tip.
 * Ctrl-click on macOS is a right-click (it opens the context menu), so it does not count; neither does a
 * second finger, which turns the touch into a pinch.
 */
export function isPrimaryPress(e: Pick<PointerEvent, 'button' | 'ctrlKey' | 'isPrimary'>): boolean {
  return e.button === 0 && e.isPrimary !== false && !(IS_MAC && e.ctrlKey)
}

/**
 * How far, in pixels, a press may wander and still be a click. Fingers are far less steady than a mouse.
 *
 * A finger's allowance is the camera's own (scene/stage/constants.ts): while a finger rests on a shape the
 * camera keeps hearing of it (it may be the first finger of a pinch) and holds still for exactly that long,
 * so the shape starts to follow the finger no later than the view would have.
 */
export function dragThreshold(pointerType: string): number {
  return pointerType === 'touch' ? CAMERA_DRAG_THRESHOLD.touch : pointerType === 'pen' ? 4 : 3
}

/** Where a pointer is on the screen. */
type ScreenSpot = Pick<PointerSample, 'clientX' | 'clientY'>

export function travelled(from: ScreenSpot, to: ScreenSpot): number {
  return Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY)
}

/**
 * Whether the pointer of a hold is where it pressed: within `slop`, the distance in pixels under which a press
 * is no drag yet (`dragThreshold` for a press on a shape; a handle has its own). One rule for the beginning and
 * the end of a hold: a press that has not left the slop is a click, and a drag of shapes that left it and came
 * back has moved nothing and asks no snap, so what is brought back to where it was picked up stands where it stood.
 */
export function backAtPress(press: ScreenSpot, now: ScreenSpot, slop: number): boolean {
  return travelled(press, now) < slop
}

/**
 * Below this slope (the sine of the angle between the sight line and the plane) the pointer ray nearly skims
 * the plane and a pixel of movement becomes a huge distance: ten times and more. It is the angle at which the
 * handles that work on a layer plane step aside too, so the two modules give up on a plane together.
 */
const MIN_RAY_SLOPE = PLANE_BLIND_SINE

/**
 * Where a pointer position meets the horizontal plane y = planeY, or null when it does not meet it in any
 * usable way (scene not ready, plane behind the camera, or seen so edge-on that the answer would fly away).
 */
export function planePoint(clientX: number, clientY: number, planeY: number): Vec3 | null {
  const ray = pointerRay(clientX, clientY)
  if (!ray || Math.abs(ray.direction.y) < MIN_RAY_SLOPE) return null
  return screenToPlane(clientX, clientY, planeY)
}

/**
 * Sine of the angle between a pointer's sight line and a horizontal plane (0 = along the plane, 1 = straight
 * down on it), or null when the scene is not ready.
 */
export function sightSine(clientX: number, clientY: number): number | null {
  const ray = pointerRay(clientX, clientY)
  return ray ? Math.abs(ray.direction.y) : null
}

/**
 * Why a pointer position has no usable point on the plane y = planeY: the plane is seen edge-on there, or the
 * sight line never meets it (the pointer is above its horizon). Null when there is a point, or no scene.
 */
export function planeMiss(clientX: number, clientY: number, planeY: number): 'edge-on' | 'beyond' | null {
  const sine = sightSine(clientX, clientY)
  if (sine === null) return null
  if (sine < MIN_RAY_SLOPE) return 'edge-on'
  return screenToPlane(clientX, clientY, planeY) ? null : 'beyond'
}

/** The pointer ray as plain data for the picking maths, or null when the scene is not ready. */
export function rayAt(clientX: number, clientY: number): Ray3 | null {
  const ray = pointerRay(clientX, clientY)
  if (!ray) return null
  return {
    origin: { x: ray.origin.x, y: ray.origin.y, z: ray.origin.z },
    direction: { x: ray.direction.x, y: ray.direction.y, z: ray.direction.z },
  }
}

/**
 * Outline, in client pixels, of a shape's bounding volume as seen on screen: its footprint rectangle, as tall
 * as the shape stands (artwork rises above the height it is given).
 * Null when any part of it is behind the camera (it cannot be meaningfully outlined then).
 */
export function screenHull(doc: ArchDocument, node: NodeItem): ScreenPoint[] | null {
  const base = nodeBaseY(doc, node)
  const top = base + Math.max(standingHeight(node), 0)
  const points: ScreenPoint[] = []
  for (const corner of footprintCorners(node)) {
    for (const y of top > base ? [base, top] : [base]) {
      const p = worldToScreen({ x: corner.x, y, z: corner.z })
      if (!p || p.behind) return null
      points.push({ x: p.x, y: p.y })
    }
  }
  return convexHull(points)
}

/**
 * Outline, in client pixels, of the name written under a shape, as it lies on the sheet. Null when the shape
 * has no name there, or any part of it is behind the camera.
 */
export function nameHull(doc: ArchDocument, node: NodeItem): ScreenPoint[] | null {
  const name = nameOnStage(node)
  if (!name) return null
  const y = nodeBaseY(doc, node)
  const points: ScreenPoint[] = []
  for (const corner of name.corners) {
    const p = worldToScreen({ x: corner.x, y, z: corner.z })
    if (!p || p.behind) return null
    points.push({ x: p.x, y: p.y })
  }
  return convexHull(points)
}

/**
 * How many world units, along X and along Z, one screen pixel covers at a point: turns a pixel tolerance into
 * a distance on a layer plane at the current zoom and camera angle.
 */
export function unitsPerPixelAt(at: Vec3): Vec2 | null {
  const probe = 10
  const a = worldToScreen(at)
  const bx = worldToScreen({ x: at.x + probe, y: at.y, z: at.z })
  const bz = worldToScreen({ x: at.x, y: at.y, z: at.z + probe })
  if (!a || !bx || !bz) return null
  const px = Math.hypot(bx.x - a.x, bx.y - a.y) / probe
  const pz = Math.hypot(bz.x - a.x, bz.y - a.y) / probe
  // An axis seen end-on covers almost no pixels: that is reported as infinitely many units per pixel, and it is
  // up to the caller to cap whatever it derives from it.
  return { x: px > 1e-4 ? 1 / px : Infinity, z: pz > 1e-4 ? 1 / pz : Infinity }
}
