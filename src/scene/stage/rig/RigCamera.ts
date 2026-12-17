import type { RootStore } from '@react-three/fiber'
import * as THREE from 'three'
import { diagramAsDrawn } from '../drawn'
import { clipVolume } from '../bounds'
import { ANGLE_EPSILON } from '../constants'
import { depthRange, distanceForScale, orbitOffset, perspectiveForTan, scaleForDistance, tanHalfFov } from '../math'
import type { View, Viewport } from '../math'
import type { StageControls } from '../StageControls'

/**
 * The two cameras and the controls as one thing that can be asked "where are you?" (`read`) and told "be here"
 * (`write`), in the rig's own terms (a `View`). Everything above this file is about deciding where the camera
 * should be; everything about getting a camera object into that state lives here.
 */

export type CameraKind = 'perspective' | 'orthographic'

export interface RigParts {
  store: RootStore
  controls: StageControls
  /** The perspective camera. */
  lens: THREE.PerspectiveCamera
  /** The orthographic camera. */
  parallel: THREE.OrthographicCamera
}

export interface PointerRay {
  origin: THREE.Vector3
  direction: THREE.Vector3
}

const DEG = Math.PI / 180
const scratchA = new THREE.Vector3()
const scratchB = new THREE.Vector3()
const scratchC = new THREE.Vector3()

export function kindFor(view: View): CameraKind {
  return view.perspective > 0 ? 'perspective' : 'orthographic'
}

export class RigCamera {
  readonly store: RootStore
  readonly controls: StageControls
  readonly lens: THREE.PerspectiveCamera
  readonly parallel: THREE.OrthographicCamera
  /** Called when the other camera takes over: bindings and drag speeds differ between the two. */
  onSwap: () => void = () => {}

  private current: CameraKind = 'perspective'
  private flatness = 1
  private size: Viewport = { width: 0, height: 0 }

  constructor(parts: RigParts) {
    this.store = parts.store
    this.controls = parts.controls
    this.lens = parts.lens
    this.parallel = parts.parallel
    this.measure()
  }

  /** The camera that is drawing right now. */
  get kind(): CameraKind {
    return this.current
  }

  /** 1 = the flat 2D look, 0 = the 3D look. */
  get flat(): number {
    return this.flatness
  }

  get viewport(): Viewport {
    return this.size
  }

  get active(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.current === 'perspective' ? this.lens : this.parallel
  }

  get canvas(): HTMLCanvasElement {
    return this.store.getState().gl.domElement
  }

  invalidate(): void {
    this.store.getState().invalidate()
  }

  /** Picks up the stage's current size. Returns the height it had before, or null when the size did not change. */
  measure(): number | null {
    const { width, height } = this.store.getState().size
    if (width === this.size.width && height === this.size.height) return null
    const previous = this.size.height
    this.size = { width, height }
    return previous
  }

  /** Screen pixels per world unit at the point the camera looks at, right now (`read().scale`, without the rest). */
  get scale(): number {
    if (this.current !== 'perspective') return this.parallel.zoom
    return scaleForDistance(this.controls.distance, Math.max(this.size.height, 1), Math.tan((this.lens.fov * DEG) / 2))
  }

  /** Where the camera is right now. */
  read(): View {
    const c = this.controls
    let scale: number
    let perspective = 0
    if (this.current === 'perspective') {
      const tanHalf = Math.tan((this.lens.fov * DEG) / 2)
      scale = scaleForDistance(c.distance, Math.max(this.size.height, 1), tanHalf)
      perspective = perspectiveForTan(tanHalf)
    } else {
      scale = this.parallel.zoom
    }
    return {
      target: c.getTarget(new THREE.Vector3(), false),
      azimuth: c.azimuthAngle,
      // camera-controls keeps a hair off the pole so "up" stays defined; that hair is not a real tilt.
      polar: c.polarAngle < ANGLE_EPSILON ? 0 : c.polarAngle,
      scale,
      perspective,
      flat: this.flatness,
    }
  }

  /** Puts a view on the controls and the given camera, effective immediately. */
  write(view: View, kind: CameraKind): void {
    this.use(kind)
    const c = this.controls
    if (kind === 'perspective') {
      const tanHalf = tanHalfFov(view.perspective)
      const fov = (Math.atan(tanHalf) * 2) / DEG
      if (Math.abs(this.lens.fov - fov) > 1e-9) {
        this.lens.fov = fov
        this.lens.updateProjectionMatrix()
      }
      void c.zoomTo(1, false)
      c.setDistance(distanceForScale(view.scale, Math.max(this.size.height, 1), tanHalf))
    } else {
      void c.zoomTo(view.scale, false)
    }
    void c.moveTo(view.target.x, view.target.y, view.target.z, false)
    // The setters, not rotateTo(): a blend may pass through angles outside the limits of the mode it is heading for.
    c.azimuthAngle = view.azimuth
    c.polarAngle = view.polar
    this.flatness = view.flat
    this.settle()
  }

  /** Makes one of the two cameras the scene's default camera and the one the controls drive. */
  use(kind: CameraKind): void {
    const camera = kind === 'perspective' ? this.lens : this.parallel
    const state = this.store.getState()
    if (this.current === kind && this.controls.camera === camera && state.camera === camera) return
    this.current = kind
    this.controls.camera = camera
    if (state.camera !== camera) state.set({ camera })
    this.onSwap()
  }

  /**
   * Brings the camera object up to date with the controls right now (camera-controls otherwise only does that
   * once per frame), then everything that hangs off the camera's position. After this a frame rendered by anyone,
   * by any means, shows the view that was just written.
   */
  settle(): void {
    this.controls.update(0)
    this.tidy()
  }

  /** The per-frame part of `settle`: camera-controls has already applied the user's drags. */
  tidy(): void {
    if (this.current === 'orthographic' && this.keepParallelCameraBack()) this.controls.update(0)
    this.updateClipPlanes()
    this.active.updateMatrixWorld()
  }

  /** The ray from the lens through a client position, or null when the stage has no size. */
  pointerRay(clientX: number, clientY: number): PointerRay | null {
    const point = this.toView(clientX, clientY)
    if (!point) return null
    this.lens.updateMatrixWorld()
    const origin = this.lens.position.clone()
    const direction = new THREE.Vector3(point.x, point.y, 0.5).unproject(this.lens).sub(origin).normalize()
    return { origin, direction }
  }

  /** A client position as view coordinates (−1…1, y up), with the stage's size in CSS pixels. */
  toView(clientX: number, clientY: number): { x: number; y: number; width: number; height: number } | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return null
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: 1 - ((clientY - rect.top) / rect.height) * 2,
      width: rect.width,
      height: rect.height,
    }
  }

  /** Unit vector along the line of sight. */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return orbitOffset(this.controls.azimuthAngle, this.controls.polarAngle, out).negate()
  }

  /**
   * A parallel camera shows the same picture from any distance, but rays for picking start at the camera, so it
   * has to sit behind everything it shows. Returns true when it had to move.
   */
  private keepParallelCameraBack(): boolean {
    const c = this.controls
    const { corners, reach } = clipVolume(diagramAsDrawn())
    const target = c.getTarget(scratchA, false)
    const towardEye = orbitOffset(c.azimuthAngle, c.polarAngle, scratchB)
    let extent = 0
    for (const corner of corners) extent = Math.max(extent, scratchC.subVectors(corner, target).dot(towardEye))
    // In coarse steps, so panning does not move it every frame.
    const wanted = Math.ceil((extent + reach + 64) / 256) * 256
    if (Math.abs(c.distance - wanted) < 1) return false
    c.setDistance(wanted)
    return true
  }

  /** Clip planes that hug the content: depth precision then holds from 2 % zoom to 1600 %, lens or no lens. */
  private updateClipPlanes(): void {
    const c = this.controls
    const camera = this.active
    const { corners, reach } = clipVolume(diagramAsDrawn())
    const range = depthRange(corners, c.getPosition(scratchA, false), this.forward(scratchB))
    let near: number
    let far: number
    if (this.current === 'perspective') {
      near = Math.max(range.min - reach, 0.25, c.distance * 0.02)
      far = Math.max(range.max + reach, near * 4)
    } else {
      near = Math.max(range.min - reach, 0.5)
      far = Math.max(range.max + reach, near + 10)
    }
    if (Math.abs(camera.near - near) > near * 0.01 || Math.abs(camera.far - far) > far * 0.01) {
      camera.near = near
      camera.far = far
      camera.updateProjectionMatrix()
    }
  }
}
