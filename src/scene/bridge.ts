import type { RootState, RootStore } from '@react-three/fiber'
import * as THREE from 'three'
import type { CameraPose, ID, Vec3 } from '../model/types'
import type { ViewPreset } from '../store/uiStore'

/**
 * The bridge between the React-three-fiber scene and everything outside it
 * (commands, panels, exporters, interaction code, tests).
 *
 * The scene registers itself here when it mounts; other modules call through `bridge`.
 * Always null-check `bridge.root` / `bridge.camera`: they are null until the canvas has mounted.
 */

export interface FitOptions {
  /** Animate the move (default true). */
  animate?: boolean
  /** Extra space around the content as a fraction of its size (default 0.12). */
  padding?: number
  /** Fast at first, slowing into place (default: starts and ends gently). */
  ease?: 'out'
  /**
   * The part of the stage to fit into, in its pixels from the top left-hand corner (default: what nothing of
   * the interface floats over). It counts in a capture too: a story's slides are framed clear of the band of
   * words along their bottom. A fit into a part that is named is a place the caller chose, not the automatic
   * framing.
   */
  into?: { x: number; y: number; width: number; height: number }
  /**
   * The least move that keeps these shapes in view (rule K); the ids in the order they matter: where the
   * smallest scale cannot hold them all, the earlier ones are held. It is read for shapes that are named and
   * for `'all'`; the selection is fitted as it is without it. With `into`: the shapes are kept in that part of
   * the stage, and nothing moves while the view holds the named ones there.
   */
  least?: boolean
  /**
   * With `least`, for shapes that are being drawn in: nothing moves while the view holds them; else what stood
   * in view is kept after them, where both can be held; and the move is fast at first and takes as long as a
   * shape takes to be drawn in, so that the view rests as the first of them stands whole.
   */
  arriving?: boolean
}

/** Imperative camera control, implemented by the camera rig. */
export interface CameraApi {
  /** Moves the 3D camera to a preset viewpoint (3ds Max-style Top / Front / Side / Iso). */
  setView: (preset: ViewPreset, opts?: { animate?: boolean }) => void
  /** Frames everything visible, the current selection, or specific nodes. */
  fit: (what?: 'all' | 'selection' | readonly ID[], opts?: FitOptions) => void
  /** Whether the framing is the automatic one: nobody has placed the camera since everything was last framed. */
  framingIsAutomatic?: () => boolean
  /** Zooms about the view centre. factor > 1 zooms in. */
  zoomBy: (factor: number, opts?: { animate?: boolean }) => void
  /** Zooms to a per cent of the read-out (`getZoomPercent`), reckoned from where the view comes to rest: asked under a move in flight, it still rests at that per cent. */
  zoomTo: (percent: number, opts?: { animate?: boolean }) => void
  /** Pans by a distance in screen pixels. */
  panBy: (dxPixels: number, dyPixels: number, opts?: { animate?: boolean }) => void
  /** Orbits by the given angles in degrees (no-op in the 2D view). */
  orbitBy: (azimuthDeg: number, polarDeg: number, opts?: { animate?: boolean }) => void
  /** Current camera placement. */
  getPose: () => CameraPose
  /** Places the camera. Resolves when the move has finished (immediately when not animated). */
  setPose: (pose: CameraPose, opts?: { animate?: boolean }) => Promise<void>
  /** Turns user camera input (mouse / touch / wheel) on or off, e.g. while an export is rendering. */
  setInputEnabled: (enabled: boolean) => void
  /** Hands the left drag of the press that is down to the camera: it pans or orbits until the button comes up. The stage calls it for a press on an empty place. */
  leftDragMoves?: (kind: 'pan' | 'orbit') => void
  /**
   * Keeps the view the person has, once: where the camera is going, and everything the stage remembers of that
   * framing. True when it is kept; false, and nothing is kept, while the camera is not the person's or their own
   * move still runs (ask again at the next frame). From here until `giveViewBack` every `fit`, from anybody, is
   * the keeper's going and no move of the person's, and the stage frames nothing by itself. A second call keeps
   * nothing new: home stays the first view. `taken` is told once when the person takes the camera while the
   * view is out (a wheel, a drag, a key, a change of view, `setPose`): the kept view is dropped and theirs stays.
   */
  keepView?: (taken: () => void) => boolean
  /**
   * Takes the camera back to the kept view, exactly, with the fit's own move; resolves when it has landed or
   * somebody took the camera from the way. From this call the view is the person's again: a `fit` is theirs.
   * With `animate: false` the camera is home when the call returns. Nothing where no view is kept.
   */
  giveViewBack?: (opts?: { animate?: boolean }) => Promise<void>
  /** The view the camera has, or is going to, is the person's now: the kept view is dropped, nobody is told, nothing moves. */
  forgetKeptView?: () => void
  /** Zoom level as a percentage for display (100 = the default framing distance / zoom). */
  getZoomPercent: () => number
}

export interface SceneBridge {
  /** The react-three-fiber store; set by the canvas when it mounts. Prefer `bridge.root`. */
  store: RootStore | null
  /**
   * Current react-three-fiber root state: gl, scene, camera, size, advance(), setFrameloop(), invalidate()…
   * Read it fresh each time (do not cache it): `camera` and `size` are replaced when they change.
   */
  readonly root: RootState | null
  camera: CameraApi | null
  /**
   * Ends the slow turn of an opening drawing, the camera left where it is; there only while one is under way. For
   * whoever moves the camera in a way that the turn cannot read back: a lens that goes nearer or farther along its
   * line of sight.
   */
  endTurn?: () => void
  /** Last known pointer position in client pixels, and whether it is over the stage. Updated by the canvas. */
  pointer: { clientX: number; clientY: number; overStage: boolean }
}

export const bridge: SceneBridge = {
  store: null,
  camera: null,
  pointer: { clientX: 0, clientY: 0, overStage: false },
  get root(): RootState | null {
    return this.store ? this.store.getState() : null
  },
}

const raycaster = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const plane = new THREE.Plane()
const up = new THREE.Vector3(0, 1, 0)
const tmp = new THREE.Vector3()

/** Sets `raycaster` from a pointer position in client (viewport) pixels. Returns false when the scene is not ready. */
function aim(clientX: number, clientY: number): boolean {
  const root = bridge.root
  if (!root) return false
  const rect = root.gl.domElement.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return false
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(ndc, root.camera)
  return true
}

/** The world-space ray under a pointer position (client pixels), or null when the scene is not ready. */
export function pointerRay(clientX: number, clientY: number): THREE.Ray | null {
  return aim(clientX, clientY) ? raycaster.ray.clone() : null
}

/**
 * Where the pointer ray hits the horizontal plane y = planeY.
 * Returns null when the scene is not ready or the ray is parallel to the plane / points away from it.
 */
export function screenToPlane(clientX: number, clientY: number, planeY: number): Vec3 | null {
  if (!aim(clientX, clientY)) return null
  plane.set(up, -planeY)
  const hit = raycaster.ray.intersectPlane(plane, tmp)
  return hit ? { x: hit.x, y: hit.y, z: hit.z } : null
}

/**
 * Where the pointer ray comes closest to the vertical line through (x, z): used for dragging things up and down.
 * Returns the world Y on that line, or null when the scene is not ready or the ray is (nearly) vertical.
 */
export function screenToVertical(clientX: number, clientY: number, x: number, z: number): number | null {
  if (!aim(clientX, clientY)) return null
  const ray = raycaster.ray
  // Closest point between the ray (o + t·d) and the line (p + s·up).
  const d = ray.direction
  const wx = ray.origin.x - x
  const wy = ray.origin.y
  const wz = ray.origin.z - z
  const b = d.y // d · up
  const denom = 1 - b * b
  if (denom < 1e-6) return null
  const dDotW = d.x * wx + d.y * wy + d.z * wz
  const upDotW = wy
  const s = (upDotW - b * dDotW) / denom
  return s
}

/** The stage as it lies on the page: its size there, and its pixels turned into the page's. */
export interface StageOnPage {
  width: number
  height: number
  /** A point of the stage, in pixels from its top left-hand corner, in client (viewport) pixels. */
  toPage: (x: number, y: number) => { x: number; y: number }
}

/**
 * The stage as it lies on the page now, or null when the scene is not ready. The one place that adds the
 * stage's corner to a point of the stage: `worldToScreen` asks it where a point is drawn now, and the camera
 * rig where a move under way will leave one (`drawnAtRest` of stage/Rig.ts).
 */
export function stageOnPage(): StageOnPage | null {
  const rect = bridge.root?.gl.domElement.getBoundingClientRect()
  return rect ? { width: rect.width, height: rect.height, toPage: (x, y) => ({ x: rect.left + x, y: rect.top + y }) } : null
}

/** Projects a world point to client (viewport) pixels. `behind` is true when it is behind the camera. */
export function worldToScreen(p: Vec3): { x: number; y: number; behind: boolean } | null {
  const root = bridge.root
  const stage = stageOnPage()
  if (!root || !stage) return null
  tmp.set(p.x, p.y, p.z).project(root.camera)
  return { ...stage.toPage(((tmp.x + 1) / 2) * stage.width, ((1 - tmp.y) / 2) * stage.height), behind: tmp.z > 1 }
}

/**
 * A sensible spot on the plane y = planeY for new content: under the pointer when it is over the stage,
 * otherwise the middle of the stage. Null when the scene is not ready or that spot does not hit the plane.
 */
export function stagePoint(planeY: number): Vec3 | null {
  const root = bridge.root
  if (!root) return null
  if (bridge.pointer.overStage) {
    const hit = screenToPlane(bridge.pointer.clientX, bridge.pointer.clientY, planeY)
    if (hit) return hit
  }
  const rect = root.gl.domElement.getBoundingClientRect()
  return screenToPlane(rect.left + rect.width / 2, rect.top + rect.height / 2, planeY)
}

/** Requests a re-render (the canvas renders on demand). Safe to call before the scene is ready. */
export function invalidate(): void {
  bridge.root?.invalidate()
}
