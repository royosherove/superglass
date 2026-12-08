import { cloneView, easeInOut, mixViews, nearestTurn } from '../math'
import type { Framing, View } from '../math'
import { kindFor } from './RigCamera'
import type { CameraKind, RigCamera } from './RigCamera'

/**
 * Programmatic camera moves: every one of them (2D ↔ 3D, perspective ↔ orthographic, presets, fits, saved views,
 * keyboard nudges) is a blend from the view the camera has to the view it should have.
 *
 * Changing the amount of lens is what lets the two cameras hand over without a jump: while it changes, the lens
 * camera draws every frame, from "none" (narrowed until it matches the parallel camera) to "full". The parallel
 * camera only takes over once the lens is fully closed.
 */

interface Tween {
  from: View
  to: View
  elapsed: number
  duration: number
  ease: (t: number) => number
  /** The camera that draws the in-between frames. */
  kind: CameraKind
  resolve: () => void
}

export interface MotionHooks {
  /** A move that changes mode or projection runs to the end: the user cannot grab the camera half way through. */
  lock: (locked: boolean) => void
  /** The camera is where it was told to go. */
  arrived: () => void
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** What the frame that first draws a move counts as, in seconds, however long the frame before it took: a move never begins with a leap. */
export const FIRST_FRAME = 1 / 60
/** The most any later frame counts as, in seconds: where frames come more slowly than that a move takes longer than its time by the wall's clock. */
export const LONGEST_FRAME = 0.1

export class Motion {
  private readonly camera: RigCamera
  private readonly hooks: MotionHooks
  private tween: Tween | null = null
  /** How many moves have been asked for: the one in progress is told from every other by its number (`inProgress`). */
  private asked = 0

  constructor(camera: RigCamera, hooks: MotionHooks) {
    this.camera = camera
    this.hooks = hooks
  }

  get moving(): boolean {
    return this.tween !== null
  }

  /**
   * Which move is in progress: its number, which no other move has; null at rest. A move that was made at
   * once, that has landed, that was stopped, or that another move took the camera from is not in progress.
   */
  get inProgress(): number | null {
    return this.tween ? this.asked : null
  }

  /** Where the camera is going: the end of the move in progress, else where it is. */
  goal(): View {
    return this.tween ? cloneView(this.tween.to) : this.camera.read()
  }

  /**
   * Moves to a view, blending over `duration` seconds (0, or reduced motion: at once). Resolves when the camera
   * has arrived, or when something else took over. `shortestTurn` picks the short way round for the azimuth.
   */
  go(to: View, duration: number, ease: (t: number) => number = easeInOut, shortestTurn = true): Promise<void> {
    this.stop()
    this.asked++
    const from = this.camera.read()
    if (shortestTurn) to.azimuth = nearestTurn(from.azimuth, to.azimuth)
    if (duration <= 0 || prefersReducedMotion()) {
      this.camera.write(to, kindFor(to))
      this.hooks.arrived()
      return Promise.resolve()
    }
    const morph = from.perspective !== to.perspective
    const kind: CameraKind = morph ? 'perspective' : kindFor(to)
    if (kind !== this.camera.kind) this.camera.write(from, kind)
    this.hooks.lock(morph || from.flat !== to.flat)
    return new Promise((resolve) => {
      this.tween = { from, to, elapsed: 0, duration, ease, kind, resolve }
      this.camera.invalidate()
    })
  }

  /** Advances the move in progress by one frame. */
  step(delta: number): void {
    const tween = this.tween
    if (!tween) return
    // The canvas renders on demand, so the first frame after an idle spell reports the whole spell as its delta.
    tween.elapsed += Math.min(delta, tween.elapsed === 0 ? FIRST_FRAME : LONGEST_FRAME)
    const t = tween.elapsed / tween.duration
    if (t < 1) {
      this.camera.write(mixViews(tween.from, tween.to, tween.ease(t)), tween.kind)
      this.camera.invalidate()
      return
    }
    this.tween = null
    this.camera.write(tween.to, kindFor(tween.to))
    this.hooks.arrived()
    tween.resolve()
  }

  /** Stops the move in progress where it is. */
  stop(): void {
    const tween = this.tween
    if (!tween) return
    this.tween = null
    this.hooks.lock(false)
    tween.resolve()
  }

  /** Changes where the move in progress ends up framing (the stage was resized under it). */
  retarget(framing: Framing): boolean {
    if (!this.tween) return false
    this.tween.to.target.copy(framing.target)
    this.tween.to.scale = framing.scale
    return true
  }
}
