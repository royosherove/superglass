import type { CameraPose, ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { rimFits, rimTold } from './rimBox'
import type { RimArrow } from './rimLayout'

/**
 * A picture of the inside of a shape is the picture it was before the rim was there.
 *
 * A capture shows the stage as the camera stands (the stage's own framing, pixel for pixel), and with rim
 * arrows drawn the stage's automatic framing takes them in: the drawing stands a little smaller. The rim is
 * not in a picture, so for as long as a capture lasts the drawing is framed without it, and framed with it
 * again afterwards. Only where the camera still stands where the automatic framing put it: once a person has
 * placed the camera, a picture shows what they see, as it always did, and nothing here moves it.
 * Presenting, which draws no rim either, is framed as a capture is.
 */

/** The fits that took the rim in, as far as a frame has shown them, and where the camera stood in that frame. */
let seenFits = 0
let fitPose: CameraPose | null = null
/** Set while a capture runs, or presenting lasts, for which the drawing was framed anew; and where that framing put the camera. */
let framedForCapture = false
let plainPose: CameraPose | null = null
/** How many things hide the rim now: a capture, presenting, or both. */
let hides = 0

/** Two poses are the same when the camera would draw the same picture, to a hair. */
function same(a: CameraPose, b: CameraPose): boolean {
  if (a.projection !== b.projection) return false
  const reach = Math.max(1, Math.hypot(a.position[0] - a.target[0], a.position[1] - a.target[1], a.position[2] - a.target[2]))
  for (let i = 0; i < 3; i++) {
    if (Math.abs(a.position[i] - b.position[i]) > reach * 1e-4) return false
    if (Math.abs(a.target[i] - b.target[i]) > reach * 1e-4) return false
  }
  return Math.abs(a.zoom - b.zoom) <= Math.max(a.zoom, b.zoom) * 1e-4
}

/** A fit glides for under half a second: the camera's place is taken for this long after one, in milliseconds. */
const SETTLE_MS = 900
let fitAt = 0

/**
 * Called as a frame with the rim is drawn: notes where the camera stands once a fit that took the rim in has
 * landed (the frames of its glide, and no frame after that: from then on the camera is a person's to place).
 */
export function noteRimFrame(): void {
  const fits = rimFits()
  const now = Date.now()
  if (fits !== seenFits) {
    seenFits = fits
    fitAt = now
  } else if (now - fitAt > SETTLE_MS) return
  fitPose = bridge.camera?.getPose() ?? null
}

/**
 * The rim goes off the stage for a while (a capture begins, or presenting does): where
 * the camera stands as the automatic framing with the rim left it, the drawing is framed without the rim.
 */
export function captureBegins(): void {
  hides += 1
  const camera = bridge.camera
  if (hides > 1 || !camera || !fitPose || !rimTold() || rimFits() !== seenFits) return
  if (!same(camera.getPose(), fitPose)) return
  framedForCapture = true
  camera.fit('all', { animate: false })
  // A move of no duration is made at once: this is where the drawing stands without its rim.
  plainPose = camera.getPose()
}

/* ------------------------------------------------------------ a rim that gains an arrow */

/** The diagram that stood open and the rim arrows that were drawn when the layer last said what it draws. */
let known: { diagram: ID | null; keys: ReadonlySet<string> } | null = null

/**
 * Whether the rim of the diagram that stands open gained an arrow since the layer last said what it draws:
 * none became some, or one more came (the first shape put into an empty diagram brings its whole rim).
 * Never the rim of a diagram that has only now come onto the stage: the fit that lands it frames its rim
 * already. Remembers what it is told.
 */
export function rimGained(diagram: ID | null, arrows: readonly RimArrow[]): boolean {
  const before = known
  known = { diagram, keys: new Set(arrows.map((arrow) => arrow.key)) }
  return before !== null && diagram !== null && before.diagram === diagram && arrows.some((arrow) => !before.keys.has(arrow.key))
}

/**
 * The rim gained an arrow while its diagram stands open: where the framing is still the automatic one, with
 * the camera where it put it, everything is framed again, so that the new plate stands on the stage where it
 * can be read, pointed at and dragged, and not under a rail or the panel. A camera a person placed stays where
 * it is, as it does when a shape arrives: `automatic` is the rig's own word on that (`framingIsAutomatic`),
 * asked at the moment of the fit. Once everybody has heard of the document; never while the rim is hidden (a
 * capture, presenting) or a diagram is on its way onto the stage.
 */
export function frameGrownRim(automatic: () => boolean): void {
  queueMicrotask(() => {
    const camera = bridge.camera
    if (!camera || hides > 0 || !rimTold() || useUI.getState().diagramTransition !== null || !automatic()) return
    camera.fit('all')
  })
}

/**
 * The rim is back (the capture is over, presenting has ended): the drawing is framed with its rim again, once
 * everybody has heard, unless the camera was moved meanwhile: a place a person chose while presenting stays.
 */
export function captureEnds(): void {
  if (hides === 0) return
  hides -= 1
  if (hides > 0 || !framedForCapture) return
  framedForCapture = false
  const plain = plainPose
  plainPose = null
  setTimeout(() => {
    const camera = bridge.camera
    if (!camera || !plain || !rimTold() || !same(camera.getPose(), plain)) return
    camera.fit('all', { animate: false })
  }, 0)
}
