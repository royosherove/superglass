import type { Vec3 } from '../../model/types'
import type { LabelFrame } from './labelFrame'

/**
 * Turns a label's world-space frame into where its editor goes on screen.
 * Pure: the projection is passed in (`worldToScreen` in the app, a fake camera in tests).
 */

export type Projector = (p: Vec3) => { x: number; y: number; behind: boolean } | null

export interface Placement {
  /** Centre of the editor box in the projector's pixel space (client pixels in the app). */
  x: number
  y: number
  /** Pixels per world unit at the label. */
  scale: number
  /** Clockwise tilt of the box in degrees, within −90..90. Zero unless the label is seen face-on. */
  angle: number
  /** False when the label is behind the camera. */
  inView: boolean
}

/** The editor box as laid out, in pixels: its outer size and the padding around the text. */
export interface EditorBox {
  width: number
  height: number
  padX: number
  padY: number
}

/** Below this the text is too small to type into, and the editor stops shrinking with the view. */
export const MIN_FONT_PX = 11

/** A cramped editor is a small field of its own rather than a frame around the label. */
const CRAMPED = { padX: 8, padY: 5, radius: 4, minWidth: 132 }

export interface EditorMetrics {
  /** Font size in pixels. */
  fontSize: number
  /** Outer width in pixels, or null when the box is as wide as its text. */
  width: number | null
  /** For a box as wide as its text: the outer width at which the text wraps, or null when it never does. */
  maxWidth: number | null
  /**
   * For a text set from the left: the outer width at which its lines break, also where a word that stays whole
   * makes the box wider, as the stage breaks them; null where the lines are as wide as the box. (A centred line
   * wider than such a room would stand beside its word of the stage: the browser sets it from the left.)
   */
  lineRoom: number | null
  padX: number
  padY: number
  /** Corner radius in pixels. */
  radius: number
  /**
   * True when the view is zoomed out so far that the label itself is too small to edit, and where the name is read
   * on a plate beside its shape. The editor is then a small field of its own instead of matching the label.
   */
  cramped: boolean
}

/**
 * How big the editor is on screen for a label seen at `scale` pixels per world unit. `onPlate`: the label is read on
 * a plate beside its shape, whose lines break where its own do at that scale.
 */
export function editorMetrics(frame: LabelFrame, scale: number, onPlate = false): EditorMetrics {
  const small = frame.fontSize * scale < MIN_FONT_PX
  const cramped = small || onPlate
  const padX = cramped ? CRAMPED.padX : frame.padX * scale
  const padY = cramped ? CRAMPED.padY : frame.padY * scale
  let outer: number | null = null
  if (frame.wrapWidth !== null) {
    outer = frame.wrapWidth * scale + padX * 2
    if (cramped && !onPlate) outer = Math.max(outer, CRAMPED.minWidth)
  }
  // A cramped editor no longer stands for the label's box, so it only takes the room its text needs.
  const hug = frame.hug || cramped
  return {
    fontSize: small ? MIN_FONT_PX : frame.fontSize * scale,
    width: hug ? null : outer,
    maxWidth: hug ? outer : null,
    lineRoom: frame.textAlign === 'left' ? outer : null,
    padX,
    padY,
    radius: cramped ? CRAMPED.radius : frame.radius * scale,
    cramped,
  }
}

/** World units either side of the anchor that are projected to measure the local scale. */
const PROBE = 4

/** How face-on a flat label must be seen (1 = exactly) before the editor starts / finishes taking on its tilt. */
const TILT_FROM = 0.8
const TILT_FULL = 0.97

interface P2 {
  x: number
  y: number
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** How the view draws the drawing around a point: where each world axis goes on screen, and the scale of what faces the camera there. */
interface Local {
  jx: P2
  jy: P2
  jz: P2
  scale: number
}

function localAt(a: Vec3, project: Projector): Local | null {
  // Screen movement per world unit along each world axis: the columns of the projection's local 2×3 Jacobian.
  const column = (dx: number, dy: number, dz: number): P2 | null => {
    const fore = project({ x: a.x + dx * PROBE, y: a.y + dy * PROBE, z: a.z + dz * PROBE })
    const back = project({ x: a.x - dx * PROBE, y: a.y - dy * PROBE, z: a.z - dz * PROBE })
    if (!fore || !back) return null
    return { x: (fore.x - back.x) / (2 * PROBE), y: (fore.y - back.y) / (2 * PROBE) }
  }
  const jx = column(1, 0, 0)
  const jy = column(0, 1, 0)
  const jz = column(0, 0, 1)
  if (!jx || !jy || !jz) return null

  // The scale of something facing the camera is the smaller singular value of that Jacobian: exact for a
  // perspective camera anywhere on screen (the larger one carries the stretch toward the edges of the view) and
  // equal to the zoom for an orthographic one. Unlike a measurement along one world axis it does not shrink to
  // nothing when the camera looks down that axis, so the editor stays readable from any angle.
  const sxx = jx.x ** 2 + jy.x ** 2 + jz.x ** 2
  const syy = jx.y ** 2 + jy.y ** 2 + jz.y ** 2
  const sxy = jx.x * jx.y + jy.x * jy.y + jz.x * jz.y
  const scale = Math.sqrt(Math.max(0, (sxx + syy) / 2 - Math.hypot((sxx - syy) / 2, sxy)))
  if (!Number.isFinite(scale) || scale < 1e-6) return null
  return { jx, jy, jz, scale }
}

/**
 * Pixels per world unit of something that faces the camera at a point of the drawing: the scale the editor of a
 * label there is sized by (`placeLabel`). Null where the view cannot say.
 */
export function viewScale(at: Vec3, project: Projector): number | null {
  return localAt(at, project)?.scale ?? null
}

export function placeLabel(frame: LabelFrame, project: Projector, box: EditorBox): Placement | null {
  const a = frame.anchor
  const anchor = project(a)
  if (!anchor) return null
  const local = localAt(a, project)
  if (!local) return null
  const { jx, jy, jz, scale } = local

  // The editor is placed by its centre, so it stays on the text block from any angle and however tall it grows.
  const spanX = (0.5 - frame.alignX) * (box.width - box.padX * 2)
  const spanY = (0.5 - frame.alignY) * (box.height - box.padY * 2)

  if (!frame.right || !frame.down) {
    // Facing the camera: the block runs along the screen's own axes.
    return { x: anchor.x + spanX, y: anchor.y + spanY, scale, angle: 0, inView: !anchor.behind }
  }

  const { right, down } = frame
  const centre = project({
    x: a.x + (right.x * spanX + down.x * spanY) / scale,
    y: a.y + (right.y * spanX + down.y * spanY) / scale,
    z: a.z + (right.z * spanX + down.z * spanY) / scale,
  })
  if (!centre) return null

  const onScreen = (v: Vec3): P2 => ({
    x: jx.x * v.x + jy.x * v.y + jz.x * v.z,
    y: jx.y * v.x + jy.y * v.y + jz.y * v.z,
  })
  const ex = onScreen(right)
  const ey = onScreen(down)
  // Seen face-on, the block's two axes land on the screen perpendicular and at full scale, so this ratio is 1.
  // It falls toward 0 as the view slants and goes negative when the block is seen from behind.
  const faceOn = (ex.x * ey.y - ex.y * ey.x) / (scale * scale)
  let angle = (Math.atan2(ex.y, ex.x) * 180) / Math.PI
  // Never upside down: a label seen from its far side is still edited the right way up.
  if (angle > 90) angle -= 180
  else if (angle < -90) angle += 180
  angle *= smoothstep(TILT_FROM, TILT_FULL, faceOn)

  return { x: centre.x, y: centre.y, scale, angle, inView: !centre.behind }
}
