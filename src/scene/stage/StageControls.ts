import { CameraControlsImpl } from '@react-three/drei'
import { DRAG_SMOOTH, FULL_TAN, MAX_POLAR, MAX_SCALE, MIN_SCALE } from './constants'
import { distanceForScale } from './math'

/**
 * The camera-controls instance the rig drives. A subclass only to reach two pieces of state the library keeps
 * protected: how many pointers are down, and the bookkeeping of its own zoom-to-pointer.
 */
export class StageControls extends CameraControlsImpl {
  /** Pointers currently pressed on the stage (all mouse buttons count as one). */
  get pointerCount(): number {
    return this._activePointers.length
  }

  /**
   * Places the camera at a distance from the target, at once and without limits. Use this, never the `distance`
   * setter.
   *
   * While the library eases a touch pinch toward the fingers it keeps a tally of the distance it still has to
   * compensate for. A jump made behind its back is taken for part of that pinch: the target is dragged toward
   * where the fingers were, and the tally never returns to zero, so every later move is bent the same way.
   */
  setDistance(distance: number): void {
    this._changedDolly = 0
    this.distance = distance
  }
}

export type DragKind = 'orbit' | 'pan'

const A = CameraControlsImpl.ACTION
const ORBIT_ACTIONS = A.ROTATE | A.TOUCH_ROTATE | A.TOUCH_DOLLY_ROTATE | A.TOUCH_ZOOM_ROTATE
const PAN_ACTIONS =
  A.TRUCK |
  A.SCREEN_PAN |
  A.TOUCH_TRUCK |
  A.TOUCH_SCREEN_PAN |
  A.TOUCH_DOLLY_TRUCK |
  A.TOUCH_ZOOM_TRUCK |
  A.TOUCH_DOLLY_SCREEN_PAN |
  A.TOUCH_ZOOM_SCREEN_PAN

/** What a camera-controls action means to the user, or null when the press does nothing to the camera. */
export function dragKind(action: number): DragKind | null {
  if (action & ORBIT_ACTIONS) return 'orbit'
  if (action & PAN_ACTIONS) return 'pan'
  return null
}

/** What a drag of each mouse button does to the view; null where the button is not the camera's. */
export type CameraButtons = Record<'left' | 'middle' | 'right', DragKind | null>

/** The kind of a drag, as the action the library is asked for. */
function actionOf(kind: DragKind | null) {
  return kind === 'orbit' ? A.ROTATE : kind === 'pan' ? A.TRUCK : A.NONE
}

/**
 * The kind of the drag that the buttons held right now make (`buttons` of a pointer event), by the bindings
 * as they are set NOW. The library works its action out the same way at every move, but what it says of itself
 * (`currentAction`) is still what it took at the press, and a left press on an empty place is handed to the
 * camera only after the library has heard of it (`CameraApi.leftDragMoves`).
 */
export function heldKind(mouseButtons: CameraControlsImpl['mouseButtons'], buttons: number): DragKind | null {
  let action: number = A.NONE
  if (buttons & 1) action |= mouseButtons.left
  if (buttons & 4) action |= mouseButtons.middle
  if (buttons & 2) action |= mouseButtons.right
  return dragKind(action)
}

/**
 * What a drag of the right button does, before the view has its say: Shift + right drag orbits under every
 * arrangement, without Shift the person's table decides. A Mac's Ctrl + press is that button too (input.ts).
 */
export function rightButtonKind(shift: boolean, rightDrag: DragKind): DragKind {
  return shift ? 'orbit' : rightDrag
}

export interface ControlState {
  /** The 3D view (free camera) rather than the flat 2D one. */
  spatial: boolean
  /** The orthographic camera is drawing (2D, or 3D with the orthographic projection). */
  parallel: boolean
  /** Hand tool, or Space held: left-drag pans. */
  hand: boolean
  alt: boolean
  shift: boolean
  /** The left press that is down was handed to the camera (it went down on an empty place): what its drag does. */
  leftDrag: DragKind | null
  /** What the person's table of gestures gives the right button (src/pointer/gestures.ts). */
  rightDrag: DragKind
  /** A press has not travelled far enough to be a drag yet: it must not move the camera. */
  holding: boolean
  /** Height of the stage in CSS pixels (zoom limits for the lens are distances that depend on it). */
  viewportHeight: number
}

/**
 * Everything about camera-controls that depends on the state of the editor, applied in one go. The library has no
 * notion of modes, tools or modifier keys, so this runs whenever one of them changes; it reads its bindings afresh
 * on every pointer move, so a change takes effect mid-drag.
 *
 * The pointer map (docs/ARCHITECTURE.md §4.4), whose buttons are `cameraButtons`:
 *   left     nothing (the interaction module owns it) · Alt: orbit · Hand / Space: pan · a press on an empty
 *            place that the stage handed over: what the person's table of gestures says, pan by default
 *   middle   orbit
 *   right    what the table says, orbit by default · Shift: orbit
 *   wheel    handled by the rig itself (input.ts), so the library's own wheel handling is switched off
 *   touch    one finger pans (2D) / orbits (3D), two fingers pinch-zoom and pan
 * The flat view never turns: an orbit asked there pans.
 */
export function cameraButtons(state: ControlState): CameraButtons {
  const inThisView = (kind: DragKind | null): DragKind | null => (kind === 'orbit' && !state.spatial ? 'pan' : kind)
  return {
    left: inThisView(state.alt ? 'orbit' : state.hand ? 'pan' : state.leftDrag),
    middle: inThisView('orbit'),
    right: inThisView(rightButtonKind(state.shift, state.rightDrag)),
  }
}

export function configureControls(controls: CameraControlsImpl, state: ControlState): void {
  // The 2D view never turns; the 3D view may dip a little under the horizon to look at lower layers from below.
  controls.minPolarAngle = 0
  controls.maxPolarAngle = state.spatial ? MAX_POLAR : 0
  controls.minAzimuthAngle = state.spatial ? -Infinity : 0
  controls.maxAzimuthAngle = state.spatial ? Infinity : 0

  // Touch pinches go through the library: it limits a parallel camera by zoom and a lens by distance.
  controls.dollyToCursor = true
  controls.minZoom = MIN_SCALE
  controls.maxZoom = MAX_SCALE
  controls.minDistance = distanceForScale(MAX_SCALE, Math.max(state.viewportHeight, 1), FULL_TAN)
  controls.maxDistance = distanceForScale(MIN_SCALE, Math.max(state.viewportHeight, 1), FULL_TAN)

  // 2D stays glued to the hand; 3D gets a little weight.
  controls.draggingSmoothTime = state.spatial ? DRAG_SMOOTH.spatial : DRAG_SMOOTH.flat
  const speed = state.holding ? 0 : 1
  // The library's pan speed of 2 is exact for a lens; a parallel camera needs 1 to stay under the pointer.
  controls.truckSpeed = speed * (state.parallel ? 1 : 2)
  controls.azimuthRotateSpeed = speed
  controls.polarRotateSpeed = speed

  const { mouseButtons, touches } = controls
  const buttons = cameraButtons(state)
  mouseButtons.left = actionOf(buttons.left)
  mouseButtons.middle = actionOf(buttons.middle)
  mouseButtons.right = actionOf(buttons.right)
  mouseButtons.wheel = A.NONE
  touches.one = state.spatial && !state.hand ? A.TOUCH_ROTATE : A.TOUCH_TRUCK
  touches.two = state.parallel ? A.TOUCH_ZOOM_TRUCK : A.TOUCH_DOLLY_TRUCK
  touches.three = A.TOUCH_TRUCK
}
